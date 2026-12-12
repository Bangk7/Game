// tests.js - Regression suite v2.2.1a for engine.js v2.2.1
// Load order: data.js -> engine.js -> tests.js
// Run: BattleEngineTests.runAll()

window.BattleEngineTests = (function () {
  'use strict';

  var results = [];

  function log(pass, name, detail) {
    results.push({ pass: !!pass, name: name, detail: detail || '' });
    var prefix = pass ? '✓' : '✗';
    var line = prefix + ' ' + name + (detail ? '  [' + detail + ']' : '');
    if (pass) console.log(line); else console.error(line);
  }

  function assertEqual(actual, expected, name) {
    log(actual === expected, name, 'actual=' + actual + ' expected=' + expected);
  }

  function assertTrue(cond, name, detail) {
    log(cond, name, detail || '');
  }

  function withMockRandomSequence(values, fn) {
    var orig = Math.random;
    var idx = 0;
    Math.random = function () { var v = values[idx % values.length]; idx++; return v; };
    try { return fn(); } finally { Math.random = orig; }
  }

  function makeEmptyBattle() {
    return {
      player: [null, null, null, null, null, null],
      enemy: [null, null, null, null, null, null],
      steps: [], pendingCounters: [], turnNumber: 1,
      comboUsedThisRound: { player: {}, enemy: {} },
      damageBySlot: { player: [0,0,0,0,0,0], enemy: [0,0,0,0,0,0] }
    };
  }

  function makeInfo(unit) {
    return {
      side: unit.side, slot: unit.slot, dmg: 0, heal: 0, shield: 0,
      isCrit: false, negated: false, statusApplied: [],
      hpAfter: unit.hp, maxHp: unit.maxHp, rageAfter: unit.rage
    };
  }

  function findStepByActionType(battle, actionType) {
    for (var i = 0; i < battle.steps.length; i++) {
      if (battle.steps[i].actionType === actionType) return battle.steps[i];
    }
    return null;
  }

  // ============================================================
  // TEST 1: FRONT_ROW / BACK_ROW defined
  // ============================================================
  function test1_FrontRowBackRowNotThrowing() {
    try {
      var teams = BattleEngine.getDefaultTeams();
      var result = BattleEngine.simulateBattle(teams.playerTeam, teams.enemyTeam);
      assertTrue(result && result.winner !== undefined,
        'Test1: simulateBattle completes without ReferenceError',
        'winner=' + (result && result.winner));
    } catch (e) {
      log(false, 'Test1: simulateBattle completes without ReferenceError', 'threw: ' + e.message);
    }
  }

  // ============================================================
  // TEST 2: Rage on hit when shield absorbs all
  // ============================================================
  function test2_RageOnShieldAbsorb() {
    var battle = makeEmptyBattle();
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: null }, 'player', 0);
    var defender = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);

    defender.statuses.shieldAmount = 999999;
    defender.statuses.shieldTurns = 99;
    defender.rage = 0;

    var info = makeInfo(defender);
    BattleEngine.__test.computeAndApplyDamage(attacker, defender, 1.0,
      { isBasic: true, bonusCrit: 0 }, info, battle);

    assertEqual(defender.rage, 1, 'Test2: Defender gains +1 rage even when shield absorbs all damage');
    assertEqual(defender.hp, defender.maxHp, 'Test2: Defender HP unchanged (shield absorbed)');
  }

  // ============================================================
  // TEST 3: Rage on hit when vo_dich_thuan negates
  // ============================================================
  function test3_RageOnVoDichThuan() {
    var battle = makeEmptyBattle();
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: null }, 'player', 0);
    var defender = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: 'vo_dich_thuan' }, 'enemy', 0);

    defender.rage = 0;

    var info = makeInfo(defender);
    var result = BattleEngine.__test.computeAndApplyDamage(attacker, defender, 1.0,
      { isBasic: true, bonusCrit: 0 }, info, battle);

    assertEqual(result.negated, true, 'Test3: vo_dich_thuan negated the attack');
    assertEqual(defender.hp, defender.maxHp, 'Test3: Defender HP unchanged (negated)');
    assertEqual(defender.rage, 1, 'Test3: Defender gains +1 rage even when attack is negated');
  }

  // ============================================================
  // TEST 4: tram_mac once per turn even on failure
  // ============================================================
  function test4_TramMacOncePerTurn() {
    var battle = makeEmptyBattle();
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: 'tram_mac' }, 'player', 0);
    var defender1 = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);
    var defender2 = BattleEngine.__test.createUnit(
      { heroId: 'tao_thao', level: 1, stratagemId: null }, 'enemy', 1);

    attacker.crit = 0;

    withMockRandomSequence([0.99, 0.5, 0.99, 0.1], function () {
      var info1 = makeInfo(defender1);
      BattleEngine.__test.computeAndApplyDamage(attacker, defender1, 1.0,
        { isSkill: true, bonusCrit: 0 }, info1, battle);
      assertEqual(attacker.stratagemState.triggeredThisTurn, true,
        'Test4: tram_mac marks triggered after failed attempt');
      assertEqual(defender1.statuses.silenceTurns, 0,
        'Test4: defender1 not silenced (roll fail)');

      var info2 = makeInfo(defender2);
      BattleEngine.__test.computeAndApplyDamage(attacker, defender2, 1.0,
        { isSkill: true, bonusCrit: 0 }, info2, battle);
      assertEqual(defender2.statuses.silenceTurns, 0,
        'Test4: defender2 not silenced (NO retry within same turn)');
    });
  }

  // ============================================================
  // TEST 5: Burn bypasses DEF but absorbed by shield
  // ============================================================
  function test5_BurnDefShield() {
    var battle = makeEmptyBattle();
    var unit = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);

    assertTrue(unit.def > 0, 'Test5: unit has DEF > 0', 'def=' + unit.def);

    unit.statuses.burnTurns = 2;
    unit.statuses.burnAtkRatio = 0.25;
    unit.statuses.burnSourceAtk = 200;
    var hpBefore = unit.hp;
    BattleEngine.__test.processBurn(unit, battle);
    assertEqual(hpBefore - unit.hp, 50, 'Test5: burn bypasses DEF (full 50 dmg)');

    unit.hp = unit.maxHp;
    unit.statuses.burnTurns = 2;
    unit.statuses.shieldAmount = 30;
    unit.statuses.shieldTurns = 99;
    hpBefore = unit.hp;
    BattleEngine.__test.processBurn(unit, battle);
    assertEqual(hpBefore - unit.hp, 20, 'Test5: shield absorbed 30, HP took 20');
    assertEqual(unit.statuses.shieldAmount, 0, 'Test5: shield depleted');
  }

  // ============================================================
  // TEST 6: Burn triggers vo_dich_thuan on first damage
  // ============================================================
  function test6_BurnVoDichThuan() {
    var battle = makeEmptyBattle();
    var unit = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: 'vo_dich_thuan' }, 'enemy', 0);

    unit.statuses.burnTurns = 3;
    unit.statuses.burnAtkRatio = 0.25;
    unit.statuses.burnSourceAtk = 200;

    var hpBefore = unit.hp;
    BattleEngine.__test.processBurn(unit, battle);
    assertEqual(unit.hp, hpBefore, 'Test6: vo_dich_thuan negates first burn tick');
    assertEqual(unit.stratagemState.negateUsed, true, 'Test6: negate consumed');

    hpBefore = unit.hp;
    BattleEngine.__test.processBurn(unit, battle);
    assertTrue(unit.hp < hpBefore, 'Test6: second burn tick deals damage (negate used up)');
  }

  // ============================================================
  // TEST 7: Combo once per side per round
  // ============================================================
  function test7_ComboOncePerSidePerRound() {
    var battle = makeEmptyBattle();
    battle.player[0] = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: null }, 'player', 0);
    battle.player[1] = BattleEngine.__test.createUnit(
      { heroId: 'luu_bi', level: 1, stratagemId: null }, 'player', 1);
    battle.enemy[0] = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);

    battle.player[0].rage = 4;
    battle.player[1].rage = 4;

    var action1 = BattleEngine.__test.determineAction(battle.player[0], battle);
    assertEqual(action1.type, 'combo', 'Test7: first hero picks combo');
    battle.comboUsedThisRound.player[action1.combo.id] = true;

    var action2 = BattleEngine.__test.determineAction(battle.player[1], battle);
    assertEqual(action2.type, 'skill',
      'Test7: second hero in same pair falls back to skill (combo already used this round)');

    battle.comboUsedThisRound = { player: {}, enemy: {} };

    var action3 = BattleEngine.__test.determineAction(battle.player[1], battle);
    assertEqual(action3.type, 'combo', 'Test7: new round, combo available again');
  }

  // ============================================================
  // TEST 8: ally_front_all falls back to back row
  // ============================================================
  function test8_AllyFrontAllFallback() {
    var battle = makeEmptyBattle();
    battle.player[3] = BattleEngine.__test.createUnit(
      { heroId: 'ton_quyen', level: 1, stratagemId: null }, 'player', 3);
    battle.player[4] = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: null }, 'player', 4);

    var targets = BattleEngine.__test.resolveTargets('ally_front_all', battle.player[3], battle);

    assertEqual(targets.length, 2, 'Test8: fallback returns 2 targets (caster + back row ally)');
    assertTrue(targets.indexOf(battle.player[3]) !== -1, 'Test8: includes caster');
    assertTrue(targets.indexOf(battle.player[4]) !== -1, 'Test8: includes back row ally');
  }

  // ============================================================
  // TEST 9: Counter gives NO rage to either party
  // ============================================================
  function test9_CounterNoRageEitherParty() {
    var battle = makeEmptyBattle();
    var defender = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: null }, 'player', 0);

    defender.statuses.counterStanceTurns = 1;
    defender.statuses.counterStanceAtkRatio = 0.60;
    attacker.rage = 0;
    defender.rage = 0;

    BattleEngine.__test.processCounter(defender, attacker, battle);

    assertEqual(attacker.rage, 0, 'Test9: Counter receiver does NOT gain rage');
    assertEqual(defender.rage, 0, 'Test9: Counter-er does NOT gain rage');

    var pending = battle.pendingCounters[0];
    assertTrue(pending && pending.counterDmg > 0, 'Test9: Counter dealt damage',
      'dmg=' + (pending && pending.counterDmg));

    BattleEngine.__test.flushPendingCounters(battle);
    var step = battle.steps[battle.steps.length - 1];
    assertEqual(step.actionType, 'counter', 'Test9: step actionType = counter');
    assertEqual(step.targets[0].negated, false, 'Test9: step negated=false (normal counter)');
    assertTrue(step.targets[0].dmg > 0, 'Test9: step dmg > 0');
  }

  // ============================================================
  // TEST 10: Counter negated by vo_dich_thuan (unit + manual flush)
  // ============================================================
  function test10_Unit_CounterNegatedByVoDichThuan_ManualFlush() {
    var battle = makeEmptyBattle();
    var defender = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: 'vo_dich_thuan' }, 'player', 0);

    defender.statuses.counterStanceTurns = 1;
    defender.statuses.counterStanceAtkRatio = 0.60;
    attacker.statuses.shieldAmount = 500;
    attacker.statuses.shieldTurns = 5;

    var hpBefore = attacker.hp;
    BattleEngine.__test.processCounter(defender, attacker, battle);

    assertEqual(attacker.hp, hpBefore, 'Test10: HP unchanged (counter negated)');
    assertEqual(attacker.stratagemState.negateUsed, true, 'Test10: negate consumed');
    assertEqual(attacker.statuses.shieldAmount, 500,
      'Test10: shield untouched (negated before shield absorption)');
    assertEqual(attacker.rage, 0, 'Test10: no rage gained (counter rule)');
    assertEqual(battle.pendingCounters.length, 1, 'Test10: pending counter queued');
    assertEqual(battle.pendingCounters[0].negated, true, 'Test10: pending marked negated');
    assertEqual(battle.pendingCounters[0].counterDmg, 0, 'Test10: pending dmg=0');

    var stepsBefore = battle.steps.length;
    BattleEngine.__test.flushPendingCounters(battle);

    assertEqual(battle.steps.length, stepsBefore + 1, 'Test10: flush pushed exactly 1 step');
    assertEqual(battle.pendingCounters.length, 0, 'Test10: pending queue drained after flush');
    var step = battle.steps[battle.steps.length - 1];
    assertEqual(step.actionType, 'counter', 'Test10: step actionType = counter');
    assertEqual(step.targets[0].negated, true, 'Test10: step records negated=true');
    assertEqual(step.targets[0].dmg, 0, 'Test10: step records dmg=0');
    assertEqual(step.targets[0].hpAfter, hpBefore, 'Test10: step hpAfter unchanged');
  }

  // ============================================================
  // TEST 10b: Counter negated — FULL INTEGRATION via executeBasicAttack
  // ============================================================
  function test10b_Integration_CounterNegatedByVoDichThuan_AutoFlush() {
    var battle = makeEmptyBattle();
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: 'vo_dich_thuan' }, 'player', 0);
    var defender = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);

    attacker.crit = 0;
    defender.statuses.counterStanceTurns = 1;
    defender.statuses.counterStanceAtkRatio = 0.60;
    attacker.statuses.shieldAmount = 500;
    attacker.statuses.shieldTurns = 5;

    battle.player[0] = attacker;
    battle.enemy[0] = defender;

    var hpBefore = attacker.hp;
    var shieldBefore = attacker.statuses.shieldAmount;

    BattleEngine.__test.executeBasicAttack(attacker, battle);

    assertEqual(attacker.hp, hpBefore,
      'Test10b: attacker HP unchanged after full executeBasicAttack');
    assertEqual(attacker.statuses.shieldAmount, shieldBefore,
      'Test10b: attacker shield unchanged (counter negated)');
    assertEqual(attacker.stratagemState.negateUsed, true,
      'Test10b: vo_dich_thuan consumed by counter');
    assertEqual(attacker.rage, 2, 'Test10b: attacker rage=2 from basic (no counter rage)');
    assertEqual(defender.rage, 1, 'Test10b: defender rage=1 from on-hit');

    assertEqual(battle.steps.length, 2, 'Test10b: battle.steps has exactly 2 steps (basic + counter)');
    assertEqual(battle.steps[0].actionType, 'basic', 'Test10b: steps[0] is basic');
    assertEqual(battle.steps[1].actionType, 'counter', 'Test10b: steps[1] is counter');

    var counterStep = battle.steps[1];
    assertEqual(counterStep.actorSide, 'enemy', 'Test10b: counter step actorSide=enemy');
    assertEqual(counterStep.actorSlot, 0, 'Test10b: counter step actorSlot=0');
    assertEqual(counterStep.targets[0].side, 'player', 'Test10b: counter step target side=player');
    assertEqual(counterStep.targets[0].negated, true, 'Test10b: counter step negated=true');
    assertEqual(counterStep.targets[0].dmg, 0, 'Test10b: counter step dmg=0');
    assertEqual(counterStep.targets[0].hpAfter, hpBefore,
      'Test10b: counter step hpAfter unchanged');

    assertEqual(battle.pendingCounters.length, 0,
      'Test10b: pendingCounters drained by engine (auto-flush)');
  }

  // ============================================================
  // TEST 10c: Counter NOT negated — FULL INTEGRATION via executeBasicAttack
  // ============================================================
  function test10c_Integration_CounterNonNegated_AutoFlush() {
    var battle = makeEmptyBattle();
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: null }, 'player', 0);
    var defender = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: null }, 'enemy', 0);

    attacker.crit = 0;
    defender.statuses.counterStanceTurns = 1;
    defender.statuses.counterStanceAtkRatio = 0.60;

    battle.player[0] = attacker;
    battle.enemy[0] = defender;

    var hpBefore = attacker.hp;

    BattleEngine.__test.executeBasicAttack(attacker, battle);

    var counterStep = findStepByActionType(battle, 'counter');
    assertTrue(counterStep !== null, 'Test10c: counter step exists in battle.steps');
    assertEqual(counterStep.targets[0].negated, false, 'Test10c: counter step negated=false');
    assertTrue(counterStep.targets[0].dmg > 0, 'Test10c: counter step dmg>0',
      'dmg=' + (counterStep && counterStep.targets[0].dmg));
    assertTrue(attacker.hp < hpBefore, 'Test10c: attacker HP decreased',
      'before=' + hpBefore + ' after=' + attacker.hp);
    assertEqual(attacker.rage, 2,
      'Test10c: attacker rage=2 (basic only — counter gives no rage)');
    assertEqual(battle.pendingCounters.length, 0,
      'Test10c: pendingCounters drained');
  }

  // ============================================================
  // TEST 11: tram_mac does NOT retry when first target negated
  // QA v2.2.1a: random tail changed 0.5 → 0.1 so that a regression
  // (tram_mac skipping the roll entirely when negated) causes
  // defender2 to be silenced → assertion fails → bug detected.
  // With the correct fix: defender2 is NOT silenced because the
  // turn attempt was already consumed on defender1.
  // ============================================================
  function test11_TramMacNoRetryOnNegated() {
    var battle = makeEmptyBattle();
    var attacker = BattleEngine.__test.createUnit(
      { heroId: 'quan_vu', level: 1, stratagemId: 'tram_mac' }, 'player', 0);
    var defender1 = BattleEngine.__test.createUnit(
      { heroId: 'ha_hau_don', level: 1, stratagemId: 'vo_dich_thuan' }, 'enemy', 0);
    var defender2 = BattleEngine.__test.createUnit(
      { heroId: 'tao_thao', level: 1, stratagemId: null }, 'enemy', 1);

    attacker.crit = 0;

    // Random sequence trace (QA v2.2.1a):
    //   Call1 crit     = 0.99  → fail
    //   Call1 negate   → vo_dich_thuan consumes, damage negated
    //   Call1 tram_mac = 0.99  → fail, but triggeredThisTurn = true (MUST mark)
    //   Call2 crit     = 0.1   → fail
    //   Call2 tram_mac = SKIP  (triggeredThisTurn already true)
    //
    // If regression returns (tram_mac inside if(!negated)):
    //   Call1 tram_mac = SKIP  (never rolled, never marked)
    //   Call2 tram_mac = 0.1   → SUCCESS → defender2 silenced → FAIL
    withMockRandomSequence([0.99, 0.99, 0.1, 0.1], function () {
      var info1 = makeInfo(defender1);
      BattleEngine.__test.computeAndApplyDamage(attacker, defender1, 1.0,
        { isSkill: true, bonusCrit: 0 }, info1, battle);
      assertEqual(info1.negated, true, 'Test11: defender1 attack negated');
      assertEqual(attacker.stratagemState.triggeredThisTurn, true,
        'Test11: tram_mac marked triggered EVEN when target negated');
      assertEqual(defender1.statuses.silenceTurns, 0,
        'Test11: defender1 not silenced (roll failed)');

      var info2 = makeInfo(defender2);
      BattleEngine.__test.computeAndApplyDamage(attacker, defender2, 1.0,
        { isSkill: true, bonusCrit: 0 }, info2, battle);
      assertEqual(defender2.statuses.silenceTurns, 0,
        'Test11: defender2 not silenced (NO retry after negated first target)');
    });
  }

  // ============================================================
  // RUNNER
  // ============================================================
  function runAll() {
    results = [];
    console.log('=== Running BattleEngine v2.2.1a regression tests ===');

    test1_FrontRowBackRowNotThrowing();
    test2_RageOnShieldAbsorb();
    test3_RageOnVoDichThuan();
    test4_TramMacOncePerTurn();
    test5_BurnDefShield();
    test6_BurnVoDichThuan();
    test7_ComboOncePerSidePerRound();
    test8_AllyFrontAllFallback();
    test9_CounterNoRageEitherParty();
    test10_Unit_CounterNegatedByVoDichThuan_ManualFlush();
    test10b_Integration_CounterNegatedByVoDichThuan_AutoFlush();
    test10c_Integration_CounterNonNegated_AutoFlush();
    test11_TramMacNoRetryOnNegated();

    var total = results.length;
    var passed = 0, failed = 0;
    for (var i = 0; i < results.length; i++) {
      if (results[i].pass) passed++; else failed++;
    }
    console.log('\n=== ' + passed + '/' + total + ' passed, ' + failed + ' failed ===');
    return { total: total, passed: passed, failed: failed, results: results };
  }

  return { runAll: runAll };
})();
