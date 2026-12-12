// engine.js - Battle Engine v2.2.1 for 3Q Đấu Trí 9:16 (MVP)
// v2.2.1: exposes executeBasicAttack via __test for integration QA. No logic changes from v2.2.
// Vanilla JS, attaches to window.BattleEngine.
// Dependencies: GAME_CONFIG, HEROES, COMBOS, STRATAGEMS (from data.js).

window.BattleEngine = (function () {
  'use strict';

  var STORAGE_KEY_PLAYER = '3q_player_team_v2';
  var STORAGE_KEY_ENEMY = '3q_enemy_team_v2';

  // ============================================================
  // TEAM MANAGEMENT
  // ============================================================

  function getDefaultTeams() {
    var playerTeam = [
      { heroId: 'luu_bi',        level: 1, stratagemId: 'tu_kham' },
      { heroId: 'quan_vu',       level: 1, stratagemId: 'hut_mau' },
      { heroId: 'gia_cat_luong', level: 1, stratagemId: null },
      { heroId: 'chu_du',        level: 1, stratagemId: 'du_du' },
      { heroId: 'tieu_kieu',     level: 1, stratagemId: null },
      { heroId: 'hoa_da',        level: 1, stratagemId: 'truy_kich' }
    ];
    var enemyTeam = [
      { heroId: 'tao_thao',    level: 1, stratagemId: null },
      { heroId: 'ha_hau_don',  level: 1, stratagemId: 'vo_dich_thuan' },
      { heroId: 'quach_gia',   level: 1, stratagemId: 'tram_mac' },
      { heroId: 'lu_bo',       level: 1, stratagemId: null },
      { heroId: 'dieu_thuyen', level: 1, stratagemId: null },
      { heroId: 'ton_quyen',   level: 1, stratagemId: null }
    ];
    return { playerTeam: playerTeam, enemyTeam: enemyTeam };
  }

  function saveTeams(playerTeam, enemyTeam) {
    try {
      localStorage.setItem(STORAGE_KEY_PLAYER, JSON.stringify(playerTeam));
      localStorage.setItem(STORAGE_KEY_ENEMY, JSON.stringify(enemyTeam));
      return true;
    } catch (error) {
      return false;
    }
  }

  function loadTeams() {
    try {
      var playerRaw = localStorage.getItem(STORAGE_KEY_PLAYER);
      var enemyRaw = localStorage.getItem(STORAGE_KEY_ENEMY);
      if (playerRaw && enemyRaw) {
        var playerTeam = JSON.parse(playerRaw);
        var enemyTeam = JSON.parse(enemyRaw);
        if (Array.isArray(playerTeam) && Array.isArray(enemyTeam)
            && playerTeam.length === 6 && enemyTeam.length === 6) {
          return { playerTeam: playerTeam, enemyTeam: enemyTeam };
        }
      }
    } catch (error) {
      // fall through
    }
    return getDefaultTeams();
  }

  function inheritHero(team, slotIndex, newHeroId) {
    if (!Array.isArray(team)) return team;
    if (slotIndex < 0 || slotIndex >= 6) return team;
    if (!team[slotIndex]) return team;
    var currentSlot = team[slotIndex];
    team[slotIndex] = {
      heroId: newHeroId,
      level: currentSlot.level,
      stratagemId: currentSlot.stratagemId
    };
    return team;
  }

  // ============================================================
  // UNIT CREATION
  // ============================================================

  function calculateStats(hero, level) {
    var safeLevel = Math.max(1, level || 1);
    var factor = 1 + (safeLevel - 1) * 0.05;
    return {
      maxHp: Math.round(hero.hp * factor),
      atk: Math.round(hero.atk * factor),
      def: Math.round(hero.def * factor),
      spd: hero.spd,
      crit: hero.crit
    };
  }

  function findHeroById(heroId) {
    for (var i = 0; i < HEROES.length; i++) {
      if (HEROES[i].id === heroId) return HEROES[i];
    }
    return null;
  }

  function findStratagemById(stratagemId) {
    if (!stratagemId) return null;
    for (var i = 0; i < STRATAGEMS.length; i++) {
      if (STRATAGEMS[i].id === stratagemId) return STRATAGEMS[i];
    }
    return null;
  }

  function findComboById(comboId) {
    if (!comboId) return null;
    for (var i = 0; i < COMBOS.length; i++) {
      if (COMBOS[i].id === comboId) return COMBOS[i];
    }
    return null;
  }

  function createEmptyStatuses() {
    return {
      armorBreakTurns: 0, armorBreakAmount: 0,
      silenceTurns: 0,
      stunTurns: 0,
      burnTurns: 0, burnAtkRatio: 0, burnSourceAtk: 0,
      shieldAmount: 0, shieldTurns: 0,
      counterStanceTurns: 0, counterStanceAtkRatio: 0,
      buffTurns: 0, buffAtkRatio: 0, buffDefRatio: 0,
      critBonusTurns: 0, critBonus: 0
    };
  }

  function createEmptyStratagemState() {
    return {
      triggeredThisTurn: false,
      negateUsed: false
    };
  }

  function createUnit(slotData, side, slotIndex) {
    if (!slotData) return null;
    var hero = findHeroById(slotData.heroId);
    if (!hero) return null;

    var level = Math.max(1, slotData.level || 1);
    var stats = calculateStats(hero, level);
    var stratagem = findStratagemById(slotData.stratagemId);

    return {
      side: side,
      slot: slotIndex,
      heroId: hero.id,
      hero: hero,
      level: level,
      maxHp: stats.maxHp,
      hp: stats.maxHp,
      atk: stats.atk,
      def: stats.def,
      spd: stats.spd,
      crit: stats.crit,
      rage: 0,
      alive: true,
      stratagemId: stratagem ? stratagem.id : null,
      stratagem: stratagem,
      stratagemState: createEmptyStratagemState(),
      statuses: createEmptyStatuses()
    };
  }

  // ============================================================
  // STAT HELPERS
  // ============================================================

  function getEffectiveAtk(unit) {
    var mult = 1;
    if (unit.statuses.buffTurns > 0) {
      mult += unit.statuses.buffAtkRatio;
    }
    return unit.atk * mult;
  }

  function getEffectiveDef(unit) {
    var mult = 1;
    if (unit.statuses.armorBreakTurns > 0) {
      mult *= (1 - unit.statuses.armorBreakAmount);
    }
    if (unit.statuses.buffTurns > 0) {
      mult *= (1 + unit.statuses.buffDefRatio);
    }
    return unit.def * mult;
  }

  function getLivingAllies(side, battle) {
    var list = battle[side];
    var result = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].alive) result.push(list[i]);
    }
    return result;
  }

  function getLivingEnemies(side, battle) {
    var oppositeSide = (side === 'player') ? 'enemy' : 'player';
    var list = battle[oppositeSide];
    var result = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].alive) result.push(list[i]);
    }
    return result;
  }

  // ============================================================
  // TARGET RESOLUTION
  // ============================================================

  function resolveTargets(targetType, actor, battle) {
    var enemies = getLivingEnemies(actor.side, battle);
    var allies = getLivingAllies(actor.side, battle);
    var filtered, columnSlots, columnEnemies, c, altSlots, altEnemies;

    switch (targetType) {
      case 'enemy_front_single':
        filtered = filterBySlots(enemies, GAME_CONFIG.FRONT_ROW);
        if (filtered.length > 0) return [filtered[0]];
        filtered = filterBySlots(enemies, GAME_CONFIG.BACK_ROW);
        return filtered.length > 0 ? [filtered[0]] : [];

      case 'enemy_front_all':
        filtered = filterBySlots(enemies, GAME_CONFIG.FRONT_ROW);
        if (filtered.length > 0) return filtered;
        return filterBySlots(enemies, GAME_CONFIG.BACK_ROW);

      case 'enemy_back_all':
        filtered = filterBySlots(enemies, GAME_CONFIG.BACK_ROW);
        if (filtered.length > 0) return filtered;
        return filterBySlots(enemies, GAME_CONFIG.FRONT_ROW);

      case 'enemy_all':
        return enemies.slice();

      case 'enemy_column':
        columnSlots = GAME_CONFIG.COLUMNS[actor.slot % 3];
        columnEnemies = filterBySlots(enemies, columnSlots);
        if (columnEnemies.length > 0) return columnEnemies;
        for (c = 0; c < GAME_CONFIG.COLUMNS.length; c++) {
          altSlots = GAME_CONFIG.COLUMNS[c];
          altEnemies = filterBySlots(enemies, altSlots);
          if (altEnemies.length > 0) return altEnemies;
        }
        return [];

      case 'enemy_top2_hp':
        return enemies.slice().sort(function (a, b) { return b.hp - a.hp; }).slice(0, 2);

      case 'enemy_highest_atk':
        if (enemies.length === 0) return [];
        return [enemies.slice().sort(function (a, b) {
          var diff = getEffectiveAtk(b) - getEffectiveAtk(a);
          if (diff !== 0) return diff;
          return a.slot - b.slot;
        })[0]];

      case 'ally_all':
        return allies.slice();

      case 'ally_front_all':
        filtered = filterBySlots(allies, GAME_CONFIG.FRONT_ROW);
        if (filtered.length > 0) return filtered;
        return filterBySlots(allies, GAME_CONFIG.BACK_ROW);

      case 'ally_lowest_hp':
        if (allies.length === 0) return [];
        return [allies.slice().sort(function (a, b) { return a.hp - b.hp; })[0]];

      case 'self':
        return [actor];

      default:
        return [];
    }
  }

  function filterBySlots(units, slots) {
    var result = [];
    for (var i = 0; i < units.length; i++) {
      if (slots.indexOf(units[i].slot) !== -1) result.push(units[i]);
    }
    return result;
  }

  function resolveEffectTargets(effect, actor, primaryTargets, battle) {
    if (!effect.applyTo) return primaryTargets;
    if (effect.applyTo === 'self') return [actor];
    return resolveTargets(effect.applyTo, actor, battle);
  }

  // ============================================================
  // RAGE, HEAL, DAMAGE HELPERS
  // ============================================================

  function gainRage(unit, amount) {
    if (!unit || !unit.alive) return;
    unit.rage = Math.min(GAME_CONFIG.MAX_RAGE, unit.rage + amount);
  }

  function healUnit(unit, amount) {
    if (!unit || !unit.alive) return 0;
    var before = unit.hp;
    unit.hp = Math.min(unit.maxHp, unit.hp + amount);
    return unit.hp - before;
  }

  function createTargetInfo(unit) {
    return {
      side: unit.side,
      slot: unit.slot,
      dmg: 0,
      heal: 0,
      shield: 0,
      isCrit: false,
      negated: false,
      statusApplied: [],
      hpAfter: unit.hp,
      maxHp: unit.maxHp,
      rageAfter: unit.rage
    };
  }

  // ============================================================
  // DAMAGE COMPUTATION & APPLICATION
  // ============================================================

  function computeAndApplyDamage(attacker, defender, baseMultiplier, options, info, battle) {
    if (!defender.alive) {
      return { defenderAlive: false, hasCounter: false, negated: false };
    }

    var truyKichBonus = 0;
    if (attacker.stratagem && attacker.stratagem.id === 'truy_kich') {
      if (defender.hp / defender.maxHp < 0.35) {
        truyKichBonus = 0.30;
      }
    }

    var duDuBonus = 0;
    if ((options.isSkill || options.isCombo)
        && attacker.stratagem && attacker.stratagem.id === 'du_du') {
      duDuBonus = 0.15;
    }

    var effectiveMultiplier = baseMultiplier * (1 + truyKichBonus + duDuBonus);
    var effectiveAtk = getEffectiveAtk(attacker);
    var effectiveDef = getEffectiveDef(defender);
    var rawDamage = Math.max(1, effectiveAtk * effectiveMultiplier * (100 / (100 + effectiveDef)));

    var critChance = attacker.crit;
    if (options.bonusCrit) critChance += options.bonusCrit;
    if (attacker.statuses.critBonusTurns > 0) critChance += attacker.statuses.critBonus;
    var isCrit = Math.random() < critChance;
    var finalDamage = Math.max(1, Math.round(isCrit ? rawDamage * GAME_CONFIG.CRIT_MULTIPLIER : rawDamage));

    var negated = false;
    if (defender.stratagem && defender.stratagem.id === 'vo_dich_thuan'
        && !defender.stratagemState.negateUsed) {
      defender.stratagemState.negateUsed = true;
      negated = true;
    }

    var actualHpDamage = 0;

    if (!negated) {
      var remaining = finalDamage;
      if (defender.statuses.shieldAmount > 0) {
        var absorbed = Math.min(defender.statuses.shieldAmount, remaining);
        defender.statuses.shieldAmount -= absorbed;
        remaining -= absorbed;
        if (defender.statuses.shieldAmount === 0) {
          defender.statuses.shieldTurns = 0;
        }
      }

      actualHpDamage = Math.min(remaining, defender.hp);
      defender.hp -= actualHpDamage;
      if (defender.hp <= 0) {
        defender.hp = 0;
        defender.alive = false;
      }

      battle.damageBySlot[attacker.side][attacker.slot] += actualHpDamage;

      if (attacker.stratagem && attacker.stratagem.id === 'hut_mau' && actualHpDamage > 0) {
        var lifesteal = Math.round(actualHpDamage * 0.20);
        healUnit(attacker, lifesteal);
      }
    }

    // FIX v2.2: tram_mac — roll ngoài if(!negated), một lần/lượt
    // QA NOTE: giữ nguyên apply silence khi damage bị negate cho đến khi owner confirm gameplay
    if ((options.isSkill || options.isCombo)
        && attacker.stratagem && attacker.stratagem.id === 'tram_mac'
        && !attacker.stratagemState.triggeredThisTurn) {
      attacker.stratagemState.triggeredThisTurn = true;
      if (Math.random() < 0.35) {
        defender.statuses.silenceTurns = Math.max(defender.statuses.silenceTurns, 1);
        info.statusApplied.push('silence');
      }
    }

    gainRage(defender, GAME_CONFIG.RAGE_ON_HIT);

    info.dmg += actualHpDamage;
    if (isCrit) info.isCrit = true;
    if (negated) info.negated = true;

    return {
      defenderAlive: defender.alive,
      hasCounter: defender.statuses.counterStanceTurns > 0,
      negated: negated
    };
  }

  function processCounter(defender, attacker, battle) {
    if (!attacker.alive || !defender.alive) return;
    if (defender.statuses.counterStanceTurns <= 0) return;

    var counterRaw = getEffectiveAtk(defender)
      * defender.statuses.counterStanceAtkRatio
      * (100 / (100 + getEffectiveDef(attacker)));
    var counterDamage = Math.max(1, Math.round(counterRaw));

    // FIX v2.2 (B): vo_dich_thuan chặn counter
    var negated = false;
    if (attacker.stratagem && attacker.stratagem.id === 'vo_dich_thuan'
        && !attacker.stratagemState.negateUsed) {
      attacker.stratagemState.negateUsed = true;
      negated = true;
    }

    var actualCounterDamage = 0;

    if (!negated) {
      var remaining = counterDamage;
      if (attacker.statuses.shieldAmount > 0) {
        var absorbed = Math.min(attacker.statuses.shieldAmount, remaining);
        attacker.statuses.shieldAmount -= absorbed;
        remaining -= absorbed;
        if (attacker.statuses.shieldAmount === 0) {
          attacker.statuses.shieldTurns = 0;
        }
      }

      actualCounterDamage = Math.min(remaining, attacker.hp);
      attacker.hp -= actualCounterDamage;
      if (attacker.hp <= 0) {
        attacker.hp = 0;
        attacker.alive = false;
      }

      battle.damageBySlot[defender.side][defender.slot] += actualCounterDamage;
    }

    // FIX v2.2 (A): KHÔNG gainRage — Counter không hồi Nộ ai cả

    battle.pendingCounters.push({
      defenderSide: defender.side,
      defenderSlot: defender.slot,
      defenderId: defender.heroId,
      defenderRageAfter: defender.rage,
      attackerSide: attacker.side,
      attackerSlot: attacker.slot,
      counterDmg: actualCounterDamage,
      negated: negated,
      attackerHpAfter: attacker.hp,
      attackerMaxHp: attacker.maxHp,
      attackerRageAfter: attacker.rage
    });
  }

  function flushPendingCounters(battle) {
    while (battle.pendingCounters.length > 0) {
      var c = battle.pendingCounters.shift();
      battle.steps.push({
        turn: battle.turnNumber,
        actorSide: c.defenderSide,
        actorSlot: c.defenderSlot,
        actorId: c.defenderId,
        actionType: 'counter',
        skillName: 'Phản Đòn',
        comboId: null,
        quote: '',
        targets: [{
          side: c.attackerSide,
          slot: c.attackerSlot,
          dmg: c.counterDmg,
          heal: 0,
          shield: 0,
          isCrit: false,
          negated: c.negated,
          statusApplied: [],
          hpAfter: c.attackerHpAfter,
          maxHp: c.attackerMaxHp,
          rageAfter: c.attackerRageAfter
        }],
        actorRageAfter: c.defenderRageAfter
      });
    }
  }

  // ============================================================
  // EFFECT APPLICATION
  // ============================================================

  function applyEffect(effect, source, target, info, battle) {
    var healAmount, healed, shieldAmount;

    switch (effect.type) {
      case 'heal':
        if (!target.alive) return;
        healAmount = Math.round(getEffectiveAtk(source) * effect.atkRatio);
        healed = healUnit(target, healAmount);
        info.heal += healed;
        break;

      case 'heal_pct_max_hp':
        if (!target.alive) return;
        healAmount = Math.round(target.maxHp * effect.ratio);
        healed = healUnit(target, healAmount);
        info.heal += healed;
        break;

      case 'rage':
        gainRage(target, effect.amount);
        break;

      case 'rage_drain':
        target.rage = Math.max(0, target.rage - effect.amount);
        info.statusApplied.push('rage_drain');
        break;

      case 'armor_break':
        target.statuses.armorBreakTurns = effect.duration;
        target.statuses.armorBreakAmount = effect.amount;
        info.statusApplied.push('armor_break');
        break;

      case 'shield':
        // NOTE: target_max_hp giữ nguyên — chờ owner xác nhận
        shieldAmount = Math.round(
          (effect.source === 'self_max_hp' ? source.maxHp : target.maxHp) * effect.hpRatio
        );
        target.statuses.shieldAmount += shieldAmount;
        target.statuses.shieldTurns = Math.max(target.statuses.shieldTurns, effect.duration || 999);
        info.shield += shieldAmount;
        break;

      case 'counter_stance':
        source.statuses.counterStanceTurns = effect.duration;
        source.statuses.counterStanceAtkRatio = effect.counterAtkRatio;
        info.statusApplied.push('counter_stance');
        break;

      case 'silence':
        if (Math.random() < effect.chance) {
          target.statuses.silenceTurns = Math.max(target.statuses.silenceTurns, effect.duration);
          info.statusApplied.push('silence');
        }
        break;

      case 'buff_atk_def':
        target.statuses.buffTurns = effect.duration;
        target.statuses.buffAtkRatio = effect.atkRatio;
        target.statuses.buffDefRatio = effect.defRatio;
        info.statusApplied.push('buff_atk_def');
        break;

      case 'burn':
        target.statuses.burnTurns = effect.duration;
        target.statuses.burnAtkRatio = effect.atkRatio;
        target.statuses.burnSourceAtk = getEffectiveAtk(source);
        info.statusApplied.push('burn');
        break;

      case 'crit_chance':
        if (effect.timing !== 'before_damage') {
          target.statuses.critBonusTurns = effect.duration || 1;
          target.statuses.critBonus = effect.amount;
          info.statusApplied.push('crit_chance');
        }
        break;

      case 'stun':
        if (Math.random() < effect.chance) {
          target.statuses.stunTurns = Math.max(target.statuses.stunTurns, effect.duration);
          info.statusApplied.push('stun');
        }
        break;

      case 'cleanse':
        if (!target.alive) return;
        target.statuses.silenceTurns = 0;
        target.statuses.armorBreakTurns = 0;
        target.statuses.burnTurns = 0;
        target.statuses.stunTurns = 0;
        info.statusApplied.push('cleanse');
        break;

      default:
        break;
    }
  }

  // ============================================================
  // STRATAGEM HOOKS
  // ============================================================

  function applyBattleStartStratagems(battle) {
    var sides = ['player', 'enemy'];
    for (var s = 0; s < sides.length; s++) {
      var side = sides[s];
      var units = getLivingAllies(side, battle);
      var hasTuKham = false;
      for (var i = 0; i < units.length; i++) {
        if (units[i].stratagem && units[i].stratagem.id === 'tu_kham') {
          hasTuKham = true;
          break;
        }
      }
      if (!hasTuKham) continue;
      for (var j = 0; j < units.length; j++) {
        if (units[j].stratagem && units[j].stratagem.id === 'du_du') {
          gainRage(units[j], 1);
        }
      }
    }
  }

  function applyOnSkillCastStratagems(caster, battle) {
    if (!caster.stratagem || caster.stratagem.id !== 'tu_kham') return;
    if (caster.stratagemState.triggeredThisTurn) return;

    var allies = getLivingAllies(caster.side, battle);
    for (var i = 0; i < allies.length; i++) {
      var ally = allies[i];
      if (ally !== caster && ally.stratagem && ally.stratagem.id === 'du_du') {
        gainRage(ally, 1);
        caster.stratagemState.triggeredThisTurn = true;
        return;
      }
    }
  }

  // ============================================================
  // ACTION DETERMINATION
  // ============================================================

  function determineAction(unit, battle) {
    if (unit.statuses.silenceTurns > 0) {
      return { type: 'basic' };
    }

    if (unit.rage >= GAME_CONFIG.MAX_RAGE) {
      if (unit.hero.comboId) {
        var combo = findComboById(unit.hero.comboId);
        if (combo) {
          var comboUsed = (battle.comboUsedThisRound && battle.comboUsedThisRound[unit.side]) || {};
          if (!comboUsed[combo.id]) {
            var partnerId = null;
            for (var i = 0; i < combo.pair.length; i++) {
              if (combo.pair[i] !== unit.heroId) {
                partnerId = combo.pair[i];
                break;
              }
            }
            if (partnerId) {
              var allies = getLivingAllies(unit.side, battle);
              for (var j = 0; j < allies.length; j++) {
                if (allies[j].heroId === partnerId) {
                  return { type: 'combo', combo: combo };
                }
              }
            }
          }
        }
      }
      return { type: 'skill', skill: unit.hero.skill };
    }

    return { type: 'basic' };
  }

  // ============================================================
  // ACTION EXECUTION
  // ============================================================

  function executeBasicAttack(unit, battle) {
    var targets = resolveTargets('enemy_front_single', unit, battle);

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
    for (var i = 0; i < targets.length; i++) {
      var target = targets[i];
      if (!target.alive) continue;
      var info = createTargetInfo(target);
      var result = computeAndApplyDamage(unit, target, 1.0, {
        bonusCrit: 0,
        isBasic: true
      }, info, battle);
      damageResults.push({ target: target, result: result, info: info });
    }

    for (var k = 0; k < damageResults.length; k++) {
      var dr = damageResults[k];
      if (dr.result.defenderAlive && dr.result.hasCounter && !dr.result.negated) {
        processCounter(dr.target, unit, battle);
      }
    }

    for (var m = 0; m < damageResults.length; m++) {
      var dm = damageResults[m];
      dm.info.hpAfter = dm.target.hp;
      dm.info.rageAfter = dm.target.rage;
      step.targets.push(dm.info);
    }

    if (targets.length > 0) {
      gainRage(unit, GAME_CONFIG.RAGE_ON_ATTACK);
    }

    step.actorRageAfter = unit.rage;
    battle.steps.push(step);
    flushPendingCounters(battle);
  }

  function executeSkillAction(unit, skill, battle) {
    unit.rage = Math.max(0, unit.rage - GAME_CONFIG.MAX_RAGE);

    var step = {
      turn: battle.turnNumber,
      actorSide: unit.side,
      actorSlot: unit.slot,
      actorId: unit.heroId,
      actionType: 'skill',
      skillName: skill.name,
      comboId: null,
      quote: unit.hero.quote || '',
      targets: [],
      actorRageAfter: 0
    };

    var infoMap = {};
    function ensureInfo(targetUnit) {
      var key = targetUnit.side + '-' + targetUnit.slot;
      if (!infoMap[key]) {
        infoMap[key] = { unit: targetUnit, info: createTargetInfo(targetUnit) };
      }
      return infoMap[key].info;
    }

    var primaryTargets = resolveTargets(skill.target, unit, battle);
    for (var p = 0; p < primaryTargets.length; p++) ensureInfo(primaryTargets[p]);

    var damageResults = [];
    if (skill.damageMult > 0 && primaryTargets.length > 0) {
      var bonusCrit = 0;
      if (skill.effects) {
        for (var e = 0; e < skill.effects.length; e++) {
          var eff = skill.effects[e];
          if (eff.type === 'crit_chance' && eff.timing === 'before_damage') {
            bonusCrit += eff.amount;
          }
        }
      }

      for (var i = 0; i < primaryTargets.length; i++) {
        var target = primaryTargets[i];
        if (!target.alive) continue;
        var info = ensureInfo(target);
        var result = computeAndApplyDamage(unit, target, skill.damageMult, {
          bonusCrit: bonusCrit,
          isSkill: true,
          effects: skill.effects
        }, info, battle);
        damageResults.push({ target: target, result: result });
      }
    }

    for (var k = 0; k < damageResults.length; k++) {
      var dr = damageResults[k];
      if (dr.result.defenderAlive && dr.result.hasCounter && !dr.result.negated) {
        processCounter(dr.target, unit, battle);
      }
    }

    if (skill.effects) {
      for (var e2 = 0; e2 < skill.effects.length; e2++) {
        var effect = skill.effects[e2];
        var effectTargets = resolveEffectTargets(effect, unit, primaryTargets, battle);
        for (var t = 0; t < effectTargets.length; t++) {
          var et = effectTargets[t];
          var etInfo = ensureInfo(et);
          applyEffect(effect, unit, et, etInfo, battle);
        }
      }
    }

    applyOnSkillCastStratagems(unit, battle);

    for (var key in infoMap) {
      if (!infoMap.hasOwnProperty(key)) continue;
      var entry = infoMap[key];
      entry.info.hpAfter = entry.unit.hp;
      entry.info.rageAfter = entry.unit.rage;
      step.targets.push(entry.info);
    }

    step.actorRageAfter = unit.rage;
    battle.steps.push(step);
    flushPendingCounters(battle);
  }

  function executeComboAction(unit, combo, battle) {
    unit.rage = Math.max(0, unit.rage - GAME_CONFIG.MAX_RAGE);

    var step = {
      turn: battle.turnNumber,
      actorSide: unit.side,
      actorSlot: unit.slot,
      actorId: unit.heroId,
      actionType: 'combo',
      skillName: combo.name,
      comboId: combo.id,
      quote: unit.hero.quote || '',
      targets: [],
      actorRageAfter: 0
    };

    var infoMap = {};
    function ensureInfo(targetUnit) {
      var key = targetUnit.side + '-' + targetUnit.slot;
      if (!infoMap[key]) {
        infoMap[key] = { unit: targetUnit, info: createTargetInfo(targetUnit) };
      }
      return infoMap[key].info;
    }

    var primaryTargets = resolveTargets(combo.target, unit, battle);
    for (var p = 0; p < primaryTargets.length; p++) ensureInfo(primaryTargets[p]);

    var damageResults = [];
    if (combo.damageMult > 0 && primaryTargets.length > 0) {
      var bonusCrit = 0;
      if (combo.effects) {
        for (var e = 0; e < combo.effects.length; e++) {
          var eff = combo.effects[e];
          if (eff.type === 'crit_chance' && eff.timing === 'before_damage') {
            bonusCrit += eff.amount;
          }
        }
      }

      for (var i = 0; i < primaryTargets.length; i++) {
        var target = primaryTargets[i];
        if (!target.alive) continue;
        var info = ensureInfo(target);
        var result = computeAndApplyDamage(unit, target, combo.damageMult, {
          bonusCrit: bonusCrit,
          isCombo: true,
          effects: combo.effects
        }, info, battle);
        damageResults.push({ target: target, result: result });
      }
    }

    for (var k = 0; k < damageResults.length; k++) {
      var dr = damageResults[k];
      if (dr.result.defenderAlive && dr.result.hasCounter && !dr.result.negated) {
        processCounter(dr.target, unit, battle);
      }
    }

    if (combo.effects) {
      for (var e2 = 0; e2 < combo.effects.length; e2++) {
        var effect = combo.effects[e2];
        var effectTargets = resolveEffectTargets(effect, unit, primaryTargets, battle);
        for (var t = 0; t < effectTargets.length; t++) {
          var et = effectTargets[t];
          var etInfo = ensureInfo(et);
          applyEffect(effect, unit, et, etInfo, battle);
        }
      }
    }

    applyOnSkillCastStratagems(unit, battle);

    for (var key in infoMap) {
      if (!infoMap.hasOwnProperty(key)) continue;
      var entry = infoMap[key];
      entry.info.hpAfter = entry.unit.hp;
      entry.info.rageAfter = entry.unit.rage;
      step.targets.push(entry.info);
    }

    step.actorRageAfter = unit.rage;
    battle.steps.push(step);
    flushPendingCounters(battle);
  }

  function executeAction(unit, action, battle) {
    switch (action.type) {
      case 'basic':
        executeBasicAttack(unit, battle);
        break;
      case 'skill':
        executeSkillAction(unit, action.skill, battle);
        break;
      case 'combo':
        if (!battle.comboUsedThisRound) {
          battle.comboUsedThisRound = { player: {}, enemy: {} };
        }
        if (!battle.comboUsedThisRound[unit.side]) {
          battle.comboUsedThisRound[unit.side] = {};
        }
        battle.comboUsedThisRound[unit.side][action.combo.id] = true;
        executeComboAction(unit, action.combo, battle);
        break;
      default:
        break;
    }
  }

  // ============================================================
  // STATUS TICKING
  // ============================================================

  function decrementOtherStatuses(unit) {
    if (unit.statuses.silenceTurns > 0) unit.statuses.silenceTurns--;
    if (unit.statuses.armorBreakTurns > 0) unit.statuses.armorBreakTurns--;
    if (unit.statuses.buffTurns > 0) unit.statuses.buffTurns--;
    if (unit.statuses.critBonusTurns > 0) unit.statuses.critBonusTurns--;
    if (unit.statuses.counterStanceTurns > 0) unit.statuses.counterStanceTurns--;
    if (unit.statuses.shieldTurns > 0) {
      unit.statuses.shieldTurns--;
      if (unit.statuses.shieldTurns === 0) unit.statuses.shieldAmount = 0;
    }
  }

  // ============================================================
  // BURN
  // ============================================================

  function processBurn(unit, battle) {
    if (unit.statuses.burnTurns <= 0) return;
    if (!unit.alive) return;

    var burnDamage = Math.max(1, Math.round(unit.statuses.burnSourceAtk * unit.statuses.burnAtkRatio));
    var actualBurn = 0;
    var negated = false;

    if (unit.stratagem && unit.stratagem.id === 'vo_dich_thuan' && !unit.stratagemState.negateUsed) {
      unit.stratagemState.negateUsed = true;
      negated = true;
    }

    if (!negated) {
      var remaining = burnDamage;
      if (unit.statuses.shieldAmount > 0) {
        var absorbed = Math.min(unit.statuses.shieldAmount, remaining);
        unit.statuses.shieldAmount -= absorbed;
        remaining -= absorbed;
        if (unit.statuses.shieldAmount === 0) {
          unit.statuses.shieldTurns = 0;
        }
      }

      actualBurn = Math.min(remaining, unit.hp);
      unit.hp -= actualBurn;
      if (unit.hp <= 0) {
        unit.hp = 0;
        unit.alive = false;
      }
    }

    battle.steps.push({
      turn: battle.turnNumber,
      actorSide: unit.side,
      actorSlot: unit.slot,
      actorId: unit.heroId,
      actionType: 'burn',
      skillName: 'Bỏng',
      comboId: null,
      quote: '',
      targets: [{
        side: unit.side,
        slot: unit.slot,
        dmg: actualBurn,
        heal: 0,
        shield: 0,
        isCrit: false,
        negated: negated,
        statusApplied: [],
        hpAfter: unit.hp,
        maxHp: unit.maxHp,
        rageAfter: unit.rage
      }],
      actorRageAfter: unit.rage
    });

    unit.statuses.burnTurns--;
  }

  // ============================================================
  // TURN PROCESSING
  // ============================================================

  function processTurn(unit, battle) {
    if (!unit.alive) return;

    processBurn(unit, battle);
    if (!unit.alive) return;

    if (unit.statuses.stunTurns > 0) {
      unit.statuses.stunTurns--;
      decrementOtherStatuses(unit);
      return;
    }

    var action = determineAction(unit, battle);
    executeAction(unit, action, battle);

    decrementOtherStatuses(unit);
  }

  function getTurnOrder(battle) {
    var allUnits = [];
    var sides = ['player', 'enemy'];
    for (var s = 0; s < sides.length; s++) {
      var list = battle[sides[s]];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].alive) allUnits.push(list[i]);
      }
    }
    allUnits.sort(function (a, b) {
      if (b.spd !== a.spd) return b.spd - a.spd;
      if (a.side !== b.side) return a.side === 'player' ? -1 : 1;
      return a.slot - b.slot;
    });
    return allUnits;
  }

  // ============================================================
  // BATTLE RESOLUTION
  // ============================================================

  function checkWinCondition(battle) {
    var playerAlive = false;
    var enemyAlive = false;
    for (var i = 0; i < battle.player.length; i++) {
      if (battle.player[i] && battle.player[i].alive) { playerAlive = true; break; }
    }
    for (var j = 0; j < battle.enemy.length; j++) {
      if (battle.enemy[j] && battle.enemy[j].alive) { enemyAlive = true; break; }
    }
    if (playerAlive && !enemyAlive) return { winner: 'player' };
    if (!playerAlive && enemyAlive) return { winner: 'enemy' };
    if (!playerAlive && !enemyAlive) return { winner: 'draw' };
    return null;
  }

  function applyMaxTurnsRule(battle) {
    var playerMaxHpTotal = 0, enemyMaxHpTotal = 0;
    var playerHpTotal = 0, enemyHpTotal = 0;

    for (var i = 0; i < battle.player.length; i++) {
      var p = battle.player[i];
      if (!p) continue;
      playerMaxHpTotal += p.maxHp;
      if (p.alive) playerHpTotal += p.hp;
    }
    for (var j = 0; j < battle.enemy.length; j++) {
      var e = battle.enemy[j];
      if (!e) continue;
      enemyMaxHpTotal += e.maxHp;
      if (e.alive) enemyHpTotal += e.hp;
    }

    var playerHpPct = playerMaxHpTotal > 0 ? playerHpTotal / playerMaxHpTotal : 0;
    var enemyHpPct = enemyMaxHpTotal > 0 ? enemyHpTotal / enemyMaxHpTotal : 0;

    if (Math.abs(playerHpPct - enemyHpPct) > 0.0001) {
      return { winner: playerHpPct > enemyHpPct ? 'player' : 'enemy' };
    }
    if (playerHpTotal !== enemyHpTotal) {
      return { winner: playerHpTotal > enemyHpTotal ? 'player' : 'enemy' };
    }
    return { winner: 'draw' };
  }

  // ============================================================
  // SIMULATE BATTLE
  // ============================================================

  function simulateBattle(playerTeam, enemyTeam) {
    var battle = {
      player: [],
      enemy: [],
      steps: [],
      pendingCounters: [],
      turnNumber: 0,
      comboUsedThisRound: { player: {}, enemy: {} },
      damageBySlot: {
        player: [0, 0, 0, 0, 0, 0],
        enemy: [0, 0, 0, 0, 0, 0]
      }
    };

    var i;
    for (i = 0; i < 6; i++) {
      battle.player.push(createUnit(playerTeam ? playerTeam[i] : null, 'player', i));
      battle.enemy.push(createUnit(enemyTeam ? enemyTeam[i] : null, 'enemy', i));
    }

    applyBattleStartStratagems(battle);

    var winner = null;
    var endReason = null;
    var round;

    for (round = 1; round <= GAME_CONFIG.MAX_TURNS; round++) {
      battle.turnNumber = round;

      battle.comboUsedThisRound = { player: {}, enemy: {} };

      var sides = ['player', 'enemy'];
      for (var s = 0; s < sides.length; s++) {
        var list = battle[sides[s]];
        for (i = 0; i < list.length; i++) {
          if (list[i]) {
            list[i].stratagemState.triggeredThisTurn = false;
          }
        }
      }

      var order = getTurnOrder(battle);
      for (var u = 0; u < order.length; u++) {
        var unit = order[u];
        if (!unit.alive) continue;

        processTurn(unit, battle);

        var check = checkWinCondition(battle);
        if (check) {
          winner = check.winner;
          endReason = 'ko';
          break;
        }
      }

      if (winner) break;
    }

    if (!winner) {
      var result = applyMaxTurnsRule(battle);
      winner = result.winner;
      endReason = 'max_turns';
      battle.turnNumber = GAME_CONFIG.MAX_TURNS;
    }

    return {
      winner: winner,
      endReason: endReason,
      totalTurns: battle.turnNumber,
      summary: {
        playerDmgBySlot: battle.damageBySlot.player,
        enemyDmgBySlot: battle.damageBySlot.enemy
      },
      steps: battle.steps
    };
  }

  // ============================================================
  // PUBLIC API
  // ============================================================

  return {
    getDefaultTeams: getDefaultTeams,
    saveTeams: saveTeams,
    loadTeams: loadTeams,
    inheritHero: inheritHero,
    simulateBattle: simulateBattle,
    __test: {
      createUnit: createUnit,
      createEmptyStatuses: createEmptyStatuses,
      computeAndApplyDamage: computeAndApplyDamage,
      processBurn: processBurn,
      processCounter: processCounter,
      flushPendingCounters: flushPendingCounters,
      executeBasicAttack: executeBasicAttack,
      determineAction: determineAction,
      resolveTargets: resolveTargets,
      findComboById: findComboById
    },
    __internal: {
      // === Combat primitives (10) ===
      createUnit: createUnit,
      computeAndApplyDamage: computeAndApplyDamage,
      processBurn: processBurn,
      processCounter: processCounter,
      flushPendingCounters: flushPendingCounters,
      executeBasicAttack: executeBasicAttack,
      executeSkillAction: executeSkillAction,
      executeComboAction: executeComboAction,
      executeAction: executeAction,
      determineAction: determineAction,

      // === Targeting (2) ===
      resolveTargets: resolveTargets,
      resolveEffectTargets: resolveEffectTargets,

      // === Rage / heal / info (5) ===
      gainRage: gainRage,
      healUnit: healUnit,
      createTargetInfo: createTargetInfo,
      getEffectiveAtk: getEffectiveAtk,
      getEffectiveDef: getEffectiveDef,

      // === Roster access (6) ===
      getLivingAllies: getLivingAllies,
      getLivingEnemies: getLivingEnemies,
      findHeroById: findHeroById,
      findStratagemById: findStratagemById,
      findComboById: findComboById,
      calculateStats: calculateStats,

      // === Status ticking (1) ===
      decrementOtherStatuses: decrementOtherStatuses,

      // === Stratagem hooks (2) ===
      applyBattleStartStratagems: applyBattleStartStratagems,
      applyOnSkillCastStratagems: applyOnSkillCastStratagems,

      // === Turn order / battle resolution (3) ===
      getTurnOrder: getTurnOrder,
      checkWinCondition: checkWinCondition,
      applyMaxTurnsRule: applyMaxTurnsRule
    }
  };
})();