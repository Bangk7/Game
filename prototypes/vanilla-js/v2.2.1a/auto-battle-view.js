// auto-battle-view.js - Sprint 2 Auto-Battle UI 9:16 (Sprint 4 patched)
// Load order: data.js -> engine.js -> interactive-engine.js -> auto-battle-controller.js
//             -> squad-setup.js -> battle-sfx.js -> auto-battle-view.js

(function () {
  'use strict';

  var BASE_DELAY_MS = 500;

  var FACTION_COLORS = {
    thuc: { primary: '#16a34a', hair: '#4ade80', belt: '#fbbf24' },
    nguy: { primary: '#2563eb', hair: '#60a5fa', belt: '#fbbf24' },
    ngo:  { primary: '#dc2626', hair: '#f87171', belt: '#fbbf24' },
    quan: { primary: '#7c3aed', hair: '#a78bfa', belt: '#fbbf24' }
  };

  var dom = {};
  var units = {};
  var player = null;
  var battleRecord = null;
  var currentSpeed = 1;
  var isResetting = false;
  var currentPlayerTeam = null;
  var currentEnemyTeam = null;
  // [S4] attack sheet readiness map + skip flag
  var attackSheetReady = {};
  var isSkipping = false;

  // ============================================================
  // HELPERS
  // ============================================================

  function findHero(heroId) {
    if (!window.HEROES) return null;
    for (var i = 0; i < window.HEROES.length; i++) {
      if (window.HEROES[i].id === heroId) return window.HEROES[i];
    }
    return null;
  }

  // [S4] Preload attack sheets in background (never blocks render)
  function preloadAttackSheets() {
    if (!window.HEROES) return;
    for (var i = 0; i < window.HEROES.length; i++) {
      (function (heroId) {
        var img = new Image();
        img.onload = function () { attackSheetReady[heroId] = true; };
        img.onerror = function () { attackSheetReady[heroId] = false; };
        img.src = './assets/heroes/' + heroId + '_attack_sheet.png';
      })(window.HEROES[i].id);
    }
  }

  function buildFallbackSVG(hero) {
    var colors = FACTION_COLORS[hero.faction] || FACTION_COLORS.quan;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 100 150');
    svg.setAttribute('preserveAspectRatio', 'xMidYMax meet');

    function el(tag, attrs) {
      var e = document.createElementNS(ns, tag);
      for (var k in attrs) {
        if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
      }
      return e;
    }

    svg.appendChild(el('ellipse', { cx: '50', cy: '145', rx: '26', ry: '5', fill: 'rgba(0,0,0,0.45)' }));
    svg.appendChild(el('rect', { x: '38', y: '118', width: '10', height: '24', rx: '3', fill: '#1e293b' }));
    svg.appendChild(el('rect', { x: '52', y: '118', width: '10', height: '24', rx: '3', fill: '#1e293b' }));
    svg.appendChild(el('ellipse', { cx: '50', cy: '94', rx: '22', ry: '30', fill: colors.primary }));
    svg.appendChild(el('rect', { x: '30', y: '106', width: '40', height: '5', rx: '2', fill: colors.belt }));
    svg.appendChild(el('ellipse', { cx: '26', cy: '92', rx: '7', ry: '18', fill: colors.primary }));
    svg.appendChild(el('ellipse', { cx: '74', cy: '92', rx: '7', ry: '18', fill: colors.primary }));
    svg.appendChild(el('rect', { x: '46', y: '60', width: '8', height: '10', fill: '#fde3c8' }));
    svg.appendChild(el('circle', { cx: '50', cy: '40', r: '22', fill: '#fde3c8' }));
    svg.appendChild(el('path', {
      d: 'M 28 40 Q 28 16 50 16 Q 72 16 72 40 Q 64 30 50 30 Q 36 30 28 40 Z',
      fill: colors.hair
    }));
    svg.appendChild(el('circle', { cx: '42', cy: '40', r: '3', fill: '#0a0e27' }));
    svg.appendChild(el('circle', { cx: '58', cy: '40', r: '3', fill: '#0a0e27' }));
    svg.appendChild(el('path', {
      d: 'M 44 52 Q 50 55 56 52',
      stroke: '#0a0e27', 'stroke-width': '1.5', fill: 'none', 'stroke-linecap': 'round'
    }));

    var wrap = document.createElement('div');
    wrap.className = 'unit-sprite-fallback';
    wrap.appendChild(svg);

    var name = document.createElement('div');
    name.className = 'unit-name';
    name.textContent = hero.name || hero.id;
    wrap.appendChild(name);

    return wrap;
  }

  function createUnitElement(side, slot, heroId) {
    var hero = findHero(heroId);

    var el = document.createElement('div');
    el.className = 'unit';
    el.dataset.side = side;
    el.dataset.slot = String(slot);
    el.dataset.heroId = heroId;
    el.dataset.faction = hero ? hero.faction : 'quan';

    var spriteWrap = document.createElement('div');
    spriteWrap.className = 'unit-sprite-wrap';

    var img = document.createElement('img');
    img.className = 'unit-sprite';
    img.alt = hero ? hero.name : heroId;
    img.onerror = function () {
      img.style.display = 'none';
      if (hero && !spriteWrap.querySelector('.unit-sprite-fallback')) {
        spriteWrap.appendChild(buildFallbackSVG(hero));
      }
    };
    img.src = './assets/heroes/' + heroId + '_idle.png';
    spriteWrap.appendChild(img);

    // [S4] attack sheet overlay
    var attackSheet = document.createElement('div');
    attackSheet.className = 'unit-attack-sheet';
    spriteWrap.appendChild(attackSheet);

    el.appendChild(spriteWrap);

    var hud = document.createElement('div');
    hud.className = 'unit-hud';

    var hpBar = document.createElement('div');
    hpBar.className = 'hp-bar';
    var hpFill = document.createElement('div');
    hpFill.className = 'hp-fill high';
    hpFill.style.width = '100%';
    hpBar.appendChild(hpFill);
    hud.appendChild(hpBar);

    var rageBar = document.createElement('div');
    rageBar.className = 'rage-bar';
    for (var i = 0; i < 4; i++) {
      var dot = document.createElement('div');
      dot.className = 'rage-dot';
      rageBar.appendChild(dot);
    }
    hud.appendChild(rageBar);

    var statusIcons = document.createElement('div');
    statusIcons.className = 'status-icons';
    hud.appendChild(statusIcons);

    el.appendChild(hud);
    return el;
  }

  function buildAllUnits(playerTeam, enemyTeam) {
    var existing = dom.battlefield.querySelectorAll('.unit');
    for (var i = 0; i < existing.length; i++) {
      existing[i].parentNode.removeChild(existing[i]);
    }
    units = {};

    for (var s = 0; s < 6; s++) {
      if (playerTeam[s]) {
        var pUnit = createUnitElement('player', s, playerTeam[s].heroId);
        dom.battlefield.insertBefore(pUnit, dom.floatingLayer);
        units['player_' + s] = pUnit;
      }
      if (enemyTeam[s]) {
        var eUnit = createUnitElement('enemy', s, enemyTeam[s].heroId);
        dom.battlefield.insertBefore(eUnit, dom.floatingLayer);
        units['enemy_' + s] = eUnit;
      }
    }
  }

  // ============================================================
  // HUD UPDATES
  // ============================================================

  function updateUnitStats(key, hp, maxHp, rage) {
    var el = units[key];
    if (!el) return;

    var hpFill = el.querySelector('.hp-fill');
    if (hpFill) {
      var pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
      hpFill.style.width = pct + '%';
      hpFill.className = 'hp-fill ' + (pct > 50 ? 'high' : pct > 25 ? 'mid' : 'low');
    }

    var dots = el.querySelectorAll('.rage-dot');
    for (var i = 0; i < dots.length; i++) {
      if (i < rage) dots[i].classList.add('filled');
      else dots[i].classList.remove('filled');
    }

    if (hp <= 0) el.classList.add('dead');
    else el.classList.remove('dead');
  }

  function addStatusIcon(container, type, emoji) {
    var icon = document.createElement('div');
    icon.className = 'status-icon';
    icon.dataset.type = type;
    icon.textContent = emoji;
    container.appendChild(icon);
  }

  function syncFromState(state) {
    if (!state) return;
    var sides = ['player', 'enemy'];
    for (var s = 0; s < sides.length; s++) {
      var side = sides[s];
      var unitsArr = state[side];
      if (!unitsArr) continue;
      for (var i = 0; i < unitsArr.length; i++) {
        var u = unitsArr[i];
        if (!u) continue;
        var key = side + '_' + i;
        var el = units[key];
        if (!el) continue;

        updateUnitStats(key, u.hp, u.maxHp, u.rage);

        var statusIcons = el.querySelector('.status-icons');
        if (statusIcons) {
          statusIcons.innerHTML = '';
          var st = u.statuses || {};
          if (st.stunTurns > 0)          addStatusIcon(statusIcons, 'stun', '💫');
          if (st.silenceTurns > 0)       addStatusIcon(statusIcons, 'silence', '🤐');
          if (st.burnTurns > 0)          addStatusIcon(statusIcons, 'burn', '🔥');
          if (st.shieldAmount > 0)       addStatusIcon(statusIcons, 'shield', '🛡');
          if (st.armorBreakTurns > 0)    addStatusIcon(statusIcons, 'armor_break', '💔');
          if (st.buffTurns > 0)          addStatusIcon(statusIcons, 'buff', '⬆');
          if (st.counterStanceTurns > 0) addStatusIcon(statusIcons, 'counter_stance', '⚔');
        }
      }
    }
  }

  // ============================================================
  // FLOATING TEXT / BANNER
  // ============================================================

  function showFloatText(el, text, type, yOffsetPct) {
    if (!el) return;
    var rect = el.getBoundingClientRect();
    var bfRect = dom.battlefield.getBoundingClientRect();
    if (rect.width === 0 || bfRect.width === 0) return;

    var offset = (yOffsetPct || 30) / 100;
    var x = rect.left + rect.width / 2 - bfRect.left;
    var y = rect.top + rect.height * offset - bfRect.top;

    var num = document.createElement('div');
    num.className = 'dmg-number ' + (type || 'normal');
    num.textContent = text;
    num.style.left = x + 'px';
    num.style.top = y + 'px';
    dom.floatingLayer.appendChild(num);

    setTimeout(function () {
      if (num.parentNode) num.parentNode.removeChild(num);
    }, 900);
  }

  function showBanner(text) {
    var banner = document.createElement('div');
    banner.className = 'skill-banner';
    banner.textContent = text;
    dom.battlefield.appendChild(banner);

    setTimeout(function () {
      if (banner.parentNode) banner.parentNode.removeChild(banner);
    }, 700);
  }

  // ============================================================
  // [S4] ATTACK SHEET
  // ============================================================

  function playAttackSheet(actorEl, heroId) {
    if (!actorEl || !attackSheetReady[heroId]) return;
    var spriteWrap = actorEl.querySelector('.unit-sprite-wrap');
    if (!spriteWrap) return;
    var sheetEl = spriteWrap.querySelector('.unit-attack-sheet');
    if (!sheetEl) return;

    sheetEl.style.backgroundImage = "url('./assets/heroes/" + heroId + "_attack_sheet.png')";

    if (spriteWrap._sheetTimer) {
      clearTimeout(spriteWrap._sheetTimer);
      spriteWrap._sheetTimer = null;
    }

    spriteWrap.classList.remove('playing-sheet');
    void spriteWrap.offsetWidth;
    spriteWrap.classList.add('playing-sheet');

    var duration = Math.round(360 / currentSpeed);
    spriteWrap._sheetTimer = setTimeout(function () {
      spriteWrap.classList.remove('playing-sheet');
      spriteWrap._sheetTimer = null;
    }, duration);
  }

  // ============================================================
  // LOG
  // ============================================================

  function addLog(text, cls) {
    var li = document.createElement('li');
    li.className = cls || '';
    li.textContent = text;
    dom.logList.appendChild(li);
    dom.logList.scrollTop = dom.logList.scrollHeight;
  }

  // ============================================================
  // PLAYER CALLBACKS
  // ============================================================

  function handleEventStart(entry) {
    if (entry.kind === 'stun_skip') {
      var key = entry.data.side + '_' + entry.data.slot;
      var el = units[key];
      if (el) {
        showFloatText(el, 'CHOÁNG', 'stun');
        el.classList.remove('hit');
        void el.offsetWidth;
        el.classList.add('hit');
      }
      addLog('💫 ' + (entry.data.heroId || '?') + ' bị choáng, mất lượt', 'action-stun');
      return;
    }

    if (entry.kind !== 'step') return;

    var step = entry.data;
    var actorKey = step.actorSide + '_' + step.actorSlot;
    var actorEl = units[actorKey];
    if (actorEl) actorEl.classList.add('acting');

    if ((step.actionType === 'skill' || step.actionType === 'combo') && step.skillName) {
      showBanner(step.skillName);
    }

    // [S4] attack sheet + SFX
    if (!isSkipping) {
      if (step.actionType === 'basic' || step.actionType === 'skill' ||
          step.actionType === 'combo' || step.actionType === 'counter') {
        playAttackSheet(actorEl, step.actorId);
      }

      if (window.BattleSFX) {
        var sfx = window.BattleSFX;
        if (step.actionType === 'skill' || step.actionType === 'combo') {
          sfx.playSkill();
        }

        var hasCrit = false;
        var hasDamage = false;
        var hasHealOrShield = false;
        for (var ti = 0; ti < step.targets.length; ti++) {
          var tg = step.targets[ti];
          if (tg.negated) continue;
          if (tg.isCrit) hasCrit = true;
          if (tg.dmg > 0) hasDamage = true;
          if (tg.heal > 0 || tg.shield > 0) hasHealOrShield = true;
        }
        if (hasCrit) sfx.playCrit();
        else if (hasDamage) sfx.playHit();
        if (hasHealOrShield && !hasDamage && !hasCrit) sfx.playHeal();
      }
    }

    var logCls = step.actorSide === 'player' ? 'action-player' : 'action-enemy';
    var logTxt;
    if (step.actionType === 'counter') {
      logTxt = '🛡 Phản đòn từ ' + (step.actorId || '?');
      logCls = 'action-stun';
    } else if (step.actionType === 'burn') {
      logTxt = '🔥 ' + (step.actorId || '?') + ' chịu bỏng';
      logCls = 'action-stun';
    } else {
      logTxt = '⚔ ' + (step.actorId || '?') + ' → ' + (step.skillName || step.actionType);
    }
    addLog(logTxt, logCls);

    for (var i = 0; i < step.targets.length; i++) {
      var tgt = step.targets[i];
      var tgtKey = tgt.side + '_' + tgt.slot;
      var tgtEl = units[tgtKey];
      if (!tgtEl) continue;

      if (tgt.negated) {
        showFloatText(tgtEl, 'MIỄN NHIỄM', 'negated');
        continue;
      }

      if (tgt.dmg > 0) {
        if (tgt.isCrit) showFloatText(tgtEl, 'CRIT ' + tgt.dmg, 'crit');
        else            showFloatText(tgtEl, '-' + tgt.dmg, 'normal');

        tgtEl.classList.remove('hit');
        void tgtEl.offsetWidth;
        tgtEl.classList.add('hit');
      }

      if (tgt.heal > 0) showFloatText(tgtEl, '+' + tgt.heal, 'heal', 15);
      if (tgt.shield > 0) showFloatText(tgtEl, '🛡 +' + tgt.shield, 'shield', 25);
    }
  }

  function handleEventComplete(entry) {
    if (entry.kind === 'step') {
      var step = entry.data;
      var actorEl = units[step.actorSide + '_' + step.actorSlot];
      if (actorEl) actorEl.classList.remove('acting');

      for (var i = 0; i < step.targets.length; i++) {
        var tgt = step.targets[i];
        updateUnitStats(tgt.side + '_' + tgt.slot, tgt.hpAfter, tgt.maxHp, tgt.rageAfter);
      }
    }

    if (entry.stateSnapshotAfterBatch) {
      syncFromState(entry.stateSnapshotAfterBatch);
    }
  }

  function handleTurnChange(turn) {
    dom.turnLabel.textContent = 'LƯỢT ' + turn + '/20';
    addLog('━ LƯỢT ' + turn + ' ━', 'turn-marker');
  }

  function handleSpeedChange(speed) {
    currentSpeed = speed;
    dom.speedBtn.textContent = 'x' + speed;
    document.documentElement.style.setProperty('--speed-mult', String(speed));
  }

  function handleBattleEnd(finalResult, finalState) {
    if (isResetting) return;

    // [S4] reset skip flag
    isSkipping = false;

    syncFromState(finalState);

    // [S4] victory / defeat SFX
    if (window.BattleSFX) {
      if (finalResult.winner === 'player') window.BattleSFX.playVictory();
      else window.BattleSFX.playDefeat();
    }

    var winner = finalResult.winner;
    var titleMap = { player: 'CHIẾN THẮNG', enemy: 'THẤT BẠI', draw: 'HÒA' };
    var classMap = { player: 'win', enemy: 'lose', draw: 'draw' };

    dom.endTitle.textContent = titleMap[winner] || 'KẾT THÚC';
    dom.endTitle.className = 'end-title ' + (classMap[winner] || 'draw');

    var reasonMap = { ko: 'Kết thúc bằng KO', max_turns: 'Hết 20 lượt' };
    dom.endReason.textContent = reasonMap[finalResult.endReason] || finalResult.endReason;
    dom.endTurns.textContent = 'Tổng lượt: ' + finalResult.totalTurns;

    var pDmg = finalResult.damageBySlot.player;
    var eDmg = finalResult.damageBySlot.enemy;
    var html = '<strong>SÁT THƯƠNG PHE TA</strong>';
    var anyP = false;
    for (var i = 0; i < pDmg.length; i++) {
      if (pDmg[i] > 0) { html += 'Slot ' + i + ': ' + pDmg[i] + ' • '; anyP = true; }
    }
    if (!anyP) html += '—';
    html += '<strong>SÁT THƯƠNG PHE ĐỊCH</strong>';
    var anyE = false;
    for (var j = 0; j < eDmg.length; j++) {
      if (eDmg[j] > 0) { html += 'Slot ' + j + ': ' + eDmg[j] + ' • '; anyE = true; }
    }
    if (!anyE) html += '—';
    dom.endDamage.innerHTML = html;

    addLog('🏁 ' + (titleMap[winner] || 'KẾT THÚC') + ' — ' + (reasonMap[finalResult.endReason] || ''), 'action-end');

    dom.endOverlay.classList.add('show');
    dom.endOverlay.setAttribute('aria-hidden', 'false');
  }

  // ============================================================
  // CONTROLS
  // ============================================================

  function toggleSpeed() {
    if (!player) return;
    player.setSpeed(currentSpeed === 1 ? 2 : 1);
  }

  function handleSkip() {
    if (!player) return;
    isSkipping = true;
    player.skip();
  }

  function toggleLog() {
    var open = dom.logPanel.classList.toggle('open');
    dom.logPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  function handleReplay() {
    dom.endOverlay.classList.remove('show');
    dom.endOverlay.setAttribute('aria-hidden', 'true');
    if (currentPlayerTeam && currentEnemyTeam) {
      startBattle(currentPlayerTeam, currentEnemyTeam);
    } else {
      var teams = window.BattleEngine.getDefaultTeams();
      startBattle(teams.playerTeam, teams.enemyTeam);
    }
  }

  function handleChangeSquad() {
    isResetting = true;
    if (player) {
      try { player.skip(); } catch (e) {}
      player = null;
    }
    isResetting = false;
    dom.endOverlay.classList.remove('show');
    dom.endOverlay.setAttribute('aria-hidden', 'true');
    if (window.SquadSetup && typeof window.SquadSetup.show === 'function') {
      window.SquadSetup.show();
    }
  }

  function handleVisibility() {
    if (!player) return;
    if (document.hidden) player.pause();
    else player.resume();
  }

  // [S4] SFX toggle icon sync
  function updateSfxIcon() {
    if (!dom.sfxToggle) return;
    var sfx = window.BattleSFX;
    if (sfx && sfx.isMuted()) {
      dom.sfxToggle.textContent = '🔇';
      dom.sfxToggle.classList.add('muted');
    } else {
      dom.sfxToggle.textContent = '🔊';
      dom.sfxToggle.classList.remove('muted');
    }
  }

  // ============================================================
  // BATTLE LIFECYCLE
  // ============================================================

  function startBattle(playerTeam, enemyTeam) {
    currentPlayerTeam = playerTeam;
    currentEnemyTeam = enemyTeam;
    isSkipping = false;

    if (window.BattleSFX) window.BattleSFX.unlock();

    isResetting = true;
    if (player) {
      try { player.skip(); } catch (e) {}
      player = null;
    }
    isResetting = false;

    dom.endOverlay.classList.remove('show');
    dom.endOverlay.setAttribute('aria-hidden', 'true');
    dom.logList.innerHTML = '';
    dom.turnLabel.textContent = 'LƯỢT 1/20';

    currentSpeed = 1;
    dom.speedBtn.textContent = 'x1';
    document.documentElement.style.setProperty('--speed-mult', '1');

    if (dom.floatingLayer) dom.floatingLayer.innerHTML = '';
    var orphanBanners = dom.battlefield.querySelectorAll('.skill-banner');
    for (var ob = 0; ob < orphanBanners.length; ob++) {
      if (orphanBanners[ob].parentNode) {
        orphanBanners[ob].parentNode.removeChild(orphanBanners[ob]);
      }
    }
    var leftoverSheets = dom.battlefield.querySelectorAll('.unit-sprite-wrap.playing-sheet');
    for (var ls = 0; ls < leftoverSheets.length; ls++) {
      if (leftoverSheets[ls]._sheetTimer) {
        clearTimeout(leftoverSheets[ls]._sheetTimer);
        leftoverSheets[ls]._sheetTimer = null;
      }
      leftoverSheets[ls].classList.remove('playing-sheet');
    }

    buildAllUnits(playerTeam, enemyTeam);

    try {
      battleRecord = window.AutoBattleController.recordBattle(playerTeam, enemyTeam);
    } catch (e) {
      console.error('recordBattle failed:', e);
      return;
    }

    player = window.AutoBattleController.createPlayer(battleRecord, {
      onEventStart: handleEventStart,
      onEventComplete: handleEventComplete,
      onTurnChange: handleTurnChange,
      onSpeedChange: handleSpeedChange,
      onBattleEnd: handleBattleEnd
    }, { baseDelayMs: BASE_DELAY_MS });

    var startFn = function () { if (player) player.start(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(startFn);
    else setTimeout(startFn, 0);
  }

  // ============================================================
  // INIT
  // ============================================================

  function init() {
    dom.turnLabel   = document.getElementById('turnLabel');
    dom.battlefield = document.getElementById('battlefield');
    dom.floatingLayer = document.getElementById('floatingLayer');
    dom.speedBtn    = document.getElementById('speedBtn');
    dom.skipBtn     = document.getElementById('skipBtn');
    dom.logToggle   = document.getElementById('logToggle');
    dom.sfxToggle   = document.getElementById('sfxToggle');
    dom.logPanel    = document.getElementById('logPanel');
    dom.logClose    = document.getElementById('logClose');
    dom.logList     = document.getElementById('logList');
    dom.endOverlay  = document.getElementById('endOverlay');
    dom.endTitle    = document.getElementById('endTitle');
    dom.endReason   = document.getElementById('endReason');
    dom.endTurns    = document.getElementById('endTurns');
    dom.endDamage   = document.getElementById('endDamage');
    dom.replayBtn   = document.getElementById('replayBtn');
    dom.changeSquadBtn = document.getElementById('changeSquadBtn');

    if (!dom.battlefield || !window.AutoBattleController) {
      console.error('Missing DOM or AutoBattleController');
      return;
    }

    preloadAttackSheets();

    dom.speedBtn.addEventListener('click', toggleSpeed);
    dom.skipBtn.addEventListener('click', handleSkip);
    dom.logToggle.addEventListener('click', toggleLog);
    dom.logClose.addEventListener('click', toggleLog);
    dom.replayBtn.addEventListener('click', handleReplay);
    if (dom.changeSquadBtn) {
      dom.changeSquadBtn.addEventListener('click', handleChangeSquad);
    }

    if (dom.sfxToggle && window.BattleSFX) {
      updateSfxIcon();
      dom.sfxToggle.addEventListener('click', function () {
        window.BattleSFX.unlock();
        var nowMuted = window.BattleSFX.toggleMute();
        updateSfxIcon();
        if (!nowMuted) {
          window.BattleSFX.playClick();
        }
      });
    }

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', function () {
      if (player) { try { player.pause(); } catch (e) {} }
    });

    if (window.SquadSetup && typeof window.SquadSetup.show === 'function') {
      window.SquadSetup.show();
    } else {
      var teams = window.BattleEngine.getDefaultTeams();
      startBattle(teams.playerTeam, teams.enemyTeam);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.AutoBattleView = {
    restart: function () {
      var teams = window.BattleEngine.getDefaultTeams();
      startBattle(teams.playerTeam, teams.enemyTeam);
    },
    startWithTeams: function (playerTeam, enemyTeam) {
      startBattle(playerTeam, enemyTeam);
    }
  };
})();
