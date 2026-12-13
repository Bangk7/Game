// auto-battle-tests.js - Auto Battle Tests (v1.2 - Timeline Chronology & Async Scheduler QA)
// Node.js: node auto-battle-tests.js
// Browser: window.AutoBattleTests.runAll()
// 6 groups: parity, playback invariance, lifecycle, edge cases, chronology & validation, async scheduler

(function () {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;

  if (isNode) {
    if (typeof window === 'undefined') global.window = global;
    require('./data.js');
    require('./engine.js');
    require('./interactive-engine.js');
    require('./auto-battle-controller.js');
  }

  var BE = window.BattleEngine;
  var IBE = window.InteractiveBattleEngine;
  var ABC = window.AutoBattleController;

  var results = [];

  function log(pass, name, detail) {
    results.push({ pass: !!pass, name: name, detail: detail || '' });
    var line = (pass ? '✓ ' : '✗ ') + name + (detail ? '  [' + detail + ']' : '');
    if (pass) console.log(line); else console.error(line);
  }

  function assertEqual(actual, expected, name) {
    log(actual === expected, name, 'actual=' + actual + ' expected=' + expected);
  }

  function assertTrue(cond, name, detail) {
    log(cond, name, detail || '');
  }

  function assertDeepEqual(a, b, name) {
    var sa = JSON.stringify(a);
    var sb = JSON.stringify(b);
    log(sa === sb, name, 'a.len=' + (sa ? sa.length : 0) + ' b.len=' + (sb ? sb.length : 0));
  }

  function assertThrows(fn, expectedSubstr, name) {
    var threw = false;
    var msg = '';
    try {
      fn();
    } catch (e) {
      threw = true;
      msg = e && e.message ? String(e.message) : String(e);
    }
    var ok = threw && (!expectedSubstr || msg.indexOf(expectedSubstr) !== -1);
    log(ok, name, threw ? ('threw="' + msg + '"') : 'did not throw');
  }

  function waitMs(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function mulberry32(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeRngSeq(seed, count) {
    var rng = mulberry32(seed);
    var out = [];
    for (var i = 0; i < count; i++) out.push(rng());
    return out;
  }

  function withMockRandomSequence(values, fn) {
    var orig = Math.random;
    var idx = 0;
    Math.random = function () { var v = values[idx % values.length]; idx++; return v; };
    try {
      var res = fn();
      return { result: res, calls: idx };
    } finally {
      Math.random = orig;
    }
  }

  function withCountedRandom(fn) {
    var orig = Math.random;
    var count = 0;
    var rng = mulberry32(999);
    Math.random = function () { count++; return rng(); };
    try {
      var r = fn();
      return { result: r, count: count };
    } finally { Math.random = orig; }
  }

  function buildTeam(heroIds) {
    var team = [];
    for (var i = 0; i < 6; i++) {
      team.push(heroIds[i] ? { heroId: heroIds[i], level: 1, stratagemId: null } : null);
    }
    return team;
  }

  function collectAllStepsFromRecord(record) {
    var out = [];
    for (var i = 0; i < record.timeline.length; i++) {
      if (record.timeline[i].kind === 'step') {
        out.push(record.timeline[i].data);
      }
    }
    return out;
  }

  // ============================================================
  // GROUP 1: AUTO-RUN PARITY (incl. deep-equal steps & RNG count)
  // ============================================================

  function testGroup1_AutoRunParity() {
    console.log('\n--- Group 1: Auto-run Parity ---');

    var pTeam = BE.getDefaultTeams().playerTeam;
    var eTeam = BE.getDefaultTeams().enemyTeam;
    var rngSeq = makeRngSeq(12345, 5000);

    var autoRun = withMockRandomSequence(rngSeq, function () {
      return BE.simulateBattle(pTeam, eTeam);
    });
    var autoResult = autoRun.result;

    var recRun = withMockRandomSequence(rngSeq, function () {
      return ABC.recordBattle(pTeam, eTeam);
    });
    var record = recRun.result;

    assertEqual(record.finalResult.winner, autoResult.winner, 'G1: winner matches');
    assertEqual(record.finalResult.endReason, autoResult.endReason, 'G1: endReason matches');
    assertEqual(record.finalResult.totalTurns, autoResult.totalTurns, 'G1: totalTurns matches');
    assertDeepEqual(record.finalResult.damageBySlot.player, autoResult.summary.playerDmgBySlot,
      'G1: playerDmgBySlot matches');
    assertDeepEqual(record.finalResult.damageBySlot.enemy, autoResult.summary.enemyDmgBySlot,
      'G1: enemyDmgBySlot matches');
    assertEqual(record.totalSteps, autoResult.steps.length,
      'G1: totalSteps === steps.length (got=' + record.totalSteps + ', expected=' + autoResult.steps.length + ')');
    assertEqual(recRun.calls, autoRun.calls,
      'G1: RNG call count matches exactly');
    assertDeepEqual(collectAllStepsFromRecord(record), autoResult.steps,
      'G1: deep-equal parity of all steps');
  }

  // ============================================================
  // GROUP 2: PLAYBACK INVARIANCE (SYNC)
  // ============================================================

  function testGroup2_PlaybackInvariance() {
    console.log('\n--- Group 2: Playback Invariance (x1 / x2 / SKIP sync) ---');

    var pTeam = BE.getDefaultTeams().playerTeam;
    var eTeam = BE.getDefaultTeams().enemyTeam;
    var rngSeq = makeRngSeq(54321, 5000);

    var record = withMockRandomSequence(rngSeq, function () {
      return ABC.recordBattle(pTeam, eTeam);
    }).result;

    var expectedResult = record.finalResult;
    var expectedState = record.finalState;

    // Scenario A: x1 sync to end
    var resultA = null, stateA = null;
    var countA = withCountedRandom(function () {
      var playerA = ABC.createPlayer(record, {
        onBattleEnd: function (fr, fs) { resultA = fr; stateA = fs; }
      }, { sync: true, baseDelayMs: 0 });
      playerA.start();
    }).count;
    assertTrue(resultA !== null, 'G2-A: onBattleEnd fired');
    assertEqual(countA, 0, 'G2-A: 0 RNG during playback');
    assertDeepEqual(resultA, expectedResult, 'G2-A: finalResult matches');
    assertDeepEqual(stateA, expectedState, 'G2-A: finalState matches');

    // Scenario B: x1 -> x2 mid (change speed DURING playback)
    var resultB = null, stateB = null;
    var speedChangedTo = null;
    var playerB = null;
    var midIndexB = Math.floor(record.timeline.length / 2);
    var countB = withCountedRandom(function () {
      playerB = ABC.createPlayer(record, {
        onEventStart: function (entry) {
          if (entry.index === midIndexB) {
            playerB.setSpeed(2);
          }
        },
        onSpeedChange: function (sp) { speedChangedTo = sp; },
        onBattleEnd: function (fr, fs) { resultB = fr; stateB = fs; }
      }, { sync: true, baseDelayMs: 0 });
      playerB.start();
    }).count;
    assertEqual(speedChangedTo, 2, 'G2-B: onSpeedChange fired with speed=2');
    assertEqual(playerB.getStatus().speed, 2, 'G2-B: getStatus().speed === 2');
    assertEqual(countB, 0, 'G2-B: 0 RNG during playback');
    assertDeepEqual(resultB, expectedResult, 'G2-B: finalResult matches');
    assertDeepEqual(stateB, expectedState, 'G2-B: finalState matches');

    // Scenario C: skip at start
    var resultC = null, stateC = null;
    var countC = withCountedRandom(function () {
      var playerC = ABC.createPlayer(record, {
        onBattleEnd: function (fr, fs) { resultC = fr; stateC = fs; }
      }, { sync: true, baseDelayMs: 0 });
      playerC.skip();
    }).count;
    assertEqual(countC, 0, 'G2-C: 0 RNG during skip');
    assertDeepEqual(resultC, expectedResult, 'G2-C: finalResult matches');
    assertDeepEqual(stateC, expectedState, 'G2-C: finalState matches');

    // Scenario D: play then skip mid
    var resultD = null, stateD = null;
    var countD = withCountedRandom(function () {
      var playerD = ABC.createPlayer(record, {
        onEventStart: function (entry) {
          if (entry.index === Math.floor(record.timeline.length / 2)) playerD.skip();
        },
        onBattleEnd: function (fr, fs) { resultD = fr; stateD = fs; }
      }, { sync: true, baseDelayMs: 0 });
      playerD.start();
    }).count;
    assertEqual(countD, 0, 'G2-D: 0 RNG during playback+skip');
    assertDeepEqual(resultD, expectedResult, 'G2-D: finalResult matches');
    assertDeepEqual(stateD, expectedState, 'G2-D: finalState matches');
  }

  // ============================================================
  // GROUP 3: LIFECYCLE & CLEANUP
  // ============================================================

  function testGroup3_Lifecycle() {
    console.log('\n--- Group 3: Lifecycle & Cleanup ---');

    var pTeam = BE.getDefaultTeams().playerTeam;
    var eTeam = BE.getDefaultTeams().enemyTeam;

    // 3.1: skip 3x -> onBattleEnd fires exactly once
    var record = ABC.recordBattle(pTeam, eTeam);
    var callCount = 0;
    var player = ABC.createPlayer(record, {
      onBattleEnd: function () { callCount++; }
    }, { sync: true, baseDelayMs: 0 });
    player.start();
    player.skip();
    player.skip();
    player.skip();
    assertEqual(callCount, 1, 'G3.1: onBattleEnd fires exactly once across 3 skips');

    // 3.2: recordBattle cleans up session
    var endSessionCalls = [];
    var origEnd = IBE.endSession;
    IBE.endSession = function (sid) {
      var res = origEnd.call(IBE, sid);
      endSessionCalls.push({ sid: sid, returned: res });
      return res;
    };
    try {
      ABC.recordBattle(pTeam, eTeam);
    } finally {
      IBE.endSession = origEnd;
    }
    assertEqual(endSessionCalls.length, 1, 'G3.2: endSession called exactly once');
    assertTrue(endSessionCalls[0].returned === true,
      'G3.2: endSession returned true (session existed at cleanup)');

    // 3.3: double-start rejection
    var record2 = ABC.recordBattle(pTeam, eTeam);
    var player2 = ABC.createPlayer(record2, {}, { baseDelayMs: 100 });
    player2.start();
    player2.start();
    assertEqual(player2.getStatus().state, 'playing',
      'G3.3: second start rejected, state stays playing');
    player2.skip();
  }

  // ============================================================
  // GROUP 4: EDGE CASES
  // ============================================================

  function testGroup4_EdgeCases() {
    console.log('\n--- Group 4: Edge Cases (>5 bootstrap, stun_skip) ---');

    // 4.1: 6-step bootstrap preserved
    var pt = buildTeam(['ha_hau_don', 'ton_quyen', 'hoa_da', 'luu_bi', 'tao_thao', 'quan_vu']);
    var et = buildTeam(['dieu_thuyen', 'gia_cat_luong', 'quach_gia', 'lu_bo', 'chu_du', 'tieu_kieu']);
    var record = ABC.recordBattle(pt, et);
    assertEqual(record.batches[0].steps.length, 6,
      'G4.1: bootstrap 6 steps preserved (not truncated to 5)');

    // 4.2: stun_skip in timeline
    var teams = BE.getDefaultTeams();
    var origApply = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      origApply.call(this, b);
      if (b.enemy[4]) b.enemy[4].statuses.stunTurns = 1;
    };
    var recordStun;
    try {
      recordStun = ABC.recordBattle(teams.playerTeam, teams.enemyTeam);
    } finally {
      BE.__internal.applyBattleStartStratagems = origApply;
    }
    var stunCount = 0;
    for (var i = 0; i < recordStun.timeline.length; i++) {
      if (recordStun.timeline[i].kind === 'stun_skip') stunCount++;
    }
    assertTrue(stunCount >= 1, 'G4.2: stun_skip entries in timeline', 'count=' + stunCount);
  }

  // ============================================================
  // GROUP 5: TIMELINE CHRONOLOGY & VALIDATION
  // ============================================================

  function testGroup5_ChronologyAndValidation() {
    console.log('\n--- Group 5: Timeline Chronology & Validation ---');

    // Slow player team vs fast enemy team so all enemies act during bootstrap in deterministic SPD order:
    // dieu_thuyen (102) -> gia_cat_luong (98) -> quach_gia (96) -> lu_bo (95) -> chu_du (94) -> tieu_kieu (92)
    var slowPlayer = buildTeam(['ha_hau_don', 'ton_quyen', 'hoa_da', 'luu_bi', 'tao_thao', 'quan_vu']);
    var fastEnemy = buildTeam(['dieu_thuyen', 'gia_cat_luong', 'quach_gia', 'lu_bo', 'chu_du', 'tieu_kieu']);

    // 5.1: burn -> stun_skip (end-to-end real recordBattle)
    var origApply = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      origApply.call(this, b);
      // Fastest enemy: dieu_thuyen at enemy[0]
      var u = b.enemy[0];
      if (u) {
        u.statuses.burnTurns = 2;
        u.statuses.burnAtkRatio = 0.15;
        u.statuses.burnSourceAtk = 100;
        u.statuses.stunTurns = 1;
      }
    };
    var recBurnStun;
    try {
      recBurnStun = ABC.recordBattle(slowPlayer, fastEnemy);
    } finally {
      BE.__internal.applyBattleStartStratagems = origApply;
    }
    var firstEntry = recBurnStun.timeline[0];
    var secondEntry = recBurnStun.timeline[1];
    assertTrue(
      firstEntry && firstEntry.kind === 'step' && firstEntry.data.actionType === 'burn' &&
      firstEntry.data.actorSide === 'enemy' && firstEntry.data.actorSlot === 0,
      'G5.1a: burn step occurs BEFORE stun_skip for same unit',
      firstEntry ? (firstEntry.kind + '/' + firstEntry.data.actionType) : 'missing'
    );
    assertTrue(
      secondEntry && secondEntry.kind === 'stun_skip' &&
      secondEntry.data.side === 'enemy' && secondEntry.data.slot === 0 &&
      secondEntry.data.afterStepCount === 1,
      'G5.1b: stun_skip immediately follows burn with afterStepCount=1',
      secondEntry ? (secondEntry.kind + '/asc=' + secondEntry.data.afterStepCount) : 'missing'
    );

    // 5.2: action -> stun_skip -> action (end-to-end real recordBattle)
    // enemy[0] (dieu_thuyen) acts -> enemy[1] (gia_cat_luong) stunned -> enemy[2] (quach_gia) acts
    BE.__internal.applyBattleStartStratagems = function (b) {
      origApply.call(this, b);
      if (b.enemy[1]) b.enemy[1].statuses.stunTurns = 1;
    };
    var recActionStunAction;
    try {
      recActionStunAction = ABC.recordBattle(slowPlayer, fastEnemy);
    } finally {
      BE.__internal.applyBattleStartStratagems = origApply;
    }
    // Find first enemy[0] action, then enemy[1] stun_skip, then enemy[2] action
    var idxE0 = -1, idxE1Stun = -1, idxE2 = -1;
    for (var i = 0; i < recActionStunAction.timeline.length; i++) {
      var t = recActionStunAction.timeline[i];
      if (idxE0 === -1 && t.kind === 'step' && t.data.actorSide === 'enemy' && t.data.actorSlot === 0) {
        idxE0 = i;
      } else if (idxE1Stun === -1 && t.kind === 'stun_skip' && t.data.side === 'enemy' && t.data.slot === 1) {
        idxE1Stun = i;
      } else if (idxE2 === -1 && t.kind === 'step' && t.data.actorSide === 'enemy' && t.data.actorSlot === 2) {
        idxE2 = i;
      }
    }
    assertTrue(
      idxE0 >= 0 && idxE1Stun > idxE0 && idxE2 > idxE1Stun,
      'G5.2: action -> stun_skip -> action order preserved in bootstrap',
      'idxE0=' + idxE0 + ', idxE1Stun=' + idxE1Stun + ', idxE2=' + idxE2
    );

    // 5.3: Multiple stun_skip at same afterStepCount (end-to-end real + unit)
    // enemy[0] acts, then enemy[1] AND enemy[2] both stun_skip at same afterStepCount, then enemy[3] acts
    BE.__internal.applyBattleStartStratagems = function (b) {
      origApply.call(this, b);
      if (b.enemy[1]) b.enemy[1].statuses.stunTurns = 1;
      if (b.enemy[2]) b.enemy[2].statuses.stunTurns = 1;
    };
    var recMultiStun;
    try {
      recMultiStun = ABC.recordBattle(slowPlayer, fastEnemy);
    } finally {
      BE.__internal.applyBattleStartStratagems = origApply;
    }
    var stunEntries = [];
    for (var j = 0; j < recMultiStun.timeline.length && stunEntries.length < 2; j++) {
      if (recMultiStun.timeline[j].kind === 'stun_skip') {
        stunEntries.push({ idx: j, ev: recMultiStun.timeline[j].data });
      }
    }
    assertTrue(
      stunEntries.length === 2 &&
      stunEntries[0].ev.slot === 1 &&
      stunEntries[1].ev.slot === 2 &&
      stunEntries[0].ev.afterStepCount === stunEntries[1].ev.afterStepCount &&
      stunEntries[1].idx === stunEntries[0].idx + 1,
      'G5.3: multiple stun_skip at same afterStepCount keep exact emission order',
      JSON.stringify(stunEntries.map(function (x) { return { idx: x.idx, slot: x.ev.slot, asc: x.ev.afterStepCount }; }))
    );

    // 5.4: Event at end of batch A and event at start of batch B
    var batchesAB = [
      {
        type: 'bootstrap',
        steps: [
          { turn: 1, actionType: 'basic', actorId: 'a0' },
          { turn: 1, actionType: 'basic', actorId: 'a1' }
        ],
        interactiveEvents: [
          { type: 'stun_skip', turn: 1, heroId: 'ev_end_A', afterStepCount: 2 }
        ],
        stateAfter: { tag: 'afterA' }
      },
      {
        type: 'batch',
        steps: [
          { turn: 1, actionType: 'basic', actorId: 'b0' }
        ],
        interactiveEvents: [
          { type: 'stun_skip', turn: 1, heroId: 'ev_start_B', afterStepCount: 2 }
        ],
        stateAfter: { tag: 'afterB' }
      }
    ];
    var tlAB = ABC.buildTimeline(batchesAB, { winner: 'player', endReason: 'ko' }, { tag: 'final' });
    var seqAB = tlAB.map(function (x) {
      if (x.kind === 'step') return 'step:' + x.data.actorId;
      if (x.kind === 'stun_skip') return 'ev:' + x.data.heroId;
      return x.kind;
    });
    assertDeepEqual(
      seqAB,
      ['step:a0', 'step:a1', 'ev:ev_end_A', 'ev:ev_start_B', 'step:b0', 'battle_end'],
      'G5.4: event at end of batch A precedes event at start of batch B'
    );

    // 5.5: Two (and three) events across consecutive batches sharing the exact same afterStepCount
    var batchesSameAsc = [
      {
        type: 'bootstrap',
        steps: [{ turn: 1, actionType: 'basic', actorId: 's0' }],
        interactiveEvents: [{ type: 'stun_skip', turn: 1, heroId: 'evA', afterStepCount: 1 }],
        stateAfter: { tag: 'A' }
      },
      {
        type: 'batch',
        steps: [],
        interactiveEvents: [{ type: 'stun_skip', turn: 1, heroId: 'evB', afterStepCount: 1 }],
        stateAfter: { tag: 'B' }
      },
      {
        type: 'batch',
        steps: [{ turn: 2, actionType: 'basic', actorId: 's1' }],
        interactiveEvents: [{ type: 'stun_skip', turn: 2, heroId: 'evC', afterStepCount: 1 }],
        stateAfter: { tag: 'C' }
      }
    ];
    var tlSameAsc = ABC.buildTimeline(batchesSameAsc, { winner: 'player', endReason: 'ko' }, { tag: 'final' });
    var seqSameAsc = tlSameAsc.map(function (x) {
      if (x.kind === 'step') return 'step:' + x.data.actorId;
      if (x.kind === 'stun_skip') return 'ev:' + x.data.heroId;
      return x.kind;
    });
    assertDeepEqual(
      seqSameAsc,
      ['step:s0', 'ev:evA', 'ev:evB', 'ev:evC', 'step:s1', 'battle_end'],
      'G5.5: consecutive batches with identical afterStepCount preserve exact order with no loss'
    );

    // 5.6: Validation throws clearly on missing, non-integer, or out-of-range afterStepCount
    assertThrows(function () {
      ABC.buildTimeline([{
        steps: [{ turn: 1, actionType: 'basic' }],
        interactiveEvents: [{ type: 'stun_skip', turn: 1, heroId: 'x' }]
      }], null, null);
    }, 'missing or invalid afterStepCount', 'G5.6a: throws on missing afterStepCount');

    assertThrows(function () {
      ABC.buildTimeline([{
        steps: [{ turn: 1, actionType: 'basic' }],
        interactiveEvents: [{ type: 'stun_skip', turn: 1, heroId: 'x', afterStepCount: '1' }]
      }], null, null);
    }, 'missing or invalid afterStepCount', 'G5.6b: throws on non-number afterStepCount');

    assertThrows(function () {
      ABC.buildTimeline([{
        steps: [{ turn: 1, actionType: 'basic' }],
        interactiveEvents: [{ type: 'stun_skip', turn: 1, heroId: 'x', afterStepCount: 1.5 }]
      }], null, null);
    }, 'missing or invalid afterStepCount', 'G5.6c: throws on non-integer afterStepCount');

    assertThrows(function () {
      ABC.buildTimeline([
        {
          steps: [{ turn: 1, actionType: 'basic' }, { turn: 1, actionType: 'basic' }],
          interactiveEvents: []
        },
        {
          steps: [{ turn: 1, actionType: 'basic' }],
          interactiveEvents: [{ type: 'stun_skip', turn: 1, heroId: 'x', afterStepCount: 1 }]
        }
      ], null, null);
    }, 'out-of-range afterStepCount', 'G5.6d: throws on afterStepCount below batchStartStepCount');

    assertThrows(function () {
      ABC.buildTimeline([{
        steps: [{ turn: 1, actionType: 'basic' }],
        interactiveEvents: [{ type: 'stun_skip', turn: 1, heroId: 'x', afterStepCount: 2 }]
      }], null, null);
    }, 'out-of-range afterStepCount', 'G5.6e: throws on afterStepCount above batchEndStepCount');
  }

  // ============================================================
  // GROUP 6: ASYNC SCHEDULER (x1/x2, SKIP, PAUSE/RESUME, REPLAY)
  // ============================================================

  function runPlayerAsync(record, speed, baseDelayMs) {
    return new Promise(function (resolve) {
      var startedIndices = [];
      var completedIndices = [];
      var callbackOrder = [];
      var endCalls = 0;
      var finalRes = null;
      var finalSt = null;
      var t0 = Date.now();
      var rngCount = 0;
      var origRandom = Math.random;
      var rngSpy = function () { rngCount++; return origRandom(); };
      Math.random = rngSpy;

      var player = ABC.createPlayer(record, {
        onEventStart: function (entry) {
          startedIndices.push(entry.index);
          callbackOrder.push('start:' + entry.index);
        },
        onEventComplete: function (entry) {
          completedIndices.push(entry.index);
          callbackOrder.push('complete:' + entry.index);
        },
        onBattleEnd: function (fr, fs) {
          endCalls++;
          callbackOrder.push('end');
          finalRes = fr;
          finalSt = fs;
          var elapsed = Date.now() - t0;
          if (Math.random === rngSpy) Math.random = origRandom;
          resolve({
            startedIndices: startedIndices,
            completedIndices: completedIndices,
            callbackOrder: callbackOrder,
            endCalls: endCalls,
            finalResult: finalRes,
            finalState: finalSt,
            elapsedMs: elapsed,
            rngCount: rngCount,
            status: player.getStatus()
          });
        }
      }, { baseDelayMs: baseDelayMs });

      if (speed === 2) player.setSpeed(2);
      player.start();
    });
  }

  function testGroup6_AsyncScheduler() {
    console.log('\n--- Group 6: Async Scheduler (x1/x2, SKIP, Pause/Resume, Replay) ---');

    // Compact 2v2 battle (~10-20 timeline entries) so real async scheduler tests run fast & reliably
    var shortP = buildTeam(['lu_bo', 'quan_vu', null, null, null, null]);
    var shortE = buildTeam(['ha_hau_don', 'tao_thao', null, null, null, null]);
    var rngSeq = makeRngSeq(77777, 5000);
    var record = withMockRandomSequence(rngSeq, function () {
      return ABC.recordBattle(shortP, shortE);
    }).result;

    var baseDelay = 16;
    var tlLen = record.timeline.length;

    // 6.1: Real async scheduler x1 vs x2 (start, complete, callback count/order, ~2x ratio)
    return runPlayerAsync(record, 1, baseDelay).then(function (runX1) {
      return runPlayerAsync(record, 2, baseDelay).then(function (runX2) {
        var ratio = runX2.elapsedMs > 0 ? (runX1.elapsedMs / runX2.elapsedMs) : 0;
        assertEqual(runX1.endCalls, 1, 'G6.1a: async x1 onBattleEnd fired once');
        assertEqual(runX2.endCalls, 1, 'G6.1b: async x2 onBattleEnd fired once');
        assertEqual(runX1.startedIndices.length, tlLen, 'G6.1c: async x1 onEventStart count === tlLen');
        assertEqual(runX2.startedIndices.length, tlLen, 'G6.1d: async x2 onEventStart count === tlLen');
        assertEqual(runX1.completedIndices.length, tlLen, 'G6.1e: async x1 onEventComplete count === tlLen');
        assertEqual(runX2.completedIndices.length, tlLen, 'G6.1f: async x2 onEventComplete count === tlLen');
        assertEqual(runX1.callbackOrder.length, tlLen * 2 + 1, 'G6.1g: async x1 total callback count matches');
        assertEqual(runX2.callbackOrder.length, runX1.callbackOrder.length, 'G6.1h: async x2 total callback count matches x1');
        assertDeepEqual(runX2.startedIndices, runX1.startedIndices, 'G6.1i: async x2 onEventStart sequence matches x1');
        assertDeepEqual(runX2.completedIndices, runX1.completedIndices, 'G6.1j: async x2 onEventComplete sequence matches x1');
        assertDeepEqual(runX2.callbackOrder, runX1.callbackOrder, 'G6.1k: async x2 full callback order matches x1');
        assertEqual(runX1.rngCount, 0, 'G6.1l: async x1 used 0 RNG');
        assertEqual(runX2.rngCount, 0, 'G6.1m: async x2 used 0 RNG');
        assertTrue(
          ratio >= 1.5 && ratio <= 2.6,
          'G6.1n: async x1/x2 duration ratio near 2x within tolerance [1.5..2.6]',
          'x1=' + runX1.elapsedMs + 'ms, x2=' + runX2.elapsedMs + 'ms, ratio=' + ratio.toFixed(2)
        );
        assertDeepEqual(runX1.finalResult, record.finalResult, 'G6.1o: async x1 finalResult invariant');
        assertDeepEqual(runX1.finalState, record.finalState, 'G6.1p: async x1 finalState invariant');
        assertDeepEqual(runX2.finalResult, record.finalResult, 'G6.1q: async x2 finalResult invariant');
        assertDeepEqual(runX2.finalState, record.finalState, 'G6.1r: async x2 finalState invariant');
      });
    }).then(function () {
      // 6.2: Async SKIP at start (index 0), mid, and near end (tlLen - 2)
      function testSkipAt(label, triggerIndex) {
        return new Promise(function (resolve) {
          var starts = 0, completes = 0, ends = 0;
          var startsAtSkip = 0, completesAtSkip = 0;
          var res = null, st = null;
          var skipped = false;

          var p = ABC.createPlayer(record, {
            onEventStart: function (entry) {
              starts++;
              if (!skipped && entry.index === triggerIndex) {
                skipped = true;
                startsAtSkip = starts;
                completesAtSkip = completes;
                p.skip();
              }
            },
            onEventComplete: function () { completes++; },
            onBattleEnd: function (fr, fs) {
              ends++;
              res = fr;
              st = fs;
            }
          }, { baseDelayMs: baseDelay });

          p.start();
          // Wait long enough for any leaked timer to fire if skip didn't cancel properly
          waitMs(baseDelay * (triggerIndex + 4) + 50).then(function () {
            assertTrue(skipped, label + ': skip triggered at index ' + triggerIndex);
            assertEqual(ends, 1, label + ': onBattleEnd fired exactly once');
            assertEqual(starts, startsAtSkip, label + ': no onEventStart leaked after skip');
            assertEqual(completes, completesAtSkip, label + ': no onEventComplete leaked after skip');
            assertEqual(p.getStatus().state, 'finished', label + ': state is finished');
            assertDeepEqual(res, record.finalResult, label + ': finalResult invariant');
            assertDeepEqual(st, record.finalState, label + ': finalState invariant');
            resolve();
          });
        });
      }

      var midIdx = Math.max(1, Math.floor(tlLen / 2));
      var nearEndIdx = Math.max(1, tlLen - 2);

      return testSkipAt('G6.2-Start', 0)
        .then(function () { return testSkipAt('G6.2-Mid', midIdx); })
        .then(function () { return testSkipAt('G6.2-NearEnd', nearEndIdx); });
    }).then(function () {
      // 6.3: Async pause / resume (with guard timeout to prevent hanging)
      return new Promise(function (resolve) {
        var starts = [];
        var ends = 0;
        var res = null, st = null;
        var pausedAtStarts = 0;
        var pausedAtIndex = -1;
        var pauseTriggered = false;
        var pauseIndex = Math.min(2, tlLen - 2);
        var settled = false;
        var guardMs = Math.max(3000, baseDelay * tlLen * 4);
        var guardTimer = null;

        function finishOnce() {
          if (settled) return;
          settled = true;
          if (guardTimer) {
            clearTimeout(guardTimer);
            guardTimer = null;
          }
          resolve();
        }

        var p = ABC.createPlayer(record, {
          onEventStart: function (entry) {
            starts.push(entry.index);
            if (!pauseTriggered && entry.index === pauseIndex) {
              pauseTriggered = true;
              // Pause shortly after timer is scheduled
              setTimeout(function () {
                if (settled) return;
                p.pause();
                pausedAtStarts = starts.length;
                pausedAtIndex = p.getStatus().currentIndex;
                var stateWhenPaused = p.getStatus().state;

                waitMs(baseDelay * 4).then(function () {
                  if (settled) return;
                  assertEqual(stateWhenPaused, 'paused', 'G6.3a: state transitions to paused');
                  assertEqual(starts.length, pausedAtStarts, 'G6.3b: no events emitted while paused');
                  assertEqual(p.getStatus().currentIndex, pausedAtIndex, 'G6.3c: currentIndex frozen while paused');
                  p.resume();
                  assertEqual(p.getStatus().state, 'playing', 'G6.3d: state returns to playing after resume');
                });
              }, 2);
            }
          },
          onBattleEnd: function (fr, fs) {
            if (settled) return;
            ends++;
            res = fr;
            st = fs;
            assertEqual(ends, 1, 'G6.3e: onBattleEnd fired once after resume');
            assertEqual(starts.length, tlLen, 'G6.3f: all timeline entries completed after pause/resume');
            assertDeepEqual(res, record.finalResult, 'G6.3g: finalResult invariant after pause/resume');
            assertDeepEqual(st, record.finalState, 'G6.3h: finalState invariant after pause/resume');
            finishOnce();
          }
        }, { baseDelayMs: baseDelay });

        guardTimer = setTimeout(function () {
          if (settled) return;
          assertTrue(false, 'G6.3-Guard: pause/resume timed out after ' + guardMs + 'ms (state=' + p.getStatus().state + ', index=' + p.getStatus().currentIndex + ')');
          try { p.skip(); } catch (e) {}
          finishOnce();
        }, guardMs);

        p.start();
      });
    }).then(function () {
      // 6.4: Replay with a fresh player, zero timer/callback leaks from previous player
      return new Promise(function (resolve) {
        var p1Starts = 0, p1Completes = 0, p1Ends = 0;
        var p1StartsAtStop = 0, p1CompletesAtStop = 0, p1EndsAtStop = 0;
        var stopIdx = Math.min(3, tlLen - 2);
        var p1Stopped = false;

        var p1 = ABC.createPlayer(record, {
          onEventStart: function (entry) {
            p1Starts++;
            if (!p1Stopped && entry.index === stopIdx) {
              p1Stopped = true;
              p1.skip();
              p1StartsAtStop = p1Starts;
              p1CompletesAtStop = p1Completes;
              p1EndsAtStop = p1Ends;

              // Immediately start replay with a brand new player on same battleRecord
              var p2Starts = [];
              var p2Ends = 0;
              var p2Res = null, p2St = null;
              var p2 = ABC.createPlayer(record, {
                onEventStart: function (e2) { p2Starts.push(e2.index); },
                onBattleEnd: function (fr, fs) {
                  p2Ends++;
                  p2Res = fr;
                  p2St = fs;
                  waitMs(baseDelay * 3).then(function () {
                    assertEqual(p1Starts, p1StartsAtStop, 'G6.4a: replay old player leaked 0 onEventStart');
                    assertEqual(p1Completes, p1CompletesAtStop, 'G6.4b: replay old player leaked 0 onEventComplete');
                    assertEqual(p1Ends, p1EndsAtStop, 'G6.4c: replay old player leaked 0 onBattleEnd');
                    assertEqual(p2Ends, 1, 'G6.4d: replay new player fired onBattleEnd once');
                    assertEqual(p2Starts.length, tlLen, 'G6.4e: replay new player emitted all timeline entries from 0');
                    assertEqual(p2Starts[0], 0, 'G6.4f: replay new player started at index 0');
                    assertDeepEqual(p2Res, record.finalResult, 'G6.4g: replay finalResult invariant');
                    assertDeepEqual(p2St, record.finalState, 'G6.4h: replay finalState invariant');
                    resolve();
                  });
                }
              }, { baseDelayMs: 8 });
              p2.start();
            }
          },
          onEventComplete: function () { p1Completes++; },
          onBattleEnd: function () { p1Ends++; }
        }, { baseDelayMs: baseDelay });

        p1.start();
      });
    });
  }

  // ============================================================
  // RUNNER
  // ============================================================

  function runAll() {
    results = [];
    console.log('=== Auto Battle Tests (v1.2 - Chronology & Async Scheduler) ===');

    testGroup1_AutoRunParity();
    testGroup2_PlaybackInvariance();
    testGroup3_Lifecycle();
    testGroup4_EdgeCases();
    testGroup5_ChronologyAndValidation();

    return testGroup6_AsyncScheduler().then(function () {
      var total = results.length;
      var pass = 0, fail = 0;
      for (var i = 0; i < results.length; i++) {
        if (results[i].pass) pass++; else fail++;
      }
      console.log('\n=== TOTAL: ' + pass + '/' + total + ' passed, ' + fail + ' failed ===');
      return { total: total, pass: pass, fail: fail, results: results };
    });
  }

  if (isNode) {
    module.exports = { runAll: runAll };
    if (require.main === module) {
      runAll().then(function (r) {
        if (r.fail > 0) process.exit(1);
      }).catch(function (err) {
        console.error(err);
        process.exit(1);
      });
    }
  }
  window.AutoBattleTests = { runAll: runAll };
})();
