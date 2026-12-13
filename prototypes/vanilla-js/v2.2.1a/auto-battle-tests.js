// auto-battle-tests.js - Sprint 1 Auto Battle Tests (v1.1)
// Node.js: node auto-battle-tests.js
// Browser: window.AutoBattleTests.runAll()
// 4 groups: parity, playback invariance, lifecycle, edge cases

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
    try { return fn(); } finally { Math.random = orig; }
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

  // ============================================================
  // GROUP 1: AUTO-RUN PARITY
  // ============================================================

  function testGroup1_AutoRunParity() {
    console.log('\n--- Group 1: Auto-run Parity ---');

    var pTeam = BE.getDefaultTeams().playerTeam;
    var eTeam = BE.getDefaultTeams().enemyTeam;
    var rngSeq = makeRngSeq(12345, 5000);

    var autoResult;
    withMockRandomSequence(rngSeq, function () {
      autoResult = BE.simulateBattle(pTeam, eTeam);
    });

    var record;
    withMockRandomSequence(rngSeq, function () {
      record = ABC.recordBattle(pTeam, eTeam);
    });

    assertEqual(record.finalResult.winner, autoResult.winner, 'G1: winner matches');
    assertEqual(record.finalResult.endReason, autoResult.endReason, 'G1: endReason matches');
    assertEqual(record.finalResult.totalTurns, autoResult.totalTurns, 'G1: totalTurns matches');
    assertDeepEqual(record.finalResult.damageBySlot.player, autoResult.summary.playerDmgBySlot,
      'G1: playerDmgBySlot matches');
    assertDeepEqual(record.finalResult.damageBySlot.enemy, autoResult.summary.enemyDmgBySlot,
      'G1: enemyDmgBySlot matches');
    assertEqual(record.totalSteps, autoResult.steps.length,
      'G1: totalSteps === steps.length (got=' + record.totalSteps + ', expected=' + autoResult.steps.length + ')');
  }

  // ============================================================
  // GROUP 2: PLAYBACK INVARIANCE
  // ============================================================

  function testGroup2_PlaybackInvariance() {
    console.log('\n--- Group 2: Playback Invariance (x1 / x2 / SKIP) ---');

    var pTeam = BE.getDefaultTeams().playerTeam;
    var eTeam = BE.getDefaultTeams().enemyTeam;
    var rngSeq = makeRngSeq(54321, 5000);

    var record;
    withMockRandomSequence(rngSeq, function () {
      record = ABC.recordBattle(pTeam, eTeam);
    });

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

    // 3.1: skip 3x → onBattleEnd fires exactly once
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
  // RUNNER
  // ============================================================

  function runAll() {
    results = [];
    console.log('=== Auto Battle Tests Sprint 1 (v1.1) ===');

    testGroup1_AutoRunParity();
    testGroup2_PlaybackInvariance();
    testGroup3_Lifecycle();
    testGroup4_EdgeCases();

    var total = results.length;
    var pass = 0, fail = 0;
    for (var i = 0; i < results.length; i++) {
      if (results[i].pass) pass++; else fail++;
    }
    console.log('\n=== TOTAL: ' + pass + '/' + total + ' passed, ' + fail + ' failed ===');
    return { total: total, pass: pass, fail: fail, results: results };
  }

  if (isNode) {
    module.exports = { runAll: runAll };
    if (require.main === module) {
      var r = runAll();
      if (r.fail > 0) process.exit(1);
    }
  }
  window.AutoBattleTests = { runAll: runAll };
})();
