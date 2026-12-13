// interactive-engine.js - Interactive Battle Engine v7 for 3Q Đấu Trí 9:16 (MVP)
// Depends on: window.BattleEngine v2.2.1 with __internal exposed (29 functions)
// Attaches to window.InteractiveBattleEngine
//
// Implements interactive APIs from INTERACTIVE_BATTLE_SPEC_V7.md and
// all v6 decisions retained by v7.
// Does NOT modify simulateBattle() or any engine.js logic.
//
// Load order: data.js -> engine.js -> interactive-engine.js -> interactive-tests.js

window.InteractiveBattleEngine = (function () {
  'use strict';

  var engine = window.BattleEngine;
  if (!engine || !engine.__internal) {
    throw new Error(
      'InteractiveBattleEngine requires engine.js v2.2.1 with __internal exposed (29 functions)'
    );
  }
  var internal = engine.__internal;

  var sessions = {};
  var sessionIdCounter = 0;

  // ============================================================
  // SNAPSHOT HELPERS (deep copies for public API returns)
  // ============================================================

  function copyStatuses(s) {
    return {
      armorBreakTurns: s.armorBreakTurns,
      armorBreakAmount: s.armorBreakAmount,
      silenceTurns: s.silenceTurns,
      stunTurns: s.stunTurns,
      burnTurns: s.burnTurns,
      burnAtkRatio: s.burnAtkRatio,
      burnSourceAtk: s.burnSourceAtk,
      shieldAmount: s.shieldAmount,
      shieldTurns: s.shieldTurns,
      counterStanceTurns: s.counterStanceTurns,
      counterStanceAtkRatio: s.counterStanceAtkRatio,
      buffTurns: s.buffTurns,
      buffAtkRatio: s.buffAtkRatio,
      buffDefRatio: s.buffDefRatio,
      critBonusTurns: s.critBonusTurns,
      critBonus: s.critBonus
    };
  }

  function snapshotUnit(unit) {
    if (!unit) return null;
    return {
      side: unit.side,
      slot: unit.slot,
      heroId: unit.heroId,
      heroName: unit.hero.name,
      hp: unit.hp,
      maxHp: unit.maxHp,
      atk: unit.atk,
      def: unit.def,
      spd: unit.spd,
      crit: unit.crit,
      rage: unit.rage,
      alive: unit.alive,
      statuses: copyStatuses(unit.statuses),
      stratagemId: unit.stratagemId
    };
  }

  function snapshotStep(step) {
    var targets = [];
    for (var t = 0; t < step.targets.length; t++) {
      var tg = step.targets[t];
      targets.push({
        side: tg.side,
        slot: tg.slot,
        dmg: tg.dmg,
        heal: tg.heal,
        shield: tg.shield,
        isCrit: tg.isCrit,
        negated: tg.negated,
        statusApplied: tg.statusApplied.slice(),
        hpAfter: tg.hpAfter,
        maxHp: tg.maxHp,
        rageAfter: tg.rageAfter
      });
    }
    return {
      turn: step.turn,
      actorSide: step.actorSide,
      actorSlot: step.actorSlot,
      actorId: step.actorId,
      actionType: step.actionType,
      skillName: step.skillName,
      comboId: step.comboId,
      quote: step.quote,
      targets: targets,
      actorRageAfter: step.actorRageAfter
    };
  }

  function snapshotEvent(event) {
    return {
      type: event.type,
      turn: event.turn,
      side: event.side,
      slot: event.slot,
      heroId: event.heroId,
      stunTurnsBefore: event.stunTurnsBefore,
      stunTurnsAfter: event.stunTurnsAfter,
      afterStepCount: event.afterStepCount
    };
  }

  function lastN(array, n) {
    if (array.length === 0) return [];
    if (array.length <= n) return array.slice();
    return array.slice(array.length - n);
  }

  // ============================================================
  // AVAILABILITY HELPERS
  // Distinguish "available to player" from "AI priority".
  // ============================================================

  function isComboAvailable(actor, battle) {
    if (!actor.hero.comboId) return false;

    var combo = internal.findComboById(actor.hero.comboId);
    if (!combo) return false;

    if (!Array.isArray(combo.pair) || combo.pair.length !== 2) return false;
    if (combo.pair.indexOf(actor.heroId) === -1) return false;

    if (actor.rage < GAME_CONFIG.MAX_RAGE) return false;
    if (actor.statuses.silenceTurns > 0) return false;

    var partnerId = combo.pair[0] === actor.heroId ? combo.pair[1] : combo.pair[0];
    if (!partnerId) return false;
    if (partnerId === actor.heroId) return false;

    var comboUsed = (battle.comboUsedThisRound && battle.comboUsedThisRound[actor.side]) || {};
    if (comboUsed[combo.id]) return false;

    var allies = internal.getLivingAllies(actor.side, battle);
    for (var i = 0; i < allies.length; i++) {
      if (allies[i].heroId === partnerId) return combo;
    }
    return false;
  }

  function isSkillAvailable(actor, battle) {
    if (actor.statuses.silenceTurns > 0) return false;
    if (actor.rage < GAME_CONFIG.MAX_RAGE) return false;
    return true;
  }

  function getAvailableActions(actor, battle) {
    var actions = [{ type: 'basic' }];
    if (isSkillAvailable(actor, battle)) {
      actions.push({ type: 'skill', skill: actor.hero.skill });
    }
    var combo = isComboAvailable(actor, battle);
    if (combo) {
      actions.push({ type: 'combo', combo: combo });
    }
    return actions;
  }

  // ============================================================
  // TARGET HELPERS
  // ============================================================

  function normalizeTargets(input) {
    if (input === undefined || input === null) return undefined;
    if (Array.isArray(input) && input.length === 0) return undefined;
    return input;
  }

  function getActionTargetType(actionType, actor, battle) {
    if (actionType === 'basic') return 'enemy_front_single';
    if (actionType === 'skill') return actor.hero.skill.target;
    if (actionType === 'combo') {
      var combo = internal.findComboById(actor.hero.comboId);
      return combo ? combo.target : null;
    }
    return null;
  }

  function isPlayerChoiceTarget(targetType) {
    return targetType === 'enemy_front_single';
  }

  function getSelectCount(targetType) {
    if (targetType === 'enemy_front_single') return 1;
    return null;
  }

  function getCandidateSlots(targetType, actor, battle) {
    if (targetType !== 'enemy_front_single') return [];

    var enemies = internal.getLivingEnemies(actor.side, battle);
    var front = [];
    var back = [];
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (GAME_CONFIG.FRONT_ROW.indexOf(e.slot) !== -1) {
        front.push({ side: e.side, slot: e.slot });
      } else if (GAME_CONFIG.BACK_ROW.indexOf(e.slot) !== -1) {
        back.push({ side: e.side, slot: e.slot });
      }
    }
    return front.length > 0 ? front : back;
  }

  function validateTargetsForAction(normalized, actionType, actor, battle) {
    var targetType = getActionTargetType(actionType, actor, battle);
    var isChoice = isPlayerChoiceTarget(targetType);
    var selectCount = getSelectCount(targetType);

    if (!isChoice) {
      if (normalized !== undefined) {
        return { ok: false, error: 'TARGETS_NOT_ALLOWED', code: 'targets_not_allowed' };
      }
      return { ok: true, targetSlots: undefined };
    }

    if (normalized === undefined) {
      return { ok: true, targetSlots: undefined };
    }

    if (!Array.isArray(normalized)) {
      return { ok: false, error: 'TARGET_INVALID', code: 'target_invalid', details: { reason: 'not_array' } };
    }

    if (normalized.length !== selectCount) {
      return {
        ok: false,
        error: 'TARGET_INVALID',
        code: 'target_invalid',
        details: { reason: 'length_mismatch', got: normalized.length, expected: selectCount }
      };
    }

    var candidates = getCandidateSlots(targetType, actor, battle);

    for (var i = 0; i < normalized.length; i++) {
      var t = normalized[i];

      if (!t || typeof t !== 'object') {
        return { ok: false, error: 'TARGET_INVALID', code: 'target_invalid', details: { reason: 'bad_shape', index: i } };
      }
      if (t.side !== 'enemy') {
        return { ok: false, error: 'TARGET_INVALID', code: 'target_invalid', details: { reason: 'bad_side', index: i } };
      }
      if (typeof t.slot !== 'number' || t.slot < 0 || t.slot > 5 || Math.floor(t.slot) !== t.slot) {
        return { ok: false, error: 'TARGET_INVALID', code: 'target_invalid', details: { reason: 'bad_slot', index: i } };
      }

      var inCandidates = false;
      for (var c = 0; c < candidates.length; c++) {
        if (candidates[c].side === t.side && candidates[c].slot === t.slot) {
          inCandidates = true;
          break;
        }
      }
      if (!inCandidates) {
        return { ok: false, error: 'TARGET_INVALID', code: 'target_invalid', details: { reason: 'not_candidate', index: i } };
      }

      var unit = battle[t.side][t.slot];
      if (!unit || !unit.alive) {
        return { ok: false, error: 'TARGET_INVALID', code: 'target_invalid', details: { reason: 'dead_or_missing', index: i } };
      }
    }

    return { ok: true, targetSlots: normalized };
  }

  // ============================================================
  // STATE MACHINE HELPERS
  // ============================================================

  function resetTriggeredThisTurn(battle) {
    var sides = ['player', 'enemy'];
    for (var s = 0; s < sides.length; s++) {
      var list = battle[sides[s]];
      for (var i = 0; i < list.length; i++) {
        if (list[i]) {
          list[i].stratagemState.triggeredThisTurn = false;
        }
      }
    }
  }

  function checkAndFinishIfKO(battle) {
    var check = internal.checkWinCondition(battle);
    if (check) {
      battle.phase = 'finished';
      battle.winner = check.winner;
      battle.endReason = 'ko';
      return true;
    }
    return false;
  }

  function advancePointer(battle) {
    battle.orderIndex++;
    if (battle.orderIndex >= battle.order.length) {
      battle.round++;
      if (battle.round > GAME_CONFIG.MAX_TURNS) {
        var result = internal.applyMaxTurnsRule(battle);
        battle.phase = 'finished';
        battle.winner = result.winner;
        battle.endReason = 'max_turns';
        battle.turnNumber = GAME_CONFIG.MAX_TURNS;
        return;
      }
      battle.turnNumber = battle.round;
      battle.comboUsedThisRound = { player: {}, enemy: {} };
      resetTriggeredThisTurn(battle);
      battle.order = internal.getTurnOrder(battle);
      battle.orderIndex = 0;
    }
  }

  function resolveStunSkip(actor, battle) {
    var stunBefore = actor.statuses.stunTurns;
    actor.statuses.stunTurns = actor.statuses.stunTurns - 1;
    var stunAfter = actor.statuses.stunTurns;

    battle.interactiveEvents.push({
      type: 'stun_skip',
      turn: battle.turnNumber,
      side: actor.side,
      slot: actor.slot,
      heroId: actor.heroId,
      stunTurnsBefore: stunBefore,
      stunTurnsAfter: stunAfter,
      afterStepCount: battle.steps.length
    });

    internal.decrementOtherStatuses(actor);
  }

  function advanceUntilPlayerOrFinish(battle) {
    var guard = 0;
    var guardMax = (GAME_CONFIG.MAX_TURNS + 1) * 12 * 3;

    while (battle.phase !== 'finished') {
      guard++;
      if (guard > guardMax) {
        battle.phase = 'finished';
        battle.winner = 'draw';
        battle.endReason = 'max_turns';
        return;
      }

      var actor = battle.order[battle.orderIndex];

      if (!actor || !actor.alive) {
        advancePointer(battle);
        continue;
      }

      internal.processBurn(actor, battle);

      if (checkAndFinishIfKO(battle)) return;
      if (!actor.alive) {
        advancePointer(battle);
        continue;
      }

      if (actor.statuses.stunTurns > 0) {
        resolveStunSkip(actor, battle);
        if (checkAndFinishIfKO(battle)) return;
        advancePointer(battle);
        continue;
      }

      if (actor.side === 'player') {
        battle.phase = 'awaiting_action';
        return;
      }

      var enemyAction = internal.determineAction(actor, battle);
      internal.executeAction(actor, enemyAction, battle);
      internal.decrementOtherStatuses(actor);

      if (checkAndFinishIfKO(battle)) return;
      advancePointer(battle);
    }
  }

  // ============================================================
  // BASIC ATTACK WITH PRESET TARGETS
  // Mirrors engine.js executeBasicAttack byte-for-byte except for
  // target list computation. Uses primitives from internal.
  // ============================================================

  function executeBasicAttackWithTargets(unit, battle, targetSlots) {
    var targets = [];
    for (var i = 0; i < targetSlots.length; i++) {
      var ts = targetSlots[i];
      var u = battle[ts.side][ts.slot];
      if (u && u.alive) targets.push(u);
    }

    var step = {
      turn: battle.turnNumber,
      actorSide: unit.side,
      actorSlot: unit.slot,
      actorId: unit.heroId,
      actionType: 'basic',
      skillName: 'Đánh Thường',
      comboId: null,
      quote: '',
      targets: [],
      actorRageAfter: 0
    };

    var damageResults = [];
    for (var t = 0; t < targets.length; t++) {
      var target = targets[t];
      if (!target.alive) continue;
      var info = internal.createTargetInfo(target);
      var result = internal.computeAndApplyDamage(unit, target, 1.0, {
        bonusCrit: 0,
        isBasic: true
      }, info, battle);
      damageResults.push({ target: target, result: result, info: info });
    }

    for (var k = 0; k < damageResults.length; k++) {
      var dr = damageResults[k];
      if (dr.result.defenderAlive && dr.result.hasCounter && !dr.result.negated) {
        internal.processCounter(dr.target, unit, battle);
      }
    }

    for (var m = 0; m < damageResults.length; m++) {
      var dm = damageResults[m];
      dm.info.hpAfter = dm.target.hp;
      dm.info.rageAfter = dm.target.rage;
      step.targets.push(dm.info);
    }

    if (targets.length > 0) {
      internal.gainRage(unit, GAME_CONFIG.RAGE_ON_ATTACK);
    }

    step.actorRageAfter = unit.rage;
    battle.steps.push(step);
    internal.flushPendingCounters(battle);
  }

  // ============================================================
  // PUBLIC API — CREATE SESSION
  // ============================================================

  function createBattleSession(playerTeam, enemyTeam) {
    var battle = {
      player: [],
      enemy: [],
      steps: [],
      pendingCounters: [],
      turnNumber: 1,
      comboUsedThisRound: { player: {}, enemy: {} },
      damageBySlot: {
        player: [0, 0, 0, 0, 0, 0],
        enemy: [0, 0, 0, 0, 0, 0]
      },
      mode: 'interactive',
      phase: 'advancing',
      winner: null,
      endReason: null,
      round: 1,
      order: [],
      orderIndex: 0,
      interactiveEvents: []
    };

    var i;
    for (i = 0; i < 6; i++) {
      battle.player.push(internal.createUnit(playerTeam ? playerTeam[i] : null, 'player', i));
      battle.enemy.push(internal.createUnit(enemyTeam ? enemyTeam[i] : null, 'enemy', i));
    }

    internal.applyBattleStartStratagems(battle);

    // B1 — init round 1
    battle.comboUsedThisRound = { player: {}, enemy: {} };
    resetTriggeredThisTurn(battle);
    battle.order = internal.getTurnOrder(battle);
    battle.orderIndex = 0;

    // B2 — advance until first player or finish
    advanceUntilPlayerOrFinish(battle);

    sessionIdCounter++;
    var sessionId = 'sess_' + sessionIdCounter;
    sessions[sessionId] = battle;

    // ADDITIVE: full bootstrap snapshot (not truncated to last 5)
    var bootstrapSteps = [];
    for (var bs = 0; bs < battle.steps.length; bs++) {
      bootstrapSteps.push(snapshotStep(battle.steps[bs]));
    }
    var bootstrapEvents = [];
    for (var be = 0; be < battle.interactiveEvents.length; be++) {
      bootstrapEvents.push(snapshotEvent(battle.interactiveEvents[be]));
    }

    return {
      sessionId: sessionId,
      state: getBattleState(sessionId),
      bootstrapSteps: bootstrapSteps,
      bootstrapEvents: bootstrapEvents
    };
  }

  // ============================================================
  // PUBLIC API — GET BATTLE STATE
  // ============================================================

  function getBattleState(sessionId) {
    var battle = sessions[sessionId];
    if (!battle) return null;

    var playerSnap = [];
    var enemySnap = [];
    var i;

    for (i = 0; i < 6; i++) {
      playerSnap.push(snapshotUnit(battle.player[i]));
      enemySnap.push(snapshotUnit(battle.enemy[i]));
    }

    var currentActor = null;
    if (battle.phase === 'awaiting_action') {
      var actor = battle.order[battle.orderIndex];
      if (actor && actor.alive) {
        currentActor = {
          side: actor.side,
          slot: actor.slot,
          heroId: actor.heroId,
          rage: actor.rage,
          hp: actor.hp,
          maxHp: actor.maxHp
        };
      }
    }

    var lastSteps = [];
    var recentSteps = lastN(battle.steps, 5);
    for (i = 0; i < recentSteps.length; i++) {
      lastSteps.push(snapshotStep(recentSteps[i]));
    }

    var lastEvents = [];
    var recentEvents = lastN(battle.interactiveEvents, 5);
    for (i = 0; i < recentEvents.length; i++) {
      lastEvents.push(snapshotEvent(recentEvents[i]));
    }

    var comboUsedPlayer = {};
    var comboUsedEnemy = {};
    var pk;
    for (pk in battle.comboUsedThisRound.player) {
      if (battle.comboUsedThisRound.player.hasOwnProperty(pk)) {
        comboUsedPlayer[pk] = battle.comboUsedThisRound.player[pk];
      }
    }
    for (pk in battle.comboUsedThisRound.enemy) {
      if (battle.comboUsedThisRound.enemy.hasOwnProperty(pk)) {
        comboUsedEnemy[pk] = battle.comboUsedThisRound.enemy[pk];
      }
    }

    return {
      turnNumber: battle.turnNumber,
      phase: battle.phase,
      currentActor: currentActor,
      player: playerSnap,
      enemy: enemySnap,
      winner: battle.winner,
      endReason: battle.endReason,
      comboUsedThisRound: {
        player: comboUsedPlayer,
        enemy: comboUsedEnemy
      },
      stepsCount: battle.steps.length,
      lastSteps: lastSteps,
      interactiveEventsCount: battle.interactiveEvents.length,
      lastInteractiveEvents: lastEvents
    };
  }

  // ============================================================
  // PUBLIC API — GET CURRENT ACTOR
  // ============================================================

  function getCurrentActor(sessionId) {
    var battle = sessions[sessionId];
    if (!battle) return null;
    if (battle.phase !== 'awaiting_action') return null;

    var actor = battle.order[battle.orderIndex];
    if (!actor || !actor.alive) return null;

    return {
      side: actor.side,
      slot: actor.slot,
      heroId: actor.heroId,
      rage: actor.rage,
      hp: actor.hp,
      maxHp: actor.maxHp
    };
  }

  // ============================================================
  // PUBLIC API — GET VALID ACTIONS
  // ============================================================

  function getValidActions(sessionId) {
    var battle = sessions[sessionId];
    if (!battle) return [];
    if (battle.phase !== 'awaiting_action') return [];

    var actor = battle.order[battle.orderIndex];
    if (!actor || !actor.alive) return [];

    var available = getAvailableActions(actor, battle);
    var result = [];

    for (var i = 0; i < available.length; i++) {
      var a = available[i];
      if (a.type === 'basic') {
        result.push({ type: 'basic' });
      } else if (a.type === 'skill') {
        result.push({
          type: 'skill',
          skillName: a.skill.name,
          rageCost: GAME_CONFIG.MAX_RAGE
        });
      } else if (a.type === 'combo') {
        result.push({
          type: 'combo',
          comboId: a.combo.id,
          comboName: a.combo.name,
          rageCost: GAME_CONFIG.MAX_RAGE
        });
      }
    }
    return result;
  }

  // ============================================================
  // PUBLIC API — GET VALID TARGETS
  // ============================================================

  function getValidTargets(sessionId, actionType) {
    var battle = sessions[sessionId];
    if (!battle) return null;
    if (battle.phase !== 'awaiting_action') return null;

    var actor = battle.order[battle.orderIndex];
    if (!actor || !actor.alive) return null;

    if (actionType !== 'basic' && actionType !== 'skill' && actionType !== 'combo') {
      return null;
    }

    var available = getAvailableActions(actor, battle);
    var exists = false;
    for (var i = 0; i < available.length; i++) {
      if (available[i].type === actionType) { exists = true; break; }
    }
    if (!exists) return null;

    var targetType = getActionTargetType(actionType, actor, battle);
    if (!targetType) return null;

    var autoRaw = internal.resolveTargets(targetType, actor, battle);
    var autoTargets = [];
    for (var t = 0; t < autoRaw.length; t++) {
      var at = autoRaw[t];
      autoTargets.push({
        side: at.side,
        slot: at.slot,
        heroId: at.heroId,
        hp: at.hp,
        maxHp: at.maxHp,
        alive: at.alive
      });
    }

    var isChoice = isPlayerChoiceTarget(targetType);
    var selectCount = getSelectCount(targetType);
    var candidateSlots = isChoice ? getCandidateSlots(targetType, actor, battle) : [];

    return {
      autoTargets: autoTargets,
      candidateSlots: candidateSlots,
      targetType: targetType,
      isPlayerChoice: isChoice,
      selectCount: selectCount
    };
  }

  // ============================================================
  // PUBLIC API — EXECUTE ACTION
  // ============================================================

  function executeAction(sessionId, actionType, targetSlots) {
    // V1: session exists
    var battle = sessions[sessionId];
    if (!battle) {
      return { error: 'SESSION_NOT_FOUND', code: 'no_session' };
    }

    // V2: phase is awaiting_action
    if (battle.phase !== 'awaiting_action') {
      return { error: 'PHASE_INVALID', code: 'phase_' + battle.phase };
    }

    // V3: actionType valid
    if (actionType !== 'basic' && actionType !== 'skill' && actionType !== 'combo') {
      return { error: 'ACTION_TYPE_INVALID', code: 'bad_action_type' };
    }

    // V4: current actor is player
    var actor = battle.order[battle.orderIndex];
    if (!actor || !actor.alive) {
      return { error: 'PHASE_INVALID', code: 'no_actor' };
    }
    if (actor.side !== 'player') {
      return { error: 'ACTOR_NOT_PLAYER', code: 'actor_enemy' };
    }

    // V5: actionType is in valid actions
    var available = getAvailableActions(actor, battle);
    var actionObj = null;
    for (var i = 0; i < available.length; i++) {
      if (available[i].type === actionType) { actionObj = available[i]; break; }
    }
    if (!actionObj) {
      var availTypes = [];
      for (var j = 0; j < available.length; j++) {
        availTypes.push({ type: available[j].type });
      }
      return {
        error: 'ACTION_NOT_AVAILABLE',
        code: 'action_unavailable',
        availableActions: availTypes
      };
    }

    // Normalize targets
    var normalized = normalizeTargets(targetSlots);

    // MVP: only basic attack supports target override.
    if (normalized !== undefined && actionType !== 'basic') {
      return { error: 'TARGETS_NOT_ALLOWED', code: 'targets_not_allowed' };
    }

    // V6/V7: validate targets
    var targetValidation = validateTargetsForAction(normalized, actionType, actor, battle);
    if (!targetValidation.ok) {
      return {
        error: targetValidation.error,
        code: targetValidation.code,
        details: targetValidation.details
      };
    }

    // === EXECUTE ===
    var stepsBefore = battle.steps.length;
    var eventsBefore = battle.interactiveEvents.length;

    if (actionType === 'basic') {
      if (normalized !== undefined) {
        executeBasicAttackWithTargets(actor, battle, normalized);
      } else {
        internal.executeBasicAttack(actor, battle);
      }
    } else if (actionType === 'skill') {
      internal.executeSkillAction(actor, actor.hero.skill, battle);
    } else if (actionType === 'combo') {
      if (!battle.comboUsedThisRound[actor.side]) {
        battle.comboUsedThisRound[actor.side] = {};
      }
      battle.comboUsedThisRound[actor.side][actionObj.combo.id] = true;
      internal.executeComboAction(actor, actionObj.combo, battle);
    }

    internal.decrementOtherStatuses(actor);

    if (!checkAndFinishIfKO(battle)) {
      advancePointer(battle);
      advanceUntilPlayerOrFinish(battle);
    }

    // Build delta steps
    var newSteps = [];
    for (var k = stepsBefore; k < battle.steps.length; k++) {
      newSteps.push(snapshotStep(battle.steps[k]));
    }
    // ADDITIVE: delta events
    var newEvents = [];
    for (var e = eventsBefore; e < battle.interactiveEvents.length; e++) {
      newEvents.push(snapshotEvent(battle.interactiveEvents[e]));
    }

    var currentActorResult = null;
    if (battle.phase === 'awaiting_action') {
      var ca = battle.order[battle.orderIndex];
      if (ca && ca.alive) {
        currentActorResult = {
          side: ca.side,
          slot: ca.slot,
          heroId: ca.heroId,
          rage: ca.rage,
          hp: ca.hp,
          maxHp: ca.maxHp
        };
      }
    }

    return {
      error: null,
      steps: newSteps,
      interactiveEvents: newEvents,
      phase: battle.phase,
      winner: battle.winner,
      endReason: battle.endReason,
      currentActor: currentActorResult
    };
  }

  // ============================================================
  // PUBLIC API — RESOLVE CURRENT ACTOR
  // ============================================================

  function resolveCurrentActor(sessionId, options) {
    options = options || {};
    var allowPlayerOverride = options.allowPlayerOverride === true;

    var battle = sessions[sessionId];
    if (!battle) {
      return { error: 'SESSION_NOT_FOUND', code: 'no_session' };
    }

    if (battle.phase !== 'awaiting_action') {
      return { error: 'PHASE_INVALID', code: 'phase_' + battle.phase };
    }

    var actor = battle.order[battle.orderIndex];
    if (!actor || !actor.alive) {
      return { error: 'PHASE_INVALID', code: 'no_actor' };
    }

    if (actor.side === 'enemy') {
      return { error: 'INTERNAL_STATE_INVALID', code: 'enemy_in_awaiting' };
    }

    if (!allowPlayerOverride) {
      return {
        error: 'PLAYER_TURN_CANNOT_AUTO_RESOLVE',
        code: 'player_turn_protected'
      };
    }

    var stepsBefore = battle.steps.length;
    var eventsBefore = battle.interactiveEvents.length;

    var autoAction = internal.determineAction(actor, battle);
    internal.executeAction(actor, autoAction, battle);
    internal.decrementOtherStatuses(actor);

    if (!checkAndFinishIfKO(battle)) {
      advancePointer(battle);
      advanceUntilPlayerOrFinish(battle);
    }

    var newSteps = [];
    for (var k = stepsBefore; k < battle.steps.length; k++) {
      newSteps.push(snapshotStep(battle.steps[k]));
    }
    // ADDITIVE: delta events
    var newEvents = [];
    for (var e = eventsBefore; e < battle.interactiveEvents.length; e++) {
      newEvents.push(snapshotEvent(battle.interactiveEvents[e]));
    }

    var currentActorResult = null;
    if (battle.phase === 'awaiting_action') {
      var ca = battle.order[battle.orderIndex];
      if (ca && ca.alive) {
        currentActorResult = {
          side: ca.side,
          slot: ca.slot,
          heroId: ca.heroId,
          rage: ca.rage,
          hp: ca.hp,
          maxHp: ca.maxHp
        };
      }
    }

    return {
      error: null,
      steps: newSteps,
      interactiveEvents: newEvents,
      phase: battle.phase,
      winner: battle.winner,
      endReason: battle.endReason,
      currentActor: currentActorResult
    };
  }

  // ============================================================
  // PUBLIC API — GET BATTLE RESULT
  // ============================================================

  function getBattleResult(sessionId) {
    var battle = sessions[sessionId];
    if (!battle) return null;

    var playerSnap = [];
    var enemySnap = [];
    var i;

    for (i = 0; i < 6; i++) {
      var p = battle.player[i];
      if (p) {
        playerSnap.push({
          slot: p.slot,
          heroId: p.heroId,
          hp: p.hp,
          maxHp: p.maxHp,
          rage: p.rage,
          alive: p.alive,
          statuses: copyStatuses(p.statuses)
        });
      } else {
        playerSnap.push(null);
      }

      var e = battle.enemy[i];
      if (e) {
        enemySnap.push({
          slot: e.slot,
          heroId: e.heroId,
          hp: e.hp,
          maxHp: e.maxHp,
          rage: e.rage,
          alive: e.alive,
          statuses: copyStatuses(e.statuses)
        });
      } else {
        enemySnap.push(null);
      }
    }

    return {
      winner: battle.winner,
      endReason: battle.endReason,
      totalTurns: battle.turnNumber,
      damageBySlot: {
        player: battle.damageBySlot.player.slice(),
        enemy: battle.damageBySlot.enemy.slice()
      },
      player: playerSnap,
      enemy: enemySnap
    };
  }

  // ============================================================
  // PUBLIC API — END SESSION
  // ============================================================

  function endSession(sessionId) {
    if (!sessions[sessionId]) return false;
    delete sessions[sessionId];
    return true;
  }

  // ============================================================
  // INTERNAL — DEEP COPY HELPERS FOR __test API
  // ============================================================

  function deepCopyData(obj) {
    if (obj === null || obj === undefined) return obj;
    return JSON.parse(JSON.stringify(obj));
  }

  function deepCopyUnit(unit) {
    if (!unit) return null;
    return {
      side: unit.side,
      slot: unit.slot,
      heroId: unit.heroId,
      hero: deepCopyData(unit.hero),
      level: unit.level,
      maxHp: unit.maxHp,
      hp: unit.hp,
      atk: unit.atk,
      def: unit.def,
      spd: unit.spd,
      crit: unit.crit,
      rage: unit.rage,
      alive: unit.alive,
      stratagemId: unit.stratagemId,
      stratagem: deepCopyData(unit.stratagem),
      stratagemState: {
        triggeredThisTurn: unit.stratagemState.triggeredThisTurn,
        negateUsed: unit.stratagemState.negateUsed
      },
      statuses: copyStatuses(unit.statuses)
    };
  }

  // ============================================================
  // TEST API — PREDICT CURRENT ACTION
  // ============================================================

  function predictCurrentAction(sessionId) {
    var battle = sessions[sessionId];
    if (!battle) return null;
    if (battle.phase !== 'awaiting_action') return null;

    var actor = battle.order[battle.orderIndex];
    if (!actor || !actor.alive) return null;

    return internal.determineAction(actor, battle);
  }

  // ============================================================
  // TEST API — GET INTERNAL BATTLE (DEEP COPY)
  // ============================================================

  function getInternalBattle(sessionId) {
    var battle = sessions[sessionId];
    if (!battle) return null;

    var copy = {
      player: [],
      enemy: [],
      steps: [],
      pendingCounters: [],
      turnNumber: battle.turnNumber,
      comboUsedThisRound: {
        player: {},
        enemy: {}
      },
      damageBySlot: {
        player: battle.damageBySlot.player.slice(),
        enemy: battle.damageBySlot.enemy.slice()
      },
      mode: battle.mode,
      phase: battle.phase,
      winner: battle.winner,
      endReason: battle.endReason,
      round: battle.round,
      order: [],
      orderIndex: battle.orderIndex,
      interactiveEvents: []
    };

    var pk;
    for (pk in battle.comboUsedThisRound.player) {
      if (battle.comboUsedThisRound.player.hasOwnProperty(pk)) {
        copy.comboUsedThisRound.player[pk] = battle.comboUsedThisRound.player[pk];
      }
    }
    for (pk in battle.comboUsedThisRound.enemy) {
      if (battle.comboUsedThisRound.enemy.hasOwnProperty(pk)) {
        copy.comboUsedThisRound.enemy[pk] = battle.comboUsedThisRound.enemy[pk];
      }
    }

    var i;
    for (i = 0; i < 6; i++) {
      copy.player.push(deepCopyUnit(battle.player[i]));
      copy.enemy.push(deepCopyUnit(battle.enemy[i]));
    }

    for (i = 0; i < battle.steps.length; i++) {
      copy.steps.push(snapshotStep(battle.steps[i]));
    }

    for (i = 0; i < battle.interactiveEvents.length; i++) {
      copy.interactiveEvents.push(snapshotEvent(battle.interactiveEvents[i]));
    }

    for (i = 0; i < battle.pendingCounters.length; i++) {
      var pc = battle.pendingCounters[i];
      copy.pendingCounters.push({
        defenderSide: pc.defenderSide,
        defenderSlot: pc.defenderSlot,
        defenderId: pc.defenderId,
        defenderRageAfter: pc.defenderRageAfter,
        attackerSide: pc.attackerSide,
        attackerSlot: pc.attackerSlot,
        counterDmg: pc.counterDmg,
        negated: pc.negated,
        attackerHpAfter: pc.attackerHpAfter,
        attackerMaxHp: pc.attackerMaxHp,
        attackerRageAfter: pc.attackerRageAfter
      });
    }

    // Rebuild order with references to copied units
    for (i = 0; i < battle.order.length; i++) {
      var origOrder = battle.order[i];
      var copiedUnit = null;
      if (origOrder.side === 'player') {
        copiedUnit = copy.player[origOrder.slot];
      } else {
        copiedUnit = copy.enemy[origOrder.slot];
      }
      if (copiedUnit) {
        copy.order.push(copiedUnit);
      }
    }

    return copy;
  }

  // ============================================================
  // PUBLIC API EXPORT
  // ============================================================

  return {
    createBattleSession: createBattleSession,
    getBattleState: getBattleState,
    getCurrentActor: getCurrentActor,
    getValidActions: getValidActions,
    getValidTargets: getValidTargets,
    executeAction: executeAction,
    resolveCurrentActor: resolveCurrentActor,
    getBattleResult: getBattleResult,
    endSession: endSession,
    __test: {
      predictCurrentAction: predictCurrentAction,
      getInternalBattle: getInternalBattle
    }
  };
})();