// auto-battle-controller.js - Sprint 1 Auto Battle Controller (v1.1)
// Attaches to window.AutoBattleController
// Load order: data.js -> engine.js -> interactive-engine.js -> auto-battle-controller.js
// Architecture: Pre-record Timeline (record full battle -> linear playback)
// Does NOT use BattleEngine.__internal, __test, or InteractiveBattleEngine.__test.*

(function (root) {
  'use strict';

  var DEFAULT_DELAY_MS = 400;

  function getScheduler() {
    if (typeof root.requestAnimationFrame === 'function') {
      return {
        schedule: function (fn, delayMs) {
          var start = Date.now();
          var rafId;
          var check = function () {
            if (Date.now() - start >= delayMs) { fn(); }
            else { rafId = root.requestAnimationFrame(check); }
          };
          rafId = root.requestAnimationFrame(check);
          return { cancel: function () { root.cancelAnimationFrame(rafId); } };
        }
      };
    }
    return {
      schedule: function (fn, delayMs) {
        var tid = setTimeout(fn, delayMs);
        return { cancel: function () { clearTimeout(tid); } };
      }
    };
  }

  var scheduler = getScheduler();

  function countTotalSteps(batches) {
    var n = 0;
    for (var i = 0; i < batches.length; i++) {
      n += (batches[i].steps ? batches[i].steps.length : 0);
    }
    return n;
  }

  function buildTimeline(batches, finalResult, finalState) {
    var timeline = [];
    var idx = 0;
    var currentTurn = 1;
    var batchStartStepCount = 0;

    function pushEventEntry(ev) {
      if (ev.turn !== currentTurn) currentTurn = ev.turn;
      timeline.push({
        index: idx++,
        kind: ev.type || 'stun_skip',
        turn: ev.turn,
        data: ev,
        stateSnapshotAfterBatch: null
      });
    }

    for (var b = 0; b < batches.length; b++) {
      var batch = batches[b];
      var batchEvents = batch.interactiveEvents || [];
      var batchSteps = batch.steps || [];
      var stepCount = batchSteps.length;
      var batchEndStepCount = batchStartStepCount + stepCount;
      var buckets = [];
      var i, s, e;

      for (s = 0; s <= stepCount; s++) {
        buckets.push([]);
      }

      for (i = 0; i < batchEvents.length; i++) {
        var ev = batchEvents[i];
        var asc = ev && typeof ev === 'object' ? ev.afterStepCount : undefined;
        if (typeof asc !== 'number' || !isFinite(asc) || Math.floor(asc) !== asc) {
          throw new Error(
            'AutoBattleController.buildTimeline: missing or invalid afterStepCount at batch ' +
            b + ', event ' + i + ' (got ' + String(asc) + ')'
          );
        }
        var localIdx = asc - batchStartStepCount;
        if (localIdx < 0 || localIdx > stepCount) {
          throw new Error(
            'AutoBattleController.buildTimeline: out-of-range afterStepCount at batch ' +
            b + ', event ' + i + ' (got ' + asc + ', expected [' +
            batchStartStepCount + '..' + batchEndStepCount + '])'
          );
        }
        buckets[localIdx].push(ev);
      }

      for (s = 0; s < stepCount; s++) {
        var beforeStepEvents = buckets[s];
        for (e = 0; e < beforeStepEvents.length; e++) {
          pushEventEntry(beforeStepEvents[e]);
        }
        var st = batchSteps[s];
        if (st.turn !== currentTurn) currentTurn = st.turn;
        timeline.push({
          index: idx++,
          kind: 'step',
          turn: st.turn,
          data: st,
          stateSnapshotAfterBatch: null
        });
      }

      var trailingEvents = buckets[stepCount];
      for (e = 0; e < trailingEvents.length; e++) {
        pushEventEntry(trailingEvents[e]);
      }

      if ((batchEvents.length > 0 || batchSteps.length > 0) && timeline.length > 0) {
        timeline[timeline.length - 1].stateSnapshotAfterBatch = batch.stateAfter || null;
      }

      batchStartStepCount = batchEndStepCount;
    }

    timeline.push({
      index: idx++,
      kind: 'battle_end',
      turn: currentTurn,
      data: {
        winner: finalResult ? finalResult.winner : null,
        endReason: finalResult ? finalResult.endReason : null
      },
      stateSnapshotAfterBatch: finalState || null
    });

    return timeline;
  }

  function recordBattle(playerTeam, enemyTeam) {
    var IBE = root.InteractiveBattleEngine;
    if (!IBE) {
      throw new Error('AutoBattleController requires InteractiveBattleEngine');
    }

    var session = IBE.createBattleSession(playerTeam, enemyTeam);
    var sessionId = session.sessionId;
    var batches = [];

    try {
      batches.push({
        type: 'bootstrap',
        steps: session.bootstrapSteps,
        interactiveEvents: session.bootstrapEvents,
        stateAfter: session.state
      });

      var currentPhase = session.state.phase;
      var safetyCounter = 0;

      while (currentPhase === 'awaiting_action' && safetyCounter < 500) {
        safetyCounter++;
        var res = IBE.resolveCurrentActor(sessionId, { allowPlayerOverride: true });
        if (res.error !== null) {
          throw new Error('Lỗi giải quyết trận đấu: ' + res.error);
        }
        var stateAfterBatch = IBE.getBattleState(sessionId);
        batches.push({
          type: 'batch',
          steps: res.steps,
          interactiveEvents: res.interactiveEvents,
          stateAfter: stateAfterBatch
        });
        currentPhase = res.phase;
      }

      var finalResult = IBE.getBattleResult(sessionId);
      var finalState = IBE.getBattleState(sessionId);
      var timeline = buildTimeline(batches, finalResult, finalState);

      return Object.freeze({
        batches: batches,
        timeline: timeline,
        finalState: finalState,
        finalResult: finalResult,
        totalSteps: countTotalSteps(batches),
        totalEvents: timeline.length
      });
    } finally {
      IBE.endSession(sessionId);
    }
  }

  function createPlayer(battleRecord, callbacks, options) {
    callbacks = callbacks || {};
    options = options || {};
    var baseDelay = typeof options.baseDelayMs === 'number' ? options.baseDelayMs : DEFAULT_DELAY_MS;
    var syncMode = options.sync === true;

    var timeline = battleRecord.timeline;
    var finalResult = battleRecord.finalResult;
    var finalState = battleRecord.finalState;
    var totalEvents = timeline.length;

    var state = 'idle';
    var speed = 1;
    var currentIndex = 0;
    var schedulerHandle = null;
    var pendingStartTime = null;
    var pendingDelay = 0;
    var remainingDelay = 0;
    var lastTurn = 1;
    var onBattleEndFired = false;

    function fireOnBattleEnd() {
      if (onBattleEndFired) return;
      onBattleEndFired = true;
      if (typeof callbacks.onBattleEnd === 'function') {
        try { callbacks.onBattleEnd(finalResult, finalState); } catch (e) {}
      }
    }

    function clearScheduler() {
      if (schedulerHandle) {
        try { schedulerHandle.cancel(); } catch (e) {}
        schedulerHandle = null;
      }
    }

    function emitEventStart(entry) {
      if (entry.turn !== lastTurn) {
        lastTurn = entry.turn;
        if (typeof callbacks.onTurnChange === 'function') {
          try { callbacks.onTurnChange(entry.turn); } catch (e) {}
        }
      }
      if (typeof callbacks.onEventStart === 'function') {
        try { callbacks.onEventStart(entry); } catch (e) {}
      }
    }

    function emitEventComplete(entry) {
      if (typeof callbacks.onEventComplete === 'function') {
        try { callbacks.onEventComplete(entry); } catch (e) {}
      }
    }

    function playSync() {
      while (currentIndex < totalEvents && state === 'playing') {
        var entry = timeline[currentIndex];
        emitEventStart(entry);
        if (state !== 'playing') break;
        emitEventComplete(entry);
        currentIndex++;
      }
      if (currentIndex >= totalEvents) {
        state = 'finished';
        fireOnBattleEnd();
      }
    }

    function playCurrentEntry() {
      if (state !== 'playing') return;
      if (currentIndex >= totalEvents) {
        state = 'finished';
        clearScheduler();
        fireOnBattleEnd();
        return;
      }
      var entry = timeline[currentIndex];
      emitEventStart(entry);
      if (state !== 'playing') return;

      pendingDelay = baseDelay / speed;
      remainingDelay = pendingDelay;
      pendingStartTime = Date.now();
      schedulerHandle = scheduler.schedule(onEntryTimerDone, remainingDelay);
    }

    function onEntryTimerDone() {
      schedulerHandle = null;
      if (state !== 'playing') return;
      var entry = timeline[currentIndex];
      emitEventComplete(entry);
      currentIndex++;
      if (currentIndex >= totalEvents) {
        state = 'finished';
        fireOnBattleEnd();
        return;
      }
      playCurrentEntry();
    }

    function start() {
      if (state === 'playing' || state === 'finished') return;
      if (state === 'paused') {
        state = 'playing';
        pendingStartTime = Date.now();
        schedulerHandle = scheduler.schedule(onEntryTimerDone, remainingDelay);
        return;
      }
      state = 'playing';
      currentIndex = 0;
      lastTurn = timeline.length > 0 ? timeline[0].turn : 1;
      if (syncMode) {
        playSync();
        return;
      }
      playCurrentEntry();
    }

    function setSpeed(multiplier) {
      if (multiplier !== 1 && multiplier !== 2) return;
      if (speed === multiplier) return;
      speed = multiplier;
      if (typeof callbacks.onSpeedChange === 'function') {
        try { callbacks.onSpeedChange(speed); } catch (e) {}
      }
      if (state === 'playing' && schedulerHandle) {
        var elapsed = Date.now() - pendingStartTime;
        var fractionLeft = pendingDelay > 0 ? Math.max(0, 1 - elapsed / pendingDelay) : 0;
        var newPending = baseDelay / speed;
        var newRemaining = fractionLeft * newPending;
        clearScheduler();
        pendingDelay = newPending;
        remainingDelay = newRemaining;
        pendingStartTime = Date.now();
        schedulerHandle = scheduler.schedule(onEntryTimerDone, remainingDelay);
      }
    }

    function skip() {
      if (state === 'finished') return;
      clearScheduler();
      state = 'finished';
      fireOnBattleEnd();
    }

    function pause() {
      if (state !== 'playing') return;
      state = 'paused';
      if (schedulerHandle) {
        clearScheduler();
        var elapsed = Date.now() - pendingStartTime;
        remainingDelay = Math.max(0, pendingDelay - elapsed);
      }
    }

    function resume() {
      if (state !== 'paused') return;
      state = 'playing';
      pendingStartTime = Date.now();
      schedulerHandle = scheduler.schedule(onEntryTimerDone, remainingDelay);
    }

    function getStatus() {
      return {
        state: state,
        speed: speed,
        currentIndex: currentIndex,
        totalEvents: totalEvents
      };
    }

    return {
      start: start,
      setSpeed: setSpeed,
      skip: skip,
      pause: pause,
      resume: resume,
      getStatus: getStatus
    };
  }

  root.AutoBattleController = {
    recordBattle: recordBattle,
    createPlayer: createPlayer,
    buildTimeline: buildTimeline
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
