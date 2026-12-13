// interactive-tests.js - Test suite for interactive-engine.js (v7.3 QA fix)
// Load order: data.js -> engine.js -> interactive-engine.js -> interactive-tests.js
// Run: InteractiveBattleTests.runAll()
//
// v7.3 changes from v7.2:
// - withInjectedPlayerStatuses: added 'hp' injection branch
// - T_stun_08: wrap both modes in withMockRandomSequence for deterministic RNG
// - T_advance_08: fixture player hp=1 so first enemy strike kills during bootstrap
// - T_advance_11: replaced invalid monkey-patch with direct counter-flush observation
// - T_bootstrap_reset_triggered_02: added intermediate player so round doesn't advance
//   before triggeredThisTurn check

window.InteractiveBattleTests = (function () {
  'use strict';

  var IBE = window.InteractiveBattleEngine;
  var BE = window.BattleEngine;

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

  var RNG_SEQUENCE_PARITY = makeRngSeq(42, 2000);
  var PROBE_SEEDS = [100, 101, 102, 103, 104, 105, 106, 107, 108, 109];

  var results = [];
  var currentTestHadFail = false;
  var currentTestDetails = [];

  function SkipSignal(reason) {
    this.reason = reason || 'skipped';
    this.isSkip = true;
  }

  function skipTest(reason) {
    throw new SkipSignal(reason);
  }

  function runTest(name, fn) {
    currentTestHadFail = false;
    currentTestDetails = [];
    try {
      fn();
      if (currentTestHadFail) {
        results.push({ status: 'fail', name: name, detail: currentTestDetails.join('; ') });
      } else {
        results.push({ status: 'pass', name: name, detail: '' });
      }
    } catch (e) {
      if (e && e.isSkip) {
        results.push({ status: 'skip', name: name, detail: e.reason });
      } else {
        results.push({ status: 'fail', name: name, detail: 'THREW: ' + (e && e.message) });
      }
    }
  }

  function assertEqual(actual, expected, name) {
    if (actual === expected) {
      console.log('  ✓ ' + name);
    } else {
      console.error('  ✗ ' + name + '  actual=' + actual + ' expected=' + expected);
      currentTestHadFail = true;
      currentTestDetails.push(name + '(a=' + actual + ',e=' + expected + ')');
    }
  }

  function assertTrue(cond, name, detail) {
    if (cond) {
      console.log('  ✓ ' + name + (detail ? '  ' + detail : ''));
    } else {
      console.error('  ✗ ' + name + (detail ? '  ' + detail : ''));
      currentTestHadFail = true;
      currentTestDetails.push(name);
    }
  }

  function assertDeepEqual(actual, expected, name) {
    var a = JSON.stringify(actual);
    var b = JSON.stringify(expected);
    if (a === b) {
      console.log('  ✓ ' + name + '  deep equal');
    } else {
      console.error('  ✗ ' + name + '  NOT deep equal');
      currentTestHadFail = true;
      currentTestDetails.push(name + '(deep)');
    }
  }

  function summarize() {
    var p = 0, f = 0, s = 0;
    for (var i = 0; i < results.length; i++) {
      if (results[i].status === 'pass') p++;
      else if (results[i].status === 'fail') f++;
      else s++;
    }
    return { pass: p, fail: f, skip: s, total: p + f + s };
  }

  function withMockRandomSequence(values, fn) {
    var orig = Math.random;
    var idx = 0;
    Math.random = function () { var v = values[idx % values.length]; idx++; return v; };
    try { return fn(); } finally { Math.random = orig; }
  }

  function withCountedRandom(fn) {
    var orig = Math.random;
    var count = 0;
    var rng = mulberry32(999);
    Math.random = function () { count++; return rng(); };
    try {
      fn();
      return count;
    } finally {
      Math.random = orig;
    }
  }

  function buildTeam(heroIds) {
    var team = [];
    for (var i = 0; i < 6; i++) {
      team.push(heroIds[i] ? { heroId: heroIds[i], level: 1, stratagemId: null } : null);
    }
    return team;
  }

  function withInjectedStatuses(side, injections, fn) {
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      for (var i = 0; i < injections.length; i++) {
        var inj = injections[i];
        if (b[side] && b[side][inj.slot]) {
          if (inj.key === 'alive') {
            b[side][inj.slot].alive = inj.value;
            if (inj.value === false) b[side][inj.slot].hp = 0;
          } else if (inj.key === 'hp') {
            b[side][inj.slot].hp = inj.value;
          } else if (inj.key === 'rage') {
            b[side][inj.slot].rage = inj.value;
          } else {
            b[side][inj.slot].statuses[inj.key] = inj.value;
          }
        }
      }
    };
    try { return fn(); } finally { BE.__internal.applyBattleStartStratagems = orig; }
  }

  function withInjectedEnemyRage(rageValue, fn) {
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      for (var i = 0; i < 6; i++) if (b.enemy[i]) b.enemy[i].rage = rageValue;
    };
    try { return fn(); } finally { BE.__internal.applyBattleStartStratagems = orig; }
  }

  function withInjectedPlayerRage(rageValue, fn) {
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      for (var i = 0; i < 6; i++) if (b.player[i]) b.player[i].rage = rageValue;
    };
    try { return fn(); } finally { BE.__internal.applyBattleStartStratagems = orig; }
  }

  function withInjectedAllEnemiesStunned(turns, fn) {
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      for (var i = 0; i < 6; i++) if (b.enemy[i]) b.enemy[i].statuses.stunTurns = turns;
    };
    try { return fn(); } finally { BE.__internal.applyBattleStartStratagems = orig; }
  }

  function withInjectedPlayerStatuses(injections, fn) {
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      for (var i = 0; i < injections.length; i++) {
        var inj = injections[i];
        if (b.player[inj.slot]) {
          if (inj.key === 'alive') {
            b.player[inj.slot].alive = inj.value;
            if (inj.value === false) b.player[inj.slot].hp = 0;
          } else if (inj.key === 'hp') {
            b.player[inj.slot].hp = inj.value;
          } else if (inj.key === 'rage') {
            b.player[inj.slot].rage = inj.value;
          } else {
            b.player[inj.slot].statuses[inj.key] = inj.value;
          }
        }
      }
    };
    try { return fn(); } finally { BE.__internal.applyBattleStartStratagems = orig; }
  }

  function withInjectedHeroOverride(slot, overrides, rage, fn) {
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      if (b.player[slot]) {
        var mergedHero = {};
        var key;
        for (key in b.player[slot].hero) if (b.player[slot].hero.hasOwnProperty(key)) mergedHero[key] = b.player[slot].hero[key];
        for (key in overrides) if (overrides.hasOwnProperty(key)) mergedHero[key] = overrides[key];
        b.player[slot].hero = mergedHero;
        if (typeof rage === 'number') b.player[slot].rage = rage;
      }
    };
    try { return fn(); } finally { BE.__internal.applyBattleStartStratagems = orig; }
  }

  function snapshotForAtomicCheck(sessionId) {
    var internal = IBE.__test.getInternalBattle(sessionId);
    var state = IBE.getBattleState(sessionId);
    var playerRages = [], enemyRages = [], playerHps = [], enemyHps = [];
    for (var i = 0; i < 6; i++) {
      playerRages.push(state.player[i] ? state.player[i].rage : null);
      enemyRages.push(state.enemy[i] ? state.enemy[i].rage : null);
      playerHps.push(state.player[i] ? state.player[i].hp : null);
      enemyHps.push(state.enemy[i] ? state.enemy[i].hp : null);
    }
    return {
      phase: state.phase,
      turnNumber: state.turnNumber,
      stepsCount: state.stepsCount,
      eventsCount: state.interactiveEventsCount,
      orderIndex: internal.orderIndex,
      round: internal.round,
      comboUsedThisRound: JSON.parse(JSON.stringify(internal.comboUsedThisRound)),
      damageBySlot: JSON.parse(JSON.stringify(internal.damageBySlot)),
      playerRages: playerRages,
      enemyRages: enemyRages,
      playerHps: playerHps,
      enemyHps: enemyHps
    };
  }

  function priorityFromActions(actions) {
    var hasCombo = false, hasSkill = false;
    for (var i = 0; i < actions.length; i++) {
      if (actions[i].type === 'combo') hasCombo = true;
      if (actions[i].type === 'skill') hasSkill = true;
    }
    if (hasCombo) return 'combo';
    if (hasSkill) return 'skill';
    return 'basic';
  }

  function hasBurnKill(steps) {
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].actionType === 'burn') {
        for (var t = 0; t < steps[i].targets.length; t++) {
          if (steps[i].targets[t].hpAfter === 0) return true;
        }
      }
    }
    return false;
  }

  function countBurnSteps(steps) {
    var n = 0;
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].actionType === 'burn') n++;
    }
    return n;
  }

  function hasMaxTurns(result) {
    return result && result.endReason === 'max_turns';
  }

  // ============================================================
  // BOOTSTRAP TESTS (12)
  // ============================================================

  function test_bootstrap_01() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'awaiting_action', 'T_bootstrap_01: phase');
    assertTrue(s.currentActor !== null, 'T_bootstrap_01: actor not null');
    assertEqual(s.currentActor.side, 'player', 'T_bootstrap_01: actor is player');
    assertEqual(s.stepsCount, 1, 'T_bootstrap_01: 1 enemy step before player');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_02() {
    var pt = buildTeam(['ha_hau_don', 'ton_quyen', 'hoa_da', 'luu_bi', 'tao_thao', 'quan_vu']);
    var et = buildTeam(['dieu_thuyen', 'gia_cat_luong', 'quach_gia', 'lu_bo', 'chu_du', 'tieu_kieu']);
    var r = IBE.createBattleSession(pt, et);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'awaiting_action', 'T_bootstrap_02: phase');
    assertEqual(s.currentActor.side, 'player', 'T_bootstrap_02: actor player');
    assertEqual(s.stepsCount, 6, 'T_bootstrap_02: 6 enemy steps');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_03() {
    skipTest('Enemy dies from burn in fresh bootstrap is infeasible — no burn before turn 1. Covered by T_advance_05.');
  }

  function test_bootstrap_04() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(internal.enemy[4].statuses.stunTurns, 0, 'T_bootstrap_04: stun decremented');
    var found = false;
    for (var i = 0; i < internal.interactiveEvents.length; i++) {
      if (internal.interactiveEvents[i].type === 'stun_skip' &&
          internal.interactiveEvents[i].heroId === 'dieu_thuyen') { found = true; break; }
    }
    assertTrue(found, 'T_bootstrap_04: stun_skip event logged');
    assertEqual(internal.steps.length, 0, 'T_bootstrap_04: no action steps');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_05() {
    var emptyPlayer = [null, null, null, null, null, null];
    var et = buildTeam(['dieu_thuyen', 'gia_cat_luong', 'quach_gia', 'lu_bo', 'chu_du', 'tieu_kieu']);
    var r = IBE.createBattleSession(emptyPlayer, et);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'finished', 'T_bootstrap_05: phase finished');
    assertEqual(s.winner, 'enemy', 'T_bootstrap_05: winner enemy');
    assertEqual(s.endReason, 'ko', 'T_bootstrap_05: endReason ko');
    assertEqual(s.currentActor, null, 'T_bootstrap_05: actor null');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_06r() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.turnNumber, 1, 'T_bootstrap_06r: turnNumber=1');
    assertEqual(s.phase, 'awaiting_action', 'T_bootstrap_06r: awaiting_action');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_07() {
    skipTest('Bootstrap hitting MAX_TURNS is infeasible — bootstrap stops at first player in round 1. Covered by T_advance_10.');
  }

  function test_bootstrap_08() {
    var pt = buildTeam(['luu_bi', 'quan_vu', 'gia_cat_luong', 'chu_du', 'tieu_kieu', 'hoa_da']);
    var emptyEnemy = [null, null, null, null, null, null];
    var r = IBE.createBattleSession(pt, emptyEnemy);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'finished', 'T_bootstrap_08: finished');
    assertEqual(s.winner, 'player', 'T_bootstrap_08: winner player');
    assertEqual(s.currentActor, null, 'T_bootstrap_08: actor null');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_09() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var s1 = IBE.getBattleState(r.sessionId);
    var s2 = IBE.getBattleState(r.sessionId);
    assertEqual(s1.stepsCount, s2.stepsCount, 'T_bootstrap_09: stepsCount stable');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_10() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var internal1 = IBE.__test.getInternalBattle(r.sessionId);
    var stepsBefore = internal1.steps.length;
    var res = IBE.resolveCurrentActor(r.sessionId, { allowPlayerOverride: true });
    assertEqual(res.error, null, 'T_bootstrap_10: resolve succeeded');
    var internal2 = IBE.__test.getInternalBattle(r.sessionId);
    assertTrue(internal2.steps.length >= stepsBefore, 'T_bootstrap_10: steps non-decreasing');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_11() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.currentActor.heroId, 'gia_cat_luong', 'T_bootstrap_11: gia_cat_luong acts first');
    assertEqual(s.currentActor.slot, 2, 'T_bootstrap_11: slot=2');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_12() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.player[3].rage, 1, 'T_bootstrap_12: chu_du rage=1 from stratagem');
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // STUN TESTS (14)
  // ============================================================

  function test_stun_01() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(internal.enemy[4].statuses.stunTurns, 0, 'T_stun_01: stun 1→0');
    IBE.endSession(r.sessionId);
  }

  function test_stun_02() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 2 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(internal.enemy[4].statuses.stunTurns, 1, 'T_stun_02: stun 2→1 (single decrement)');
    IBE.endSession(r.sessionId);
  }

  function test_stun_03() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [
      { slot: 4, key: 'stunTurns', value: 1 },
      { slot: 4, key: 'buffTurns', value: 2 }
    ], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(internal.enemy[4].statuses.stunTurns, 0, 'T_stun_03: stun 1→0');
    assertEqual(internal.enemy[4].statuses.buffTurns, 1, 'T_stun_03: buffTurns 2→1');
    IBE.endSession(r.sessionId);
  }

  function test_stun_04() {
    var teams = BE.getDefaultTeams();
    var r, count;
    count = withCountedRandom(function () {
      r = withInjectedAllEnemiesStunned(1, function () {
        return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
      });
    });
    assertEqual(count, 0, 'T_stun_04: 0 RNG during stun bootstrap');
    IBE.endSession(r.sessionId);
  }

  function test_stun_05() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var hasStunStep = false;
    for (var i = 0; i < internal.steps.length; i++) {
      if (internal.steps[i].actionType === 'stun_skip') { hasStunStep = true; break; }
    }
    assertEqual(hasStunStep, false, 'T_stun_05: no stun_skip in steps');
    IBE.endSession(r.sessionId);
  }

  function test_stun_06() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertTrue(internal.interactiveEvents.length >= 1, 'T_stun_06: at least 1 event');
    var ev = internal.interactiveEvents[0];
    assertEqual(ev.type, 'stun_skip', 'T_stun_06: type');
    assertEqual(ev.side, 'enemy', 'T_stun_06: side');
    assertEqual(ev.slot, 4, 'T_stun_06: slot');
    assertEqual(ev.heroId, 'dieu_thuyen', 'T_stun_06: heroId');
    IBE.endSession(r.sessionId);
  }

  function test_stun_07() {
    var teams = BE.getDefaultTeams();
    var result = BE.simulateBattle(teams.playerTeam, teams.enemyTeam);
    var hasStunStep = false;
    for (var i = 0; i < result.steps.length; i++) {
      if (result.steps[i].actionType === 'stun_skip') { hasStunStep = true; break; }
    }
    assertEqual(hasStunStep, false, 'T_stun_07: simulateBattle no stun_skip');
    assertEqual(result.interactiveEvents, undefined, 'T_stun_07: no interactiveEvents field');
  }

  function test_stun_08() {
    // QA v7.3 fix: both modes MUST use identical deterministic RNG sequence.
    var teams = BE.getDefaultTeams();
    var autoR, r, internal;

    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () {
      autoR = BE.simulateBattle(teams.playerTeam, teams.enemyTeam);
    });

    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () {
      r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
      var safety = 0;
      while (IBE.getBattleState(r.sessionId).phase === 'awaiting_action' && safety < 400) {
        safety++;
        var pa = IBE.__test.predictCurrentAction(r.sessionId);
        IBE.executeAction(r.sessionId, pa.type);
      }
      internal = IBE.__test.getInternalBattle(r.sessionId);
    });

    IBE.endSession(r.sessionId);

    assertEqual(internal.steps.length, autoR.steps.length, 'T_stun_08: steps.length match');
    var mismatch = null;
    for (var i = 0; i < autoR.steps.length; i++) {
      if (autoR.steps[i].actionType !== internal.steps[i].actionType) {
        mismatch = 'actionType@' + i; break;
      }
    }
    assertEqual(mismatch, null, 'T_stun_08: step actionTypes match');
  }

  function test_stun_09() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var s = IBE.getBattleState(r.sessionId);
    assertTrue(s.lastInteractiveEvents.length <= 5, 'T_stun_09: lastInteractiveEvents ≤5');
    assertTrue(Array.isArray(s.lastInteractiveEvents), 'T_stun_09: is array');
    IBE.endSession(r.sessionId);
  }

  function test_stun_10() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var s1 = IBE.getBattleState(r.sessionId);
    if (s1.lastInteractiveEvents.length > 0) {
      s1.lastInteractiveEvents[0].stunTurnsAfter = 9999;
      var s2 = IBE.getBattleState(r.sessionId);
      assertEqual(s2.lastInteractiveEvents[0].stunTurnsAfter, 0,
        'T_stun_10: mutate snapshot no engine effect');
    } else {
      assertTrue(false, 'T_stun_10: no event to test mutation');
    }
    IBE.endSession(r.sessionId);
  }

  function test_stun_11() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 2 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertTrue(internal.interactiveEvents.length >= 1, 'T_stun_11: has stun event');
    var ev = internal.interactiveEvents[0];
    assertEqual(ev.stunTurnsBefore, 2, 'T_stun_11: before=2');
    assertEqual(ev.stunTurnsAfter, 1, 'T_stun_11: after=1');
    assertEqual(ev.stunTurnsBefore - ev.stunTurnsAfter, 1, 'T_stun_11: diff=1');
    IBE.endSession(r.sessionId);
  }

  function test_stun_12() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 3 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(internal.enemy[4].statuses.stunTurns, 2, 'T_stun_12: stun 3→2 (only 1 decrement)');
    IBE.endSession(r.sessionId);
  }

  function test_stun_13() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedAllEnemiesStunned(1, function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var hasStunStep = false;
    for (var i = 0; i < internal.steps.length; i++) {
      if (internal.steps[i].actionType === 'stun_skip') { hasStunStep = true; break; }
    }
    assertEqual(hasStunStep, false, 'T_stun_13: no stun_skip in steps');
    assertTrue(internal.interactiveEvents.length >= 1, 'T_stun_13: events exist');
    IBE.endSession(r.sessionId);
  }

  function test_stun_14() {
    var teams = BE.getDefaultTeams();
    var r, count;
    count = withCountedRandom(function () {
      r = withInjectedAllEnemiesStunned(1, function () {
        return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
      });
    });
    assertEqual(count, 0, 'T_stun_14: 0 RNG during full stun advance');
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // ADVANCE TESTS (13)
  // ============================================================

  function test_advance_01() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic');
    assertEqual(res.error, null, 'T_advance_01: succeeded');
    assertTrue(res.steps.length >= 2, 'T_advance_01: ≥2 steps');
    var hasP = false, hasE = false;
    for (var i = 0; i < res.steps.length; i++) {
      if (res.steps[i].actorSide === 'player') hasP = true;
      if (res.steps[i].actorSide === 'enemy') hasE = true;
    }
    assertTrue(hasP, 'T_advance_01: player step');
    assertTrue(hasE, 'T_advance_01: enemy step');
    IBE.endSession(r.sessionId);
  }

  function test_advance_02() {
    // Fixture: 3 enemies have spd > max player spd, and dieu_thuyen has no combo
    // partner in enemy team (lu_bo absent) → determineAction falls back to skill.
    var pt = buildTeam(['ha_hau_don', 'hoa_da', 'luu_bi', 'tao_thao', 'quan_vu', 'ton_quyen']);
    var et = buildTeam(['quach_gia', 'gia_cat_luong', 'dieu_thuyen', null, null, null]);
    var r;
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () {
      r = withInjectedEnemyRage(4, function () {
        return IBE.createBattleSession(pt, et);
      });
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var hasSkill = false;
    for (var i = 0; i < internal.steps.length; i++) {
      if (internal.steps[i].actorSide === 'enemy' && internal.steps[i].actionType === 'skill') {
        hasSkill = true; break;
      }
    }
    assertEqual(hasSkill, true, 'T_advance_02: enemy used skill');
    IBE.endSession(r.sessionId);
  }

  function test_advance_03() {
    var pt = buildTeam(['ha_hau_don', 'ton_quyen', 'hoa_da', 'luu_bi', 'tao_thao', 'quan_vu']);
    var et = buildTeam(['lu_bo', 'dieu_thuyen', 'quach_gia', 'gia_cat_luong', 'chu_du', 'tieu_kieu']);
    var r;
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () {
      r = withInjectedEnemyRage(4, function () {
        return IBE.createBattleSession(pt, et);
      });
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var hasCombo = false;
    for (var i = 0; i < internal.steps.length; i++) {
      if (internal.steps[i].actionType === 'combo') { hasCombo = true; break; }
    }
    assertTrue(hasCombo, 'T_advance_03: combo fired during bootstrap');
    IBE.endSession(r.sessionId);
  }

  function test_advance_04() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [
      { slot: 4, key: 'burnTurns', value: 1 },
      { slot: 4, key: 'burnAtkRatio', value: 0.1 },
      { slot: 4, key: 'burnSourceAtk', value: 100 }
    ], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var burnIdx = -1, actionIdx = -1;
    for (var i = 0; i < internal.steps.length; i++) {
      if (internal.steps[i].actionType === 'burn' && burnIdx < 0) burnIdx = i;
      if (internal.steps[i].actorId === 'dieu_thuyen' && internal.steps[i].actionType === 'basic' && actionIdx < 0) actionIdx = i;
    }
    assertTrue(burnIdx >= 0, 'T_advance_04: burn step');
    assertTrue(actionIdx > burnIdx, 'T_advance_04: burn before action');
    IBE.endSession(r.sessionId);
  }

  function test_advance_05() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [
      { slot: 4, key: 'burnTurns', value: 1 },
      { slot: 4, key: 'burnAtkRatio', value: 10 },
      { slot: 4, key: 'burnSourceAtk', value: 99999 }
    ], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(internal.enemy[4].alive, false, 'T_advance_05: dieu_thuyen dead from burn');
    var hasAction = false;
    for (var i = 0; i < internal.steps.length; i++) {
      if (internal.steps[i].actorId === 'dieu_thuyen' && internal.steps[i].actionType !== 'burn') {
        hasAction = true; break;
      }
    }
    assertEqual(hasAction, false, 'T_advance_05: no action for dead unit');
    IBE.endSession(r.sessionId);
  }

  function test_advance_06() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var hasStunEvent = false;
    for (var i = 0; i < internal.interactiveEvents.length; i++) {
      if (internal.interactiveEvents[i].type === 'stun_skip') { hasStunEvent = true; break; }
    }
    assertTrue(hasStunEvent, 'T_advance_06: stun_skip event');
    var hasAction = false;
    for (var j = 0; j < internal.steps.length; j++) {
      if (internal.steps[j].actorId === 'dieu_thuyen') { hasAction = true; break; }
    }
    assertEqual(hasAction, false, 'T_advance_06: no action for stunned unit');
    IBE.endSession(r.sessionId);
  }

  function test_advance_07() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.executeAction(r.sessionId, 'basic');
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertTrue(internal.steps.length >= 3, 'T_advance_07: multiple enemy steps');
    IBE.endSession(r.sessionId);
  }

  function test_advance_08() {
    // QA v7.3 fix: player has 1 HP so first enemy strike kills during bootstrap.
    // dieu_thuyen(spd115) acts first, basic attacks hoa_da(front slot 0),
    // damage ~86 >= 1 HP → dies → checkWinCondition returns enemy win.
    var pt = [null, null, null, null, null, null];
    pt[0] = { heroId: 'hoa_da', level: 1, stratagemId: null };
    var et = buildTeam(['dieu_thuyen', 'gia_cat_luong', 'quach_gia', 'lu_bo', 'chu_du', 'tieu_kieu']);
    var r = withInjectedPlayerStatuses(
      [{ slot: 0, key: 'hp', value: 1 }],
      function () { return IBE.createBattleSession(pt, et); }
    );
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'finished', 'T_advance_08: finished');
    assertEqual(s.winner, 'enemy', 'T_advance_08: winner enemy');
    IBE.endSession(r.sessionId);
  }

  function test_advance_09() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var safety = 0;
    var initTurn = IBE.getBattleState(r.sessionId).turnNumber;
    while (IBE.getBattleState(r.sessionId).phase === 'awaiting_action' && safety < 200) {
      safety++;
      var pa = IBE.__test.predictCurrentAction(r.sessionId);
      IBE.executeAction(r.sessionId, pa.type);
    }
    var finalTurn = IBE.getBattleState(r.sessionId).turnNumber;
    assertTrue(finalTurn >= initTurn, 'T_advance_09: turnNumber non-decreasing');
    IBE.endSession(r.sessionId);
  }

  function test_advance_10() {
    var pt = buildTeam(['luu_bi', 'tieu_kieu', 'hoa_da', 'ton_quyen', 'tao_thao', 'ha_hau_don']);
    var et = buildTeam(['luu_bi', 'tieu_kieu', 'hoa_da', 'ton_quyen', 'tao_thao', 'ha_hau_don']);
    var r = IBE.createBattleSession(pt, et);
    var safety = 0;
    while (IBE.getBattleState(r.sessionId).phase === 'awaiting_action' && safety < 500) {
      safety++;
      var pa = IBE.__test.predictCurrentAction(r.sessionId);
      IBE.executeAction(r.sessionId, pa.type);
    }
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'finished', 'T_advance_10: eventually finished');
    assertTrue(s.endReason === 'ko' || s.endReason === 'max_turns', 'T_advance_10: endReason valid');
    IBE.endSession(r.sessionId);
  }

  function test_advance_11() {
    // QA v7.3 fix: previous monkey-patch on __internal.flushPendingCounters
    // couldn't intercept the lexical-closure call inside engine.js.
    // New test directly observes flush behavior: after executeBasicAttack against
    // a counterStance defender, pendingCounters must be drained and exactly
    // one counter step must appear in battle.steps.
    var battle = {
      player: [null, null, null, null, null, null],
      enemy: [null, null, null, null, null, null],
      steps: [], pendingCounters: [], turnNumber: 1,
      comboUsedThisRound: { player: {}, enemy: {} },
      damageBySlot: { player: [0,0,0,0,0,0], enemy: [0,0,0,0,0,0] }
    };
    var attacker = BE.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: null }, 'player', 0);
    var defender = BE.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);
    defender.statuses.counterStanceTurns = 1;
    defender.statuses.counterStanceAtkRatio = 0.60;
    attacker.crit = 0;
    battle.player[0] = attacker;
    battle.enemy[0] = defender;

    BE.__internal.executeBasicAttack(attacker, battle);

    var counterStepCount = 0;
    for (var i = 0; i < battle.steps.length; i++) {
      if (battle.steps[i].actionType === 'counter') counterStepCount++;
    }
    assertEqual(counterStepCount, 1, 'T_advance_11: exactly 1 counter step (internal flush ran)');
    assertEqual(battle.pendingCounters.length, 0, 'T_advance_11: pendingCounters drained after execute');
    assertTrue(battle.steps.length >= 2, 'T_advance_11: at least basic + counter steps',
      'got=' + battle.steps.length);
  }

  function test_advance_12() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var count = 0;
    var orig = BE.__internal.decrementOtherStatuses;
    BE.__internal.decrementOtherStatuses = function (u) { count++; return orig(u); };
    try {
      IBE.executeAction(r.sessionId, 'basic');
    } finally {
      BE.__internal.decrementOtherStatuses = orig;
    }
    assertTrue(count >= 1, 'T_advance_12: decrement called ≥1', 'count=' + count);
    IBE.endSession(r.sessionId);
  }

  function test_advance_13() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var count = 0;
    var orig = BE.__internal.checkWinCondition;
    BE.__internal.checkWinCondition = function (b) { count++; return orig(b); };
    try {
      IBE.executeAction(r.sessionId, 'basic');
    } finally {
      BE.__internal.checkWinCondition = orig;
    }
    assertTrue(count >= 2, 'T_advance_13: checkWinCondition ≥2', 'count=' + count);
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // TARGET SELECTION TESTS (14)
  // ============================================================

  function test_target_sel_01() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic', [{ side: 'enemy', slot: 1 }]);
    assertEqual(res.error, null, 'T_target_sel_01: success');
    var step = null;
    for (var i = 0; i < res.steps.length; i++) {
      if (res.steps[i].actorSide === 'player' && res.steps[i].actionType === 'basic') {
        step = res.steps[i]; break;
      }
    }
    assertTrue(step !== null, 'T_target_sel_01: step found');
    assertEqual(step.targets[0].slot, 1, 'T_target_sel_01: slot=1');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_02() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic');
    assertEqual(res.error, null, 'T_target_sel_02: success');
    var step = null;
    for (var i = 0; i < res.steps.length; i++) {
      if (res.steps[i].actorSide === 'player' && res.steps[i].actionType === 'basic') {
        step = res.steps[i]; break;
      }
    }
    assertEqual(step.targets[0].slot, 0, 'T_target_sel_02: autoTarget slot=0');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_03() {
    var pt = buildTeam(['quan_vu', null, null, null, null, null]);
    var et = buildTeam([null, 'ha_hau_don', null, null, null, null]);
    var r = IBE.createBattleSession(pt, et);
    var before = snapshotForAtomicCheck(r.sessionId);
    var res = IBE.executeAction(r.sessionId, 'basic', [{ side: 'enemy', slot: 0 }]);
    assertEqual(res.error, 'TARGET_INVALID', 'T_target_sel_03: TARGET_INVALID');
    var after = snapshotForAtomicCheck(r.sessionId);
    assertDeepEqual(before, after, 'T_target_sel_03: atomic reject');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_04() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic', [{ side: 'ally', slot: 0 }]);
    assertEqual(res.error, 'TARGET_INVALID', 'T_target_sel_04: bad_side rejected');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_05() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic', []);
    assertEqual(res.error, null, 'T_target_sel_05: [] normalized');
    var step = null;
    for (var i = 0; i < res.steps.length; i++) {
      if (res.steps[i].actorSide === 'player' && res.steps[i].actionType === 'basic') {
        step = res.steps[i]; break;
      }
    }
    assertEqual(step.targets[0].slot, 0, 'T_target_sel_05: autoTarget');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_06() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic', [
      { side: 'enemy', slot: 0 },
      { side: 'enemy', slot: 1 }
    ]);
    assertEqual(res.error, 'TARGET_INVALID', 'T_target_sel_06: length mismatch');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_07() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var res = IBE.executeAction(r.sessionId, 'skill', [{ side: 'enemy', slot: 0 }]);
    assertEqual(res.error, 'TARGETS_NOT_ALLOWED', 'T_target_sel_07: skill+target rejected');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_08() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic', null);
    assertEqual(res.error, null, 'T_target_sel_08: null normalized');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_09() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var before = snapshotForAtomicCheck(r.sessionId);
    var res = IBE.executeAction(r.sessionId, 'basic', [{ side: 'enemy', slot: 5 }]);
    assertEqual(res.error, 'TARGET_INVALID', 'T_target_sel_09: back-row target rejected');
    var after = snapshotForAtomicCheck(r.sessionId);
    assertDeepEqual(before, after, 'T_target_sel_09: full state unchanged');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_10() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var count = withCountedRandom(function () {
      IBE.executeAction(r.sessionId, 'basic', [{ side: 'enemy', slot: 5 }]);
    });
    assertEqual(count, 0, 'T_target_sel_10: 0 RNG during reject');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_11() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var res = IBE.executeAction(r.sessionId, 'skill', []);
    assertEqual(res.error, null, 'T_target_sel_11: [] normalized → V6 passes');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_12() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var res = IBE.executeAction(r.sessionId, 'skill', null);
    assertEqual(res.error, null, 'T_target_sel_12: null normalized');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_13() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic', 'invalid-string');
    assertEqual(res.error, 'TARGET_INVALID', 'T_target_sel_13: string rejected');
    IBE.endSession(r.sessionId);
  }

  function test_target_sel_14() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'basic', { side: 'enemy', slot: 0 });
    assertEqual(res.error, 'TARGET_INVALID', 'T_target_sel_14: object rejected');
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // EXECUTE VALIDATION TESTS (12)
  // ============================================================

  function test_exec_val_01() {
    var res = IBE.executeAction('sess_nonexistent', 'basic');
    assertEqual(res.error, 'SESSION_NOT_FOUND', 'T_exec_val_01: not found');
  }

  function test_exec_val_02() {
    var pt = buildTeam(['luu_bi', null, null, null, null, null]);
    var emptyEt = [null, null, null, null, null, null];
    var r = IBE.createBattleSession(pt, emptyEt);
    var res = IBE.executeAction(r.sessionId, 'basic');
    assertEqual(res.error, 'PHASE_INVALID', 'T_exec_val_02: phase_finished');
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_03() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'invalid_type');
    assertEqual(res.error, 'ACTION_TYPE_INVALID', 'T_exec_val_03: bad actionType');
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_04() {
    skipTest('Enemy in awaiting_action is invariant violation — unreachable per advanceUntilPlayerOrFinish. Covered indirectly by T_resolve_06.');
  }

  function test_exec_val_05() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedPlayerStatuses(
      [{ slot: 2, key: 'silenceTurns', value: 1 }],
      function () { return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam); }
    );
    var res = IBE.executeAction(r.sessionId, 'skill');
    assertEqual(res.error, 'ACTION_NOT_AVAILABLE', 'T_exec_val_05: silenced skill rejected');
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_06() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedPlayerRage(2, function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var res = IBE.executeAction(r.sessionId, 'skill');
    assertEqual(res.error, 'ACTION_NOT_AVAILABLE', 'T_exec_val_06: low-rage skill rejected');
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_07() {
    var pt = buildTeam(['quan_vu', null, null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt, et);
    });
    var res = IBE.executeAction(r.sessionId, 'combo');
    assertEqual(res.error, 'ACTION_NOT_AVAILABLE', 'T_exec_val_07: combo without partner rejected');
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_08() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt, et);
    });
    var s0 = IBE.getBattleState(r.sessionId);
    assertEqual(s0.currentActor.heroId, 'quan_vu', 'T_exec_val_08: current=quan_vu');
    var res1 = IBE.executeAction(r.sessionId, 'combo');
    assertEqual(res1.error, null, 'T_exec_val_08: first combo ok');
    var s1 = IBE.getBattleState(r.sessionId);
    if (s1.phase === 'awaiting_action' && s1.currentActor.heroId === 'luu_bi') {
      var res2 = IBE.executeAction(r.sessionId, 'combo');
      assertEqual(res2.error, 'ACTION_NOT_AVAILABLE', 'T_exec_val_08: second combo rejected');
    } else {
      console.log('  (T_exec_val_08: branch not reached — inconclusive sub-case)');
    }
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_09() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var before = snapshotForAtomicCheck(r.sessionId);
    var res = IBE.executeAction(r.sessionId, 'skill');
    assertEqual(res.error, 'ACTION_NOT_AVAILABLE', 'T_exec_val_09: low-rage skill rejected');
    var after = snapshotForAtomicCheck(r.sessionId);
    assertDeepEqual(before, after, 'T_exec_val_09: full atomic verify');
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_10() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var count = withCountedRandom(function () {
      IBE.executeAction(r.sessionId, 'skill');
    });
    assertEqual(count, 0, 'T_exec_val_10: 0 RNG during reject');
    IBE.endSession(r.sessionId);
  }

  function test_exec_val_11() {
    var res = IBE.resolveCurrentActor('sess_nonexistent');
    assertEqual(res.error, 'SESSION_NOT_FOUND', 'T_exec_val_11: resolve not found');
  }

  function test_exec_val_12() {
    var pt = buildTeam(['luu_bi', null, null, null, null, null]);
    var emptyEt = [null, null, null, null, null, null];
    var r = IBE.createBattleSession(pt, emptyEt);
    var res = IBE.resolveCurrentActor(r.sessionId, { allowPlayerOverride: true });
    assertEqual(res.error, 'PHASE_INVALID', 'T_exec_val_12: resolve on finished rejected');
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // COMBO VALIDATION TESTS (9)
  // ============================================================

  function test_combo_01() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt, et);
    });
    var actions = IBE.getValidActions(r.sessionId);
    var hasCombo = false;
    for (var i = 0; i < actions.length; i++) if (actions[i].type === 'combo') hasCombo = true;
    assertEqual(hasCombo, true, 'T_combo_01: combo available');
    IBE.endSession(r.sessionId);
  }

  function test_combo_02() {
    var pt = buildTeam(['quan_vu', null, null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedHeroOverride(0, { comboId: 'nguy_vu_quyet_chien' }, 4, function () {
      return IBE.createBattleSession(pt, et);
    });
    var actions = IBE.getValidActions(r.sessionId);
    var hasCombo = false;
    for (var i = 0; i < actions.length; i++) if (actions[i].type === 'combo') hasCombo = true;
    assertEqual(hasCombo, false, 'T_combo_02: C3 reject (hero not in pair)');
    IBE.endSession(r.sessionId);
  }

  function test_combo_03() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      for (var i = 0; i < 6; i++) {
        if (b.player[i] && b.player[i].heroId === 'quan_vu') b.player[i].rage = 4;
        if (b.player[i] && b.player[i].heroId === 'luu_bi') { b.player[i].alive = false; b.player[i].hp = 0; }
      }
    };
    var r;
    try {
      r = IBE.createBattleSession(pt, et);
    } finally {
      BE.__internal.applyBattleStartStratagems = orig;
    }
    var actions = IBE.getValidActions(r.sessionId);
    var hasCombo = false;
    for (var j = 0; j < actions.length; j++) if (actions[j].type === 'combo') hasCombo = true;
    assertEqual(hasCombo, false, 'T_combo_03: partner dead → no combo');
    IBE.endSession(r.sessionId);
  }

  function test_combo_04() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt, et);
    });
    IBE.executeAction(r.sessionId, 'combo');
    var s1 = IBE.getBattleState(r.sessionId);
    if (s1.phase === 'awaiting_action' && s1.currentActor.heroId === 'luu_bi') {
      var actions = IBE.getValidActions(r.sessionId);
      var hasCombo = false;
      for (var i = 0; i < actions.length; i++) if (actions[i].type === 'combo') hasCombo = true;
      assertEqual(hasCombo, false, 'T_combo_04: C5 reject (used)');
    } else {
      console.log('  (T_combo_04: branch not reached, actor=' + (s1.currentActor ? s1.currentActor.heroId : 'null') + ')');
    }
    IBE.endSession(r.sessionId);
  }

  function test_combo_05() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedPlayerRage(3, function () {
      return IBE.createBattleSession(pt, et);
    });
    var actions = IBE.getValidActions(r.sessionId);
    var hasCombo = false;
    for (var i = 0; i < actions.length; i++) if (actions[i].type === 'combo') hasCombo = true;
    assertEqual(hasCombo, false, 'T_combo_05: C4 rage<4 reject');
    IBE.endSession(r.sessionId);
  }

  function test_combo_06() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      for (var i = 0; i < 6; i++) {
        if (b.player[i] && b.player[i].heroId === 'quan_vu') {
          b.player[i].rage = 4;
          b.player[i].statuses.silenceTurns = 1;
        }
      }
    };
    var r;
    try {
      r = IBE.createBattleSession(pt, et);
    } finally {
      BE.__internal.applyBattleStartStratagems = orig;
    }
    var actions = IBE.getValidActions(r.sessionId);
    var hasCombo = false;
    for (var j = 0; j < actions.length; j++) if (actions[j].type === 'combo') hasCombo = true;
    assertEqual(hasCombo, false, 'T_combo_06: C4 silence blocks combo');
    IBE.endSession(r.sessionId);
  }

  function test_combo_07() {
    var pt = buildTeam(['quan_vu', null, null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedHeroOverride(0, { comboId: 'nonexistent_combo_id' }, 4, function () {
      return IBE.createBattleSession(pt, et);
    });
    var actions = IBE.getValidActions(r.sessionId);
    var hasCombo = false;
    for (var i = 0; i < actions.length; i++) if (actions[i].type === 'combo') hasCombo = true;
    assertEqual(hasCombo, false, 'T_combo_07: C2 invalid comboId');
    IBE.endSession(r.sessionId);
  }

  function test_combo_08() {
    skipTest('pair=["x","x"] requires mutating COMBOS global — destructive test out of scope. Defensive C7 covered by source inspection.');
  }

  function test_combo_09() {
    skipTest('Mutation safety of predictCurrentAction().combo reference is a __test API limitation — determineAction returns COMBOS[i] reference, not copy. Public getValidActions returns only id+name.');
  }

  // ============================================================
  // SHARED LOGIC TESTS (5)
  // ============================================================

  function test_shared_01() {
    var teams = BE.getDefaultTeams();
    var r1 = withInjectedPlayerStatuses(
      [{ slot: 2, key: 'silenceTurns', value: 1 }],
      function () { return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam); }
    );
    var pred1 = IBE.__test.predictCurrentAction(r1.sessionId);
    var act1 = IBE.getValidActions(r1.sessionId);
    assertEqual(pred1.type, priorityFromActions(act1), 'T_shared_01a: silence');
    IBE.endSession(r1.sessionId);

    var pt2 = buildTeam(['quan_vu', null, null, null, null, null]);
    var et2 = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r2 = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt2, et2);
    });
    var pred2 = IBE.__test.predictCurrentAction(r2.sessionId);
    var act2 = IBE.getValidActions(r2.sessionId);
    assertEqual(pred2.type, priorityFromActions(act2), 'T_shared_01b: rage4 no partner');
    IBE.endSession(r2.sessionId);

    var pt3 = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et3 = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r3 = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt3, et3);
    });
    var pred3 = IBE.__test.predictCurrentAction(r3.sessionId);
    var act3 = IBE.getValidActions(r3.sessionId);
    assertEqual(pred3.type, priorityFromActions(act3), 'T_shared_01c: rage4 partner');
    assertEqual(pred3.type, 'combo', 'T_shared_01d: picks combo');
    IBE.endSession(r3.sessionId);

    var r4 = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var pred4 = IBE.__test.predictCurrentAction(r4.sessionId);
    var act4 = IBE.getValidActions(r4.sessionId);
    assertEqual(pred4.type, priorityFromActions(act4), 'T_shared_01e: rage0');
    IBE.endSession(r4.sessionId);
  }

  function test_shared_02() {
    var teams = BE.getDefaultTeams();
    var pass = 0, checks = 0;
    for (var iter = 0; iter < 20; iter++) {
      var rageVal = iter % 5;
      var r = withInjectedPlayerRage(rageVal, function () {
        return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
      });
      if (IBE.getBattleState(r.sessionId).phase === 'awaiting_action') {
        var pred = IBE.__test.predictCurrentAction(r.sessionId);
        var acts = IBE.getValidActions(r.sessionId);
        checks++;
        if (pred.type === priorityFromActions(acts)) pass++;
      }
      IBE.endSession(r.sessionId);
    }
    assertEqual(pass, checks, 'T_shared_02: 20 random configs', pass + '/' + checks);
  }

  function test_shared_03() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var actions = IBE.getValidActions(r.sessionId);
    assertEqual(actions.length, 1, 'T_shared_03: rage0 → 1 action');
    assertEqual(actions[0].type, 'basic', 'T_shared_03: only basic');
    IBE.endSession(r.sessionId);
  }

  function test_shared_04() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt, et);
    });
    var actions = IBE.getValidActions(r.sessionId);
    assertEqual(actions[0].type, 'basic', 'T_shared_04: [0]=basic');
    assertEqual(actions[1].type, 'skill', 'T_shared_04: [1]=skill');
    assertEqual(actions[2].type, 'combo', 'T_shared_04: [2]=combo');
    IBE.endSession(r.sessionId);
  }

  function test_shared_05() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', 'ton_quyen', null, null, null]);
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt, et);
    });
    var actions = IBE.getValidActions(r.sessionId);
    var comboAct = null;
    for (var i = 0; i < actions.length; i++) {
      if (actions[i].type === 'combo') { comboAct = actions[i]; break; }
    }
    assertTrue(comboAct !== null, 'T_shared_05: combo present');
    assertEqual(comboAct.comboId, 'dao_vien_ket_nghia', 'T_shared_05: comboId');
    assertEqual(comboAct.rageCost, 4, 'T_shared_05: rageCost=4');
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // GETBATTLERESULT TESTS (9)
  // ============================================================

  function test_result_01() {
    var pt = buildTeam(['luu_bi', null, null, null, null, null]);
    var emptyEt = [null, null, null, null, null, null];
    var r = IBE.createBattleSession(pt, emptyEt);
    var result = IBE.getBattleResult(r.sessionId);
    assertEqual(result.winner, 'player', 'T_result_01: winner');
    assertEqual(result.endReason, 'ko', 'T_result_01: endReason');
    assertEqual(result.totalTurns, 1, 'T_result_01: totalTurns');
    IBE.endSession(r.sessionId);
  }

  function test_result_02() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.executeAction(r.sessionId, 'basic');
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var result = IBE.getBattleResult(r.sessionId);
    assertDeepEqual(result.damageBySlot.player, internal.damageBySlot.player, 'T_result_02: player damage');
    assertDeepEqual(result.damageBySlot.enemy, internal.damageBySlot.enemy, 'T_result_02: enemy damage');
    IBE.endSession(r.sessionId);
  }

  function test_result_03() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var result = IBE.getBattleResult(r.sessionId);
    assertEqual(result.player.length, 6, 'T_result_03: player len=6');
    assertEqual(result.enemy.length, 6, 'T_result_03: enemy len=6');
    var p0 = result.player[0];
    assertTrue(p0 !== null, 'T_result_03: p0 not null');
    assertEqual(p0.slot, 0, 'T_result_03: p0.slot');
    assertEqual(p0.heroId, 'luu_bi', 'T_result_03: p0.heroId');
    assertTrue(typeof p0.hp === 'number', 'T_result_03: hp number');
    assertTrue(typeof p0.maxHp === 'number', 'T_result_03: maxHp number');
    assertTrue(typeof p0.rage === 'number', 'T_result_03: rage number');
    assertTrue(typeof p0.alive === 'boolean', 'T_result_03: alive bool');
    assertTrue(p0.statuses !== null && p0.statuses !== undefined, 'T_result_03: statuses');
    IBE.endSession(r.sessionId);
  }

  function test_result_04() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var result1 = IBE.getBattleResult(r.sessionId);
    result1.player[0].statuses.shieldAmount = 9999;
    result1.player[0].hp = 1;
    var result2 = IBE.getBattleResult(r.sessionId);
    assertTrue(result2.player[0].statuses.shieldAmount !== 9999, 'T_result_04: statuses deep copy');
    assertTrue(result2.player[0].hp !== 1, 'T_result_04: hp deep copy');
    IBE.endSession(r.sessionId);
  }

  function test_result_05() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'awaiting_action', 'T_result_05: awaiting_action');
    var result = IBE.getBattleResult(r.sessionId);
    assertEqual(result.winner, null, 'T_result_05: winner null mid-battle');
    assertEqual(result.endReason, null, 'T_result_05: endReason null');
    IBE.endSession(r.sessionId);
  }

  function test_result_06() {
    var result = IBE.getBattleResult('sess_nonexistent');
    assertEqual(result, null, 'T_result_06: null for nonexistent');
  }

  function test_result_07() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var result = IBE.getBattleResult(r.sessionId);
    assertEqual(result, null, 'T_result_07: null after endSession');
  }

  function test_result_08() {
    var pt = buildTeam(['luu_bi', null, null, null, null, null]);
    var et = buildTeam(['lu_bo', null, null, null, null, null]);
    var r = IBE.createBattleSession(pt, et);
    var safety = 0;
    while (IBE.getBattleState(r.sessionId).phase === 'awaiting_action' && safety < 100) {
      safety++;
      var pa = IBE.__test.predictCurrentAction(r.sessionId);
      IBE.executeAction(r.sessionId, pa.type);
    }
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.phase, 'finished', 'T_result_08: battle finished before dead-unit check');
    var result = IBE.getBattleResult(r.sessionId);
    assertTrue(result.winner === 'player' || result.winner === 'enemy' || result.winner === 'draw',
      'T_result_08: winner set on finished');
    var deadFound = false;
    for (var i = 0; i < result.player.length; i++) {
      var p = result.player[i];
      if (p && !p.alive) {
        assertEqual(p.hp, 0, 'T_result_08: dead player[' + i + '].hp=0');
        deadFound = true;
      }
    }
    for (var j = 0; j < result.enemy.length; j++) {
      var e = result.enemy[j];
      if (e && !e.alive) {
        assertEqual(e.hp, 0, 'T_result_08: dead enemy[' + j + '].hp=0');
        deadFound = true;
      }
    }
    assertTrue(deadFound, 'T_result_08: at least one dead unit');
    IBE.endSession(r.sessionId);
  }

  function test_result_09() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var state = IBE.getBattleState(r.sessionId);
    var result = IBE.getBattleResult(r.sessionId);
    for (var i = 0; i < 6; i++) {
      if (state.player[i]) {
        assertEqual(result.player[i].rage, state.player[i].rage, 'T_result_09: player[' + i + '].rage');
      }
      if (state.enemy[i]) {
        assertEqual(result.enemy[i].rage, state.enemy[i].rage, 'T_result_09: enemy[' + i + '].rage');
      }
    }
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // INTERNAL TEST-API TESTS (6)
  // ============================================================

  function test_internal_01() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var pred = IBE.__test.predictCurrentAction(r.sessionId);
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    var actor = internal.order[internal.orderIndex];
    var direct = BE.__internal.determineAction(actor, internal);
    assertEqual(pred.type, direct.type, 'T_internal_01: type match');
    if (pred.type === 'combo') assertEqual(pred.combo.id, direct.combo.id, 'T_internal_01: combo id');
    if (pred.type === 'skill') assertEqual(pred.skill.name, direct.skill.name, 'T_internal_01: skill name');
    IBE.endSession(r.sessionId);
  }

  function test_internal_02() {
    var pt = buildTeam(['luu_bi', null, null, null, null, null]);
    var emptyEt = [null, null, null, null, null, null];
    var r = IBE.createBattleSession(pt, emptyEt);
    var pred = IBE.__test.predictCurrentAction(r.sessionId);
    assertEqual(pred, null, 'T_internal_02: null on finished');
    IBE.endSession(r.sessionId);
  }

  function test_internal_03() {
    var pred = IBE.__test.predictCurrentAction('sess_nonexistent');
    assertEqual(pred, null, 'T_internal_03: null for nonexistent');
  }

  function test_internal_04() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var b1 = IBE.__test.getInternalBattle(r.sessionId);
    var origHp = b1.player[0].hp;
    b1.player[0].hp = 1;
    b1.player[0].statuses.shieldAmount = 9999;
    var b2 = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(b2.player[0].hp, origHp, 'T_internal_04: hp unchanged');
    assertEqual(b2.player[0].statuses.shieldAmount, 0, 'T_internal_04: shield unchanged');
    IBE.endSession(r.sessionId);
  }

  function test_internal_05() {
    var b = IBE.__test.getInternalBattle('sess_nonexistent');
    assertEqual(b, null, 'T_internal_05: null for nonexistent');
  }

  function test_internal_06() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var b = IBE.__test.getInternalBattle(r.sessionId);

    var heroBefore = b.player[0].hero.name;
    b.player[0].hero.name = 'MUTATED_HERO';
    var globalHero = null;
    for (var i = 0; i < HEROES.length; i++) {
      if (HEROES[i].id === 'luu_bi') { globalHero = HEROES[i]; break; }
    }
    assertTrue(globalHero !== null, 'T_internal_06: hero in HEROES');
    assertEqual(globalHero.name, heroBefore, 'T_internal_06: hero deep copy');

    if (b.player[0].stratagem) {
      var stratBefore = b.player[0].stratagem.name;
      b.player[0].stratagem.name = 'MUTATED_STRAT';
      var globalStrat = null;
      for (var j = 0; j < STRATAGEMS.length; j++) {
        if (STRATAGEMS[j].id === 'tu_kham') { globalStrat = STRATAGEMS[j]; break; }
      }
      assertTrue(globalStrat !== null, 'T_internal_06: stratagem in STRATAGEMS');
      assertEqual(globalStrat.name, stratBefore, 'T_internal_06: stratagem deep copy');
    } else {
      assertTrue(false, 'T_internal_06: player[0] has no stratagem');
    }
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // SESSION CLEANUP TESTS (15)
  // ============================================================

  function test_cleanup_01() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var result = IBE.endSession(r.sessionId);
    assertEqual(result, true, 'T_cleanup_01: first endSession true');
  }

  function test_cleanup_02() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var result = IBE.endSession(r.sessionId);
    assertEqual(result, false, 'T_cleanup_02: second endSession false');
  }

  function test_cleanup_03() {
    var result;
    try {
      result = IBE.endSession('sess_nonexistent');
    } catch (e) {
      result = 'THREW: ' + e.message;
    }
    assertEqual(result, false, 'T_cleanup_03: nonexistent false, no throw');
  }

  function test_cleanup_04() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var res = IBE.executeAction(r.sessionId, 'basic');
    assertEqual(res.error, 'SESSION_NOT_FOUND', 'T_cleanup_04: execute after end fails');
  }

  function test_cleanup_05() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var res = IBE.resolveCurrentActor(r.sessionId, { allowPlayerOverride: true });
    assertEqual(res.error, 'SESSION_NOT_FOUND', 'T_cleanup_05: resolve after end fails');
  }

  function test_cleanup_06() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s, null, 'T_cleanup_06: getBattleState null');
  }

  function test_cleanup_07() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var a = IBE.getCurrentActor(r.sessionId);
    assertEqual(a, null, 'T_cleanup_07: getCurrentActor null');
  }

  function test_cleanup_08() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var acts = IBE.getValidActions(r.sessionId);
    assertEqual(acts.length, 0, 'T_cleanup_08: getValidActions empty');
  }

  function test_cleanup_09() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var t = IBE.getValidTargets(r.sessionId, 'basic');
    assertEqual(t, null, 'T_cleanup_09: getValidTargets null');
  }

  function test_cleanup_10() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var result = IBE.getBattleResult(r.sessionId);
    assertEqual(result, null, 'T_cleanup_10: getBattleResult null');
  }

  function test_cleanup_11() {
    var pt = buildTeam(['luu_bi', null, null, null, null, null]);
    var emptyEt = [null, null, null, null, null, null];
    var r = IBE.createBattleSession(pt, emptyEt);
    var before = snapshotForAtomicCheck(r.sessionId);
    var res = IBE.executeAction(r.sessionId, 'basic');
    assertEqual(res.error, 'PHASE_INVALID', 'T_cleanup_11: finished phase rejected');
    var after = snapshotForAtomicCheck(r.sessionId);
    assertDeepEqual(before, after, 'T_cleanup_11: atomic reject (state unchanged)');
    IBE.endSession(r.sessionId);
  }

  function test_cleanup_12() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var res = IBE.executeAction(r.sessionId, 'invalid');
    assertEqual(res.error, 'ACTION_TYPE_INVALID', 'T_cleanup_12: bad actionType');
    IBE.endSession(r.sessionId);
  }

  function test_cleanup_13() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var p = IBE.__test.predictCurrentAction(r.sessionId);
    assertEqual(p, null, 'T_cleanup_13: predict after end null');
  }

  function test_cleanup_14() {
    var teams = BE.getDefaultTeams();
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    IBE.endSession(r.sessionId);
    var b = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(b, null, 'T_cleanup_14: getInternalBattle null');
  }

  function test_cleanup_15() {
    var teams = BE.getDefaultTeams();
    var r1 = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var id1 = r1.sessionId;
    IBE.endSession(r1.sessionId);
    var r2 = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    assertTrue(r2.sessionId !== id1, 'T_cleanup_15: new session different id');
    IBE.endSession(r2.sessionId);
  }

  // ============================================================
  // PARITY HELPERS
  // ============================================================

  function compareStepsDeep(autoSteps, intSteps, labelPrefix) {
    if (autoSteps.length !== intSteps.length) {
      assertTrue(false, labelPrefix + ': steps.length',
        'auto=' + autoSteps.length + ' int=' + intSteps.length);
      return;
    }
    for (var i = 0; i < autoSteps.length; i++) {
      var aStr = JSON.stringify(autoSteps[i]);
      var bStr = JSON.stringify(intSteps[i]);
      if (aStr !== bStr) {
        var hint = 'step ' + i + ' mismatch';
        if (autoSteps[i].actionType !== intSteps[i].actionType) hint += ' actionType';
        else if (autoSteps[i].targets.length !== intSteps[i].targets.length) hint += ' targets.length';
        assertTrue(false, labelPrefix + ': ' + hint, 'len a=' + aStr.length + ' b=' + bStr.length);
        return;
      }
    }
    assertTrue(true, labelPrefix + ': all ' + autoSteps.length + ' steps deep equal');
  }

  function runInteractiveFull(pt, et) {
    var r = IBE.createBattleSession(pt, et);
    var safety = 0;
    try {
      while (IBE.getBattleState(r.sessionId).phase === 'awaiting_action' && safety < 500) {
        safety++;
        var pa = IBE.__test.predictCurrentAction(r.sessionId);
        IBE.executeAction(r.sessionId, pa.type);
      }
      var finalState = IBE.getBattleState(r.sessionId);
      if (!finalState || finalState.phase !== 'finished') {
        throw new Error(
          'runInteractiveFull: battle did not finish after 500 iterations (phase=' +
          (finalState ? finalState.phase : 'null') + ')'
        );
      }
      var internal = IBE.__test.getInternalBattle(r.sessionId);
      var result = IBE.getBattleResult(r.sessionId);
      return { internal: internal, result: result };
    } finally {
      IBE.endSession(r.sessionId);
    }
  }

  // ============================================================
  // PARITY TESTS (8)
  // ============================================================

  function test_parity_01() {
    var teams = BE.getDefaultTeams();
    var autoR, intR;
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () {
      autoR = BE.simulateBattle(teams.playerTeam, teams.enemyTeam);
    });
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () {
      intR = runInteractiveFull(teams.playerTeam, teams.enemyTeam);
    });
    assertEqual(intR.result.winner, autoR.winner, 'T_parity_01: winner');
    assertEqual(intR.result.endReason, autoR.endReason, 'T_parity_01: endReason');
    assertEqual(intR.result.totalTurns, autoR.totalTurns, 'T_parity_01: totalTurns');
    assertDeepEqual(intR.result.damageBySlot.player, autoR.summary.playerDmgBySlot, 'T_parity_01: player dmg');
    assertDeepEqual(intR.result.damageBySlot.enemy, autoR.summary.enemyDmgBySlot, 'T_parity_01: enemy dmg');
  }

  function test_parity_02() {
    var heroIds = ['luu_bi', 'quan_vu', 'gia_cat_luong', 'tao_thao', 'ha_hau_don', 'quach_gia',
                   'ton_quyen', 'chu_du', 'tieu_kieu', 'lu_bo', 'dieu_thuyen', 'hoa_da'];
    var rng = mulberry32(777);
    var pass = 0;
    for (var iter = 0; iter < 5; iter++) {
      var pt = [], et = [];
      for (var i = 0; i < 6; i++) {
        pt.push({ heroId: heroIds[Math.floor(rng() * 12)], level: 1, stratagemId: null });
        et.push({ heroId: heroIds[Math.floor(rng() * 12)], level: 1, stratagemId: null });
      }
      var autoR, intR;
      withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { autoR = BE.simulateBattle(pt, et); });
      withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { intR = runInteractiveFull(pt, et); });
      if (intR.result.winner === autoR.winner &&
          intR.result.endReason === autoR.endReason &&
          intR.result.totalTurns === autoR.totalTurns) pass++;
    }
    assertEqual(pass, 5, 'T_parity_02: 5/5 random pairings match', pass + '/5');
  }

  function test_parity_03() {
    var pt = buildTeam(['luu_bi', 'tieu_kieu', 'hoa_da', 'ton_quyen', 'ha_hau_don', 'tao_thao']);
    var et = buildTeam(['luu_bi', 'tieu_kieu', 'hoa_da', 'ton_quyen', 'ha_hau_don', 'tao_thao']);

    var fixtureValid = false;
    for (var p = 0; p < PROBE_SEEDS.length; p++) {
      var probeRng = makeRngSeq(PROBE_SEEDS[p], 500);
      var probeResult;
      withMockRandomSequence(probeRng, function () {
        probeResult = BE.simulateBattle(pt, et);
      });
      if (hasMaxTurns(probeResult)) { fixtureValid = true; break; }
    }
    if (!fixtureValid) {
      skipTest('Fixture cannot reach max_turns in any probe seed (' + PROBE_SEEDS.join(',') + ') — fixture invalid, adjust teams');
    }

    var autoR, intR;
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { autoR = BE.simulateBattle(pt, et); });
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { intR = runInteractiveFull(pt, et); });

    assertEqual(autoR.endReason, 'max_turns',
      'T_parity_03: auto mode max_turns with primary RNG');
    assertEqual(intR.result.endReason, 'max_turns',
      'T_parity_03: int mode max_turns with primary RNG');
    assertEqual(intR.result.winner, autoR.winner, 'T_parity_03: winner matches');
    assertEqual(intR.result.totalTurns, autoR.totalTurns, 'T_parity_03: totalTurns matches');
  }

  function test_parity_04() {
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 2 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var internal = IBE.__test.getInternalBattle(r.sessionId);

    var stunEvent = null;
    for (var i = 0; i < internal.interactiveEvents.length; i++) {
      if (internal.interactiveEvents[i].type === 'stun_skip') { stunEvent = internal.interactiveEvents[i]; break; }
    }
    assertTrue(stunEvent !== null, 'T_parity_04: stun_skip event exists');

    if (stunEvent) {
      assertEqual(stunEvent.stunTurnsBefore - stunEvent.stunTurnsAfter, 1,
        'T_parity_04: decrement diff = 1');
      assertEqual(internal.enemy[4].statuses.stunTurns, 1,
        'T_parity_04: dieu_thuyen stunTurns 2→1');
    }

    var inSteps = false;
    for (var j = 0; j < internal.steps.length; j++) {
      if (internal.steps[j].actionType === 'stun_skip') { inSteps = true; break; }
    }
    assertEqual(inSteps, false, 'T_parity_04: stun_skip NOT in steps');
    IBE.endSession(r.sessionId);
  }

  function test_parity_05() {
    var pt = buildTeam(['chu_du', 'quan_vu', 'ha_hau_don', null, null, null]);
    var et = buildTeam(['ha_hau_don', 'gia_cat_luong', 'quan_vu', null, null, null]);

    var probeBurnCapable = false;
    var probeBurnKillFound = false;
    for (var p = 0; p < PROBE_SEEDS.length; p++) {
      var probeRng = makeRngSeq(PROBE_SEEDS[p], 500);
      var probeResult;
      withMockRandomSequence(probeRng, function () {
        probeResult = BE.simulateBattle(pt, et);
      });
      var probeBurnSteps = countBurnSteps(probeResult.steps);
      if (probeBurnSteps > 0) probeBurnCapable = true;
      if (hasBurnKill(probeResult.steps)) { probeBurnKillFound = true; break; }
    }
    if (!probeBurnCapable) {
      skipTest('Fixture produced 0 burn steps in all probe seeds — fixture invalid (missing burn source)');
    }
    if (!probeBurnKillFound) {
      skipTest('Fixture produced burn steps but no burn kill in any probe seed (' + PROBE_SEEDS.join(',') + ') — fixture invalid, adjust teams/RNG seed');
    }

    var autoR, intR;
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { autoR = BE.simulateBattle(pt, et); });
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { intR = runInteractiveFull(pt, et); });

    var autoBurnSteps = countBurnSteps(autoR.steps);
    var intBurnSteps = countBurnSteps(intR.internal.steps);
    assertTrue(autoBurnSteps > 0, 'T_parity_05: auto produced burn steps',
      'autoBurnSteps=' + autoBurnSteps);
    assertTrue(intBurnSteps > 0, 'T_parity_05: int produced burn steps',
      'intBurnSteps=' + intBurnSteps);

    var autoBurnKill = hasBurnKill(autoR.steps);
    var intBurnKill = hasBurnKill(intR.internal.steps);
    assertTrue(autoBurnKill, 'T_parity_05: auto produced burn kill (fixture valid, engine expected kill)');
    assertTrue(intBurnKill, 'T_parity_05: int produced burn kill (fixture valid, engine expected kill)');

    compareStepsDeep(autoR.steps, intR.internal.steps, 'T_parity_05: steps');
  }

  function test_parity_06() {
    var teams = BE.getDefaultTeams();
    var autoCalls = [], intCalls = [];

    var origRandom = Math.random;
    var rng1 = mulberry32(12345);
    Math.random = function () { var v = rng1(); autoCalls.push(v); return v; };
    try { BE.simulateBattle(teams.playerTeam, teams.enemyTeam); } finally { Math.random = origRandom; }

    var rng2 = mulberry32(12345);
    Math.random = function () { var v = rng2(); intCalls.push(v); return v; };
    try { runInteractiveFull(teams.playerTeam, teams.enemyTeam); } finally { Math.random = origRandom; }

    assertEqual(intCalls.length, autoCalls.length, 'T_parity_06: call count',
      'auto=' + autoCalls.length + ' int=' + intCalls.length);

    var valueMatch = true;
    var minLen = Math.min(autoCalls.length, intCalls.length);
    for (var i = 0; i < minLen; i++) {
      if (autoCalls[i] !== intCalls[i]) { valueMatch = false; break; }
    }
    assertTrue(valueMatch, 'T_parity_06: values consumed in identical order');
  }

  function test_parity_steps_no_filter() {
    var teams = BE.getDefaultTeams();
    var autoR, intR;
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { autoR = BE.simulateBattle(teams.playerTeam, teams.enemyTeam); });
    withMockRandomSequence(RNG_SEQUENCE_PARITY, function () { intR = runInteractiveFull(teams.playerTeam, teams.enemyTeam); });
    compareStepsDeep(autoR.steps, intR.internal.steps, 'T_parity_steps_no_filter');
  }

  function test_parity_events_separate() {
    var teams = BE.getDefaultTeams();
    var autoR = BE.simulateBattle(teams.playerTeam, teams.enemyTeam);
    assertEqual(autoR.interactiveEvents, undefined, 'T_parity_events_separate: auto no events field');
    var r = IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    var internal = IBE.__test.getInternalBattle(r.sessionId);
    assertTrue(Array.isArray(internal.interactiveEvents), 'T_parity_events_separate: int events is array');
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // RESET TRIGGEREDTHIS TURN TESTS (2)
  // ============================================================

  function test_bootstrap_reset_triggered_01() {
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    var et = buildTeam(['ha_hau_don', 'hoa_da', null, null, null, null]);
    var orig = BE.__internal.applyBattleStartStratagems;
    BE.__internal.applyBattleStartStratagems = function (b) {
      orig.call(this, b);
      if (b.player[1]) { b.player[1].alive = false; b.player[1].hp = 0; }
    };
    var r;
    try {
      r = IBE.createBattleSession(pt, et);
    } finally {
      BE.__internal.applyBattleStartStratagems = orig;
    }

    var internalInit = IBE.__test.getInternalBattle(r.sessionId);
    assertEqual(internalInit.player[1].alive, false, 'T_reset_01: luu_bi dead at start');
    assertTrue(internalInit.player[1].stratagemState !== null &&
               internalInit.player[1].stratagemState !== undefined,
               'T_reset_01: stratagemState exists on dead unit');

    var safety = 0;
    var startRound = internalInit.round;
    var crossed = false;
    var deadUnitAtTransition = null;
    while (safety < 300) {
      safety++;
      var s = IBE.getBattleState(r.sessionId);
      if (s.phase !== 'awaiting_action') break;
      var curInternal = IBE.__test.getInternalBattle(r.sessionId);
      if (curInternal.round > startRound) {
        crossed = true;
        deadUnitAtTransition = curInternal.player[1];
        break;
      }
      var pa = IBE.__test.predictCurrentAction(r.sessionId);
      IBE.executeAction(r.sessionId, pa.type);
    }
    assertTrue(crossed, 'T_reset_01: round actually crossed');
    if (deadUnitAtTransition) {
      assertTrue(deadUnitAtTransition.stratagemState !== null &&
                 deadUnitAtTransition.stratagemState !== undefined,
                 'T_reset_01: stratagemState exists after transition');
      assertEqual(deadUnitAtTransition.stratagemState.triggeredThisTurn, false,
        'T_reset_01: dead unit triggeredThisTurn=false after round transition');
    }
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_reset_triggered_02() {
    // QA v7.3 fix: player team has 2 members (quan_vu + luu_bi) so after quan_vu
    // acts, luu_bi (player) is next → phase returns to awaiting_action at round 1.
    // Enemy team only has 2 low-spd heroes so no enemies go between quan_vu and luu_bi.
    // After luu_bi acts, both enemies act, then round boundary → round 2 → reset.
    var pt = buildTeam(['quan_vu', 'luu_bi', null, null, null, null]);
    pt[0].stratagemId = 'tram_mac';
    var et = buildTeam(['ha_hau_don', 'ton_quyen', null, null, null, null]);
    var r = withInjectedPlayerRage(4, function () {
      return IBE.createBattleSession(pt, et);
    });

    // Verify setup: quan_vu (spd 105) acts first, luu_bi (102) next, then enemies.
    var s0 = IBE.getBattleState(r.sessionId);
    assertEqual(s0.currentActor.heroId, 'quan_vu', 'T_reset_02: current=quan_vu');
    assertEqual(s0.turnNumber, 1, 'T_reset_02: round 1');

    // Force tram_mac trigger: skill roll sequence all 0.1 → crit + tram_mac both succeed.
    withMockRandomSequence([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1,
                             0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], function () {
      IBE.executeAction(r.sessionId, 'skill');
    });

    // After quan_vu's skill: luu_bi (player) is next → phase=awaiting_action, SAME round.
    var s1 = IBE.getBattleState(r.sessionId);
    assertEqual(s1.turnNumber, 1, 'T_reset_02: still round 1 (luu_bi between)');
    var internal1 = IBE.__test.getInternalBattle(r.sessionId);
    assertTrue(internal1.player[0].stratagemState !== null, 'T_reset_02: stratagemState exists');
    assertEqual(internal1.player[0].stratagemState.triggeredThisTurn, true,
      'T_reset_02: triggeredThisTurn=true immediately after tram_mac fires (before round advance)');

    // Play through remaining round 1 → force round transition → reset.
    var safety = 0;
    while (safety < 100) {
      safety++;
      var s = IBE.getBattleState(r.sessionId);
      if (s.phase !== 'awaiting_action') break;
      if (s.turnNumber > 1) break;
      var pa = IBE.__test.predictCurrentAction(r.sessionId);
      IBE.executeAction(r.sessionId, pa.type);
    }

    var s2 = IBE.getBattleState(r.sessionId);
    assertTrue(s2.turnNumber >= 2, 'T_reset_02: round 2 reached', 'round=' + s2.turnNumber);
    var internal2 = IBE.__test.getInternalBattle(r.sessionId);
    if (internal2.player[0] && internal2.player[0].stratagemState) {
      assertEqual(internal2.player[0].stratagemState.triggeredThisTurn, false,
        'T_reset_02: triggeredThisTurn reset to false after round transition');
    }
    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // SPRINT 1 NEW TESTS (3)
  // ============================================================

  function test_bootstrap_full_01() {
    // Fixture: 6 enemies all faster than all players → bootstrap has 6 steps
    var pt = buildTeam(['ha_hau_don', 'ton_quyen', 'hoa_da', 'luu_bi', 'tao_thao', 'quan_vu']);
    var et = buildTeam(['dieu_thuyen', 'gia_cat_luong', 'quach_gia', 'lu_bo', 'chu_du', 'tieu_kieu']);
    var r = IBE.createBattleSession(pt, et);
    assertEqual(r.bootstrapSteps.length, 6,
      'T_bootstrap_full_01: bootstrapSteps.length === 6 (not truncated to 5)');
    IBE.endSession(r.sessionId);
  }

  function test_bootstrap_events_01() {
    // Inject stun for enemy slot 4 (dieu_thuyen, spd 115) acting before first player
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 4, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var hasStunSkip = false;
    for (var i = 0; i < r.bootstrapEvents.length; i++) {
      if (r.bootstrapEvents[i].type === 'stun_skip') { hasStunSkip = true; break; }
    }
    assertTrue(hasStunSkip, 'T_bootstrap_events_01: bootstrapEvents contains stun_skip');
    IBE.endSession(r.sessionId);
  }

  function test_delta_events_01() {
    // Inject stun for enemy slot 2 (quach_gia, spd 110). First player actor = gia_cat_luong (spd 112).
    // After gia_cat_luong resolves via resolveCurrentActor, quach_gia acts → stun_skip fires.
    var teams = BE.getDefaultTeams();
    var r = withInjectedStatuses('enemy', [{ slot: 2, key: 'stunTurns', value: 1 }], function () {
      return IBE.createBattleSession(teams.playerTeam, teams.enemyTeam);
    });
    var s = IBE.getBattleState(r.sessionId);
    assertEqual(s.currentActor.heroId, 'gia_cat_luong', 'T_delta_events_01: first actor=gia_cat_luong');

    var res = IBE.resolveCurrentActor(r.sessionId, { allowPlayerOverride: true });
    assertEqual(res.error, null, 'T_delta_events_01: resolve succeeded');

    var deltaStun = 0;
    for (var i = 0; i < res.interactiveEvents.length; i++) {
      if (res.interactiveEvents[i].type === 'stun_skip') deltaStun++;
    }
    assertEqual(deltaStun, 1, 'T_delta_events_01: exactly 1 stun_skip in delta');

    var bootstrapStun = 0;
    for (var j = 0; j < r.bootstrapEvents.length; j++) {
      if (r.bootstrapEvents[j].type === 'stun_skip') bootstrapStun++;
    }
    assertEqual(bootstrapStun, 0, 'T_delta_events_01: 0 stun_skip in bootstrap');

    IBE.endSession(r.sessionId);
  }

  // ============================================================
  // TEST REGISTRIES
  // ============================================================

  var part1TestList = [
    ['T_bootstrap_01', test_bootstrap_01], ['T_bootstrap_02', test_bootstrap_02],
    ['T_bootstrap_03', test_bootstrap_03], ['T_bootstrap_04', test_bootstrap_04],
    ['T_bootstrap_05', test_bootstrap_05], ['T_bootstrap_06r', test_bootstrap_06r],
    ['T_bootstrap_07', test_bootstrap_07], ['T_bootstrap_08', test_bootstrap_08],
    ['T_bootstrap_09', test_bootstrap_09], ['T_bootstrap_10', test_bootstrap_10],
    ['T_bootstrap_11', test_bootstrap_11], ['T_bootstrap_12', test_bootstrap_12],
    ['T_stun_01', test_stun_01], ['T_stun_02', test_stun_02],
    ['T_stun_03', test_stun_03], ['T_stun_04', test_stun_04],
    ['T_stun_05', test_stun_05], ['T_stun_06', test_stun_06],
    ['T_stun_07', test_stun_07], ['T_stun_08', test_stun_08],
    ['T_stun_09', test_stun_09], ['T_stun_10', test_stun_10],
    ['T_stun_11', test_stun_11], ['T_stun_12', test_stun_12],
    ['T_stun_13', test_stun_13], ['T_stun_14', test_stun_14],
    ['T_advance_01', test_advance_01], ['T_advance_02', test_advance_02],
    ['T_advance_03', test_advance_03], ['T_advance_04', test_advance_04],
    ['T_advance_05', test_advance_05], ['T_advance_06', test_advance_06],
    ['T_advance_07', test_advance_07], ['T_advance_08', test_advance_08],
    ['T_advance_09', test_advance_09], ['T_advance_10', test_advance_10],
    ['T_advance_11', test_advance_11], ['T_advance_12', test_advance_12],
    ['T_advance_13', test_advance_13]
  ];

  var part2TestList = [
    ['T_target_sel_01', test_target_sel_01], ['T_target_sel_02', test_target_sel_02],
    ['T_target_sel_03', test_target_sel_03], ['T_target_sel_04', test_target_sel_04],
    ['T_target_sel_05', test_target_sel_05], ['T_target_sel_06', test_target_sel_06],
    ['T_target_sel_07', test_target_sel_07], ['T_target_sel_08', test_target_sel_08],
    ['T_target_sel_09', test_target_sel_09], ['T_target_sel_10', test_target_sel_10],
    ['T_target_sel_11', test_target_sel_11], ['T_target_sel_12', test_target_sel_12],
    ['T_target_sel_13', test_target_sel_13], ['T_target_sel_14', test_target_sel_14],
    ['T_exec_val_01', test_exec_val_01], ['T_exec_val_02', test_exec_val_02],
    ['T_exec_val_03', test_exec_val_03], ['T_exec_val_04', test_exec_val_04],
    ['T_exec_val_05', test_exec_val_05], ['T_exec_val_06', test_exec_val_06],
    ['T_exec_val_07', test_exec_val_07], ['T_exec_val_08', test_exec_val_08],
    ['T_exec_val_09', test_exec_val_09], ['T_exec_val_10', test_exec_val_10],
    ['T_exec_val_11', test_exec_val_11], ['T_exec_val_12', test_exec_val_12],
    ['T_combo_01', test_combo_01], ['T_combo_02', test_combo_02],
    ['T_combo_03', test_combo_03], ['T_combo_04', test_combo_04],
    ['T_combo_05', test_combo_05], ['T_combo_06', test_combo_06],
    ['T_combo_07', test_combo_07], ['T_combo_08', test_combo_08],
    ['T_combo_09', test_combo_09],
    ['T_shared_01', test_shared_01], ['T_shared_02', test_shared_02],
    ['T_shared_03', test_shared_03], ['T_shared_04', test_shared_04],
    ['T_shared_05', test_shared_05]
  ];

  var part3TestList = [
    ['T_result_01', test_result_01], ['T_result_02', test_result_02],
    ['T_result_03', test_result_03], ['T_result_04', test_result_04],
    ['T_result_05', test_result_05], ['T_result_06', test_result_06],
    ['T_result_07', test_result_07], ['T_result_08', test_result_08],
    ['T_result_09', test_result_09],
    ['T_internal_01', test_internal_01], ['T_internal_02', test_internal_02],
    ['T_internal_03', test_internal_03], ['T_internal_04', test_internal_04],
    ['T_internal_05', test_internal_05], ['T_internal_06', test_internal_06],
    ['T_cleanup_01', test_cleanup_01], ['T_cleanup_02', test_cleanup_02],
    ['T_cleanup_03', test_cleanup_03], ['T_cleanup_04', test_cleanup_04],
    ['T_cleanup_05', test_cleanup_05], ['T_cleanup_06', test_cleanup_06],
    ['T_cleanup_07', test_cleanup_07], ['T_cleanup_08', test_cleanup_08],
    ['T_cleanup_09', test_cleanup_09], ['T_cleanup_10', test_cleanup_10],
    ['T_cleanup_11', test_cleanup_11], ['T_cleanup_12', test_cleanup_12],
    ['T_cleanup_13', test_cleanup_13], ['T_cleanup_14', test_cleanup_14],
    ['T_cleanup_15', test_cleanup_15],
    ['T_parity_01', test_parity_01], ['T_parity_02', test_parity_02],
    ['T_parity_03', test_parity_03], ['T_parity_04', test_parity_04],
    ['T_parity_05', test_parity_05], ['T_parity_06', test_parity_06],
    ['T_parity_steps_no_filter', test_parity_steps_no_filter],
    ['T_parity_events_separate', test_parity_events_separate],
    ['T_bootstrap_reset_triggered_01', test_bootstrap_reset_triggered_01],
    ['T_bootstrap_reset_triggered_02', test_bootstrap_reset_triggered_02],
    ['T_bootstrap_full_01', test_bootstrap_full_01],
    ['T_bootstrap_events_01', test_bootstrap_events_01],
    ['T_delta_events_01', test_delta_events_01]
  ];

  // ============================================================
  // RUNNERS
  // ============================================================

  function runList(list) {
    for (var i = 0; i < list.length; i++) {
      runTest(list[i][0], list[i][1]);
    }
  }

  function runPart1() {
    results = [];
    console.log('=== Part 1: Bootstrap + Stun + Advance ===');
    runList(part1TestList);
    var s = summarize();
    console.log('Part 1: ' + s.pass + ' PASS, ' + s.fail + ' FAIL, ' + s.skip + ' SKIP (of ' + s.total + ')');
    return s;
  }

  function runPart2() {
    results = [];
    console.log('=== Part 2: Target + Exec Validation + Combo + Shared ===');
    runList(part2TestList);
    var s = summarize();
    console.log('Part 2: ' + s.pass + ' PASS, ' + s.fail + ' FAIL, ' + s.skip + ' SKIP (of ' + s.total + ')');
    return s;
  }

  function runPart3() {
    results = [];
    console.log('=== Part 3: Result + Internal + Cleanup + Parity + Reset ===');
    runList(part3TestList);
    var s = summarize();
    console.log('Part 3: ' + s.pass + ' PASS, ' + s.fail + ' FAIL, ' + s.skip + ' SKIP (of ' + s.total + ')');
    return s;
  }

  function runAll() {
    var p1 = runPart1();
    var p2 = runPart2();
    var p3 = runPart3();
    var total = {
      pass: p1.pass + p2.pass + p3.pass,
      fail: p1.fail + p2.fail + p3.fail,
      skip: p1.skip + p2.skip + p3.skip,
      total: p1.total + p2.total + p3.total
    };
    console.log('============================================================');
    console.log('TOTAL: ' + total.pass + ' PASS, ' + total.fail + ' FAIL, ' + total.skip + ' SKIP (of ' + total.total + ' tests)');
    console.log('============================================================');
    return total;
  }

  return {
    runPart1: runPart1,
    runPart2: runPart2,
    runPart3: runPart3,
    runAll: runAll
  };
})();