// squad-setup.js - Sprint 3 Squad Setup Screen
// Load order: ... -> auto-battle-controller.js -> squad-setup.js -> auto-battle-view.js
// Exports window.SquadSetup = { init, show, hide, getCurrentTeams }

(function (root) {
  'use strict';

  var STORAGE_KEY = '3q_squad_player_v1';
  var HOLD_MS = 160;
  var GHOST_OFFSET_Y = 36;
  var SLOT_TAP_THRESHOLD = 8;
  var GHOST_W = 80;
  var GHOST_H = 110;

  var state = {
    playerTeam: null,
    activeSlot: -1,
    drag: null,
    dom: { slots: [] },
    initialized: false
  };

  // ============================================================
  // HELPERS
  // ============================================================

  function findHero(heroId) {
    if (!root.HEROES) return null;
    for (var i = 0; i < root.HEROES.length; i++) {
      if (root.HEROES[i].id === heroId) return root.HEROES[i];
    }
    return null;
  }

  function findStratagem(id) {
    if (!id || !root.STRATAGEMS) return null;
    for (var i = 0; i < root.STRATAGEMS.length; i++) {
      if (root.STRATAGEMS[i].id === id) return root.STRATAGEMS[i];
    }
    return null;
  }

  function shortStratName(strat) {
    if (!strat || !strat.name) return '?';
    var n = strat.name;
    if (n.indexOf('Cẩm Nang ') === 0) n = n.substring(9);
    return n;
  }

  function cloneTeam(team) {
    var out = [];
    for (var i = 0; i < 6; i++) {
      var s = team[i];
      out.push(s ? { heroId: s.heroId, level: s.level || 1, stratagemId: s.stratagemId || null } : null);
    }
    return out;
  }

  function validTeam(team) {
    if (!Array.isArray(team) || team.length !== 6) return false;
    var seen = {};
    for (var i = 0; i < 6; i++) {
      var slot = team[i];
      if (!slot || typeof slot !== 'object') return false;
      if (!slot.heroId || !findHero(slot.heroId)) return false;
      if (seen[slot.heroId]) return false;
      seen[slot.heroId] = true;
    }
    return true;
  }

  function saveTeam(team) {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(team));
    } catch (e) {}
  }

  function loadTeam() {
    try {
      var raw = root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (validTeam(parsed)) return parsed;
      }
    } catch (e) {}
    return cloneTeam(root.BattleEngine.getDefaultTeams().playerTeam);
  }

  // ============================================================
  // DOM BUILDER
  // ============================================================

  function createSprite(heroId, className) {
    var wrap = document.createElement('div');
    wrap.className = className;

    var img = document.createElement('img');
    img.src = './assets/heroes/' + heroId + '_idle.png';
    img.alt = '';
    img.draggable = false;
    img.onerror = function () {
      img.style.display = 'none';
      if (!wrap.querySelector('.sprite-fallback')) {
        var hero = findHero(heroId);
        var fb = document.createElement('div');
        fb.className = 'sprite-fallback';
        fb.textContent = hero ? hero.name : heroId;
        wrap.appendChild(fb);
      }
    };
    wrap.appendChild(img);
    return wrap;
  }

  function buildSetupDOM() {
    var screen = state.dom.screen;
    if (!screen) return;
    screen.innerHTML = '';

    // --- Header ---
    var header = document.createElement('div');
    header.className = 'setup-header';
    var h1 = document.createElement('h1');
    h1.textContent = 'XẾP ĐỘI HÌNH';
    header.appendChild(h1);

    var actions = document.createElement('div');
    actions.className = 'setup-actions';
    var defaultBtn = document.createElement('button');
    defaultBtn.type = 'button';
    defaultBtn.textContent = 'Mặc định';
    var randomBtn = document.createElement('button');
    randomBtn.type = 'button';
    randomBtn.textContent = 'Ngẫu nhiên';
    actions.appendChild(defaultBtn);
    actions.appendChild(randomBtn);
    header.appendChild(actions);
    screen.appendChild(header);

    // --- Field (2 cols x 3 rows) ---
    var field = document.createElement('div');
    field.className = 'setup-field';
    state.dom.slots = [];
    for (var i = 0; i < 6; i++) {
      var slot = document.createElement('div');
      slot.className = 'setup-slot';
      slot.dataset.slot = String(i);
      (function (slotIdx) {
        slot.addEventListener('pointerdown', function (e) {
          handleSlotPointerDown(e, slotIdx);
        });
      })(i);
      field.appendChild(slot);
      state.dom.slots.push(slot);
    }
    screen.appendChild(field);

    // --- Info strip ---
    var info = document.createElement('div');
    info.className = 'setup-info';
    var combos = document.createElement('div');
    combos.className = 'setup-combos';
    var strats = document.createElement('div');
    strats.className = 'setup-stratagems';
    info.appendChild(combos);
    info.appendChild(strats);
    screen.appendChild(info);

    // --- Hero list ---
    var heroWrap = document.createElement('div');
    heroWrap.className = 'setup-herolist-wrap';
    var heroList = document.createElement('div');
    heroList.className = 'setup-herolist';
    heroWrap.appendChild(heroList);
    screen.appendChild(heroWrap);

    // --- Footer ---
    var footer = document.createElement('div');
    footer.className = 'setup-footer';
    var goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.textContent = 'RA TRẬN';
    footer.appendChild(goBtn);
    screen.appendChild(footer);

    // Save refs
    state.dom.defaultBtn = defaultBtn;
    state.dom.randomBtn = randomBtn;
    state.dom.combosEl = combos;
    state.dom.stratsEl = strats;
    state.dom.heroListWrap = heroWrap;
    state.dom.heroListEl = heroList;
    state.dom.goBtn = goBtn;

    // Handlers
    defaultBtn.addEventListener('click', resetToDefault);
    randomBtn.addEventListener('click', randomizeTeam);
    goBtn.addEventListener('click', handleGo);
  }

  // ============================================================
  // RENDERING
  // ============================================================

  function renderAll() {
    if (!state.dom.screen) return;
    renderSlots();
    renderHeroList();
    renderCombos();
    renderStratagemStrip();
  }

  function renderSlots() {
    for (var i = 0; i < 6; i++) {
      var slot = state.dom.slots[i];
      if (!slot) continue;
      slot.innerHTML = '';
      slot.classList.remove('active', 'empty', 'drop-target');
      if (i === state.activeSlot) slot.classList.add('active');

      var slotData = state.playerTeam[i];
      if (!slotData) {
        slot.classList.add('empty');
        var lbl = document.createElement('div');
        lbl.className = 'slot-empty-label';
        lbl.textContent = 'Ô ' + i;
        slot.appendChild(lbl);
        continue;
      }

      var hero = findHero(slotData.heroId);
      slot.appendChild(createSprite(slotData.heroId, 'slot-sprite'));

      var nameEl = document.createElement('div');
      nameEl.className = 'slot-name';
      nameEl.textContent = hero ? hero.name : slotData.heroId;
      slot.appendChild(nameEl);

      if (slotData.stratagemId) {
        var strat = findStratagem(slotData.stratagemId);
        var badge = document.createElement('div');
        badge.className = 'slot-badge';
        badge.textContent = shortStratName(strat);
        slot.appendChild(badge);
      }
    }
  }

  function renderHeroList() {
    var el = state.dom.heroListEl;
    if (!el) return;
    el.innerHTML = '';

    var onField = {};
    for (var i = 0; i < 6; i++) {
      if (state.playerTeam[i]) onField[state.playerTeam[i].heroId] = true;
    }

    if (!root.HEROES) return;

    for (var h = 0; h < root.HEROES.length; h++) {
      var hero = root.HEROES[h];
      var item = document.createElement('div');
      item.className = 'hero-item';
      item.dataset.heroId = hero.id;
      item.dataset.faction = hero.faction || 'quan';
      if (onField[hero.id]) item.classList.add('on-field');

      item.appendChild(createSprite(hero.id, 'hero-item-sprite'));

      var nameEl = document.createElement('div');
      nameEl.className = 'hero-item-name';
      nameEl.textContent = hero.name;
      item.appendChild(nameEl);

      if (onField[hero.id]) {
        var badge = document.createElement('div');
        badge.className = 'hero-item-badge';
        badge.textContent = '✓';
        item.appendChild(badge);
      }

      (function (hid) {
        item.addEventListener('pointerdown', function (e) {
          handleHeroItemPointerDown(e, hid);
        });
      })(hero.id);

      el.appendChild(item);
    }
  }

  function renderCombos() {
    var el = state.dom.combosEl;
    if (!el) return;
    el.innerHTML = '';

    var onField = {};
    for (var i = 0; i < 6; i++) {
      if (state.playerTeam[i]) onField[state.playerTeam[i].heroId] = true;
    }

    var any = false;
    if (root.COMBOS) {
      for (var c = 0; c < root.COMBOS.length; c++) {
        var combo = root.COMBOS[c];
        var both = true;
        for (var p = 0; p < combo.pair.length; p++) {
          if (!onField[combo.pair[p]]) { both = false; break; }
        }
        if (both) {
          any = true;
          var chip = document.createElement('span');
          chip.className = 'combo-chip';
          chip.textContent = '⚡ ' + combo.name;
          el.appendChild(chip);
        }
      }
    }
    if (!any) {
      var none = document.createElement('span');
      none.className = 'combo-none';
      none.textContent = 'Chưa kích hoạt Hợp Kích nào';
      el.appendChild(none);
    }
  }

  function makeStratChip(id, label, isActive) {
    var chip = document.createElement('div');
    chip.className = 'strat-chip' + (isActive ? ' active' : '');
    chip.textContent = label;
    chip.addEventListener('click', function (e) {
      e.stopPropagation();
      if (state.activeSlot < 0) return;
      var slot = state.playerTeam[state.activeSlot];
      if (!slot) return;
      slot.stratagemId = id;
      saveTeam(state.playerTeam);
      renderAll();
    });
    return chip;
  }

  function renderStratagemStrip() {
    var el = state.dom.stratsEl;
    if (!el) return;
    el.innerHTML = '';

    if (state.activeSlot < 0) {
      var empty = document.createElement('div');
      empty.className = 'strat-empty';
      empty.textContent = 'Chạm 1 ô để gắn Cẩm Nang';
      el.appendChild(empty);
      return;
    }

    var slot = state.playerTeam[state.activeSlot];
    var currentId = slot ? slot.stratagemId : null;

    el.appendChild(makeStratChip(null, 'Không', currentId === null));

    if (root.STRATAGEMS) {
      for (var i = 0; i < root.STRATAGEMS.length; i++) {
        var s = root.STRATAGEMS[i];
        el.appendChild(makeStratChip(s.id, shortStratName(s), currentId === s.id));
      }
    }
  }

  // ============================================================
  // ACTIONS
  // ============================================================

  function setActiveSlot(idx) {
    state.activeSlot = idx;
    renderAll();
  }

  function clearSlotHighlights() {
    for (var i = 0; i < state.dom.slots.length; i++) {
      state.dom.slots[i].classList.remove('drop-target');
    }
  }

  function resetToDefault() {
    var teams = root.BattleEngine.getDefaultTeams();
    state.playerTeam = cloneTeam(teams.playerTeam);
    state.activeSlot = -1;
    renderAll();
    saveTeam(state.playerTeam);
  }

  function randomizeTeam() {
    var heroes = root.HEROES.slice();
    for (var i = heroes.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = heroes[i]; heroes[i] = heroes[j]; heroes[j] = t;
    }
    var team = [];
    for (var k = 0; k < 6; k++) {
      team.push({ heroId: heroes[k].id, level: 1, stratagemId: null });
    }
    var strats = root.STRATAGEMS.slice();
    for (var s = strats.length - 1; s > 0; s--) {
      var r = Math.floor(Math.random() * (s + 1));
      var tmp = strats[s]; strats[s] = strats[r]; strats[r] = tmp;
    }
    var count = 2 + Math.floor(Math.random() * 2);
    for (var c = 0; c < count; c++) {
      var slot = Math.floor(Math.random() * 6);
      var att = 0;
      while (team[slot].stratagemId !== null && att < 30) {
        slot = (slot + 1) % 6;
        att++;
      }
      if (team[slot].stratagemId === null) team[slot].stratagemId = strats[c].id;
    }
    state.playerTeam = team;
    state.activeSlot = -1;
    renderAll();
    saveTeam(state.playerTeam);
  }

  function handleGo() {
    cancelDrag();
    saveTeam(state.playerTeam);
    var enemyTeam = root.BattleEngine.getDefaultTeams().enemyTeam;
    hide();
    if (root.AutoBattleView && typeof root.AutoBattleView.startWithTeams === 'function') {
      root.AutoBattleView.startWithTeams(cloneTeam(state.playerTeam), enemyTeam);
    }
  }

  // ============================================================
  // DRAG
  // ============================================================

  function startPendingDrag(source, heroId, slotIdx, x, y, pointerId) {
    state.drag = {
      source: source,
      heroId: heroId,
      sourceSlot: slotIdx,
      startX: x,
      startY: y,
      lastX: x,
      lastY: y,
      ghostEl: null,
      holdTimer: null,
      dragging: false,
      pointerId: pointerId,
      targetSlot: -1
    };

    document.addEventListener('pointermove', onDocPointerMove, { passive: false });
    document.addEventListener('pointerup', onDocPointerUp);
    document.addEventListener('pointercancel', onDocPointerCancel);

    if (source === 'list') {
      state.drag.holdTimer = setTimeout(function () {
        if (state.drag && !state.drag.dragging) {
          beginDrag(state.drag.lastX, state.drag.lastY);
        }
      }, HOLD_MS);
    }
  }

  function beginDrag(x, y) {
    if (!state.drag || state.drag.dragging) return;
    state.drag.dragging = true;

    var heroId = state.drag.heroId;
    if (!heroId && state.drag.sourceSlot >= 0 && state.playerTeam[state.drag.sourceSlot]) {
      heroId = state.playerTeam[state.drag.sourceSlot].heroId;
    }

    var ghost = document.createElement('div');
    ghost.className = 'squad-ghost';

    var img = document.createElement('img');
    img.src = './assets/heroes/' + heroId + '_idle.png';
    img.alt = '';
    img.draggable = false;
    img.onerror = function () {
      img.style.display = 'none';
      var hero = findHero(heroId);
      var fb = document.createElement('div');
      fb.className = 'sprite-fallback';
      fb.style.width = '100%';
      fb.style.height = '100%';
      fb.textContent = hero ? hero.name : heroId;
      ghost.appendChild(fb);
    };
    ghost.appendChild(img);

    document.body.appendChild(ghost);
    state.drag.ghostEl = ghost;

    if (state.dom.heroListWrap) {
      state.dom.heroListWrap.style.overflowX = 'hidden';
    }
    document.body.classList.add('squad-dragging');

    document.addEventListener('touchmove', onTouchMovePreventDefault, { passive: false });

    updateGhost(x, y);
  }

  function onTouchMovePreventDefault(e) {
    if (state.drag && state.drag.dragging) {
      e.preventDefault();
    }
  }

  function updateGhost(x, y) {
    if (!state.drag || !state.drag.ghostEl) return;

    var ghostY = y - GHOST_OFFSET_Y;
    var topLeftX = x - GHOST_W / 2;
    var topLeftY = ghostY - GHOST_H;

    state.drag.ghostEl.style.transform = 'translate3d(' + topLeftX + 'px,' + topLeftY + 'px,0)';

    var target = findTargetSlot(x, ghostY);
    state.drag.targetSlot = target;

    for (var i = 0; i < state.dom.slots.length; i++) {
      if (i === target) state.dom.slots[i].classList.add('drop-target');
      else state.dom.slots[i].classList.remove('drop-target');
    }
  }

  function findTargetSlot(x, y) {
    for (var i = 0; i < state.dom.slots.length; i++) {
      var rect = state.dom.slots[i].getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        return i;
      }
    }
    return -1;
  }

  function endDrag(targetSlot) {
    if (!state.drag) return;
    var d = state.drag;

    if (d.source === 'list') {
      if (targetSlot >= 0 && d.heroId) {
        var existingSlot = -1;
        for (var i = 0; i < 6; i++) {
          if (state.playerTeam[i] && state.playerTeam[i].heroId === d.heroId) {
            existingSlot = i;
            break;
          }
        }

        if (existingSlot >= 0 && existingSlot !== targetSlot) {
          var tmp = state.playerTeam[existingSlot];
          state.playerTeam[existingSlot] = state.playerTeam[targetSlot];
          state.playerTeam[targetSlot] = tmp;
          setActiveSlot(targetSlot);
        } else if (existingSlot < 0) {
          var oldSlot = state.playerTeam[targetSlot];
          state.playerTeam[targetSlot] = {
            heroId: d.heroId,
            level: 1,
            stratagemId: oldSlot ? oldSlot.stratagemId : null
          };
          setActiveSlot(targetSlot);
        }
      }
    } else if (d.source === 'slot') {
      if (targetSlot >= 0 && targetSlot !== d.sourceSlot) {
        var tmp2 = state.playerTeam[d.sourceSlot];
        state.playerTeam[d.sourceSlot] = state.playerTeam[targetSlot];
        state.playerTeam[targetSlot] = tmp2;
        setActiveSlot(targetSlot);
      }
    }

    cancelDrag();
    renderAll();
    saveTeam(state.playerTeam);
  }

  function cancelDrag() {
    if (!state.drag) return;
    var d = state.drag;
    state.drag = null;

    if (d.holdTimer) clearTimeout(d.holdTimer);
    if (d.ghostEl && d.ghostEl.parentNode) d.ghostEl.parentNode.removeChild(d.ghostEl);

    document.removeEventListener('pointermove', onDocPointerMove);
    document.removeEventListener('pointerup', onDocPointerUp);
    document.removeEventListener('pointercancel', onDocPointerCancel);
    document.removeEventListener('touchmove', onTouchMovePreventDefault);

    if (state.dom.heroListWrap) {
      state.dom.heroListWrap.style.overflowX = '';
    }
    document.body.classList.remove('squad-dragging');
    clearSlotHighlights();
  }

  // ============================================================
  // POINTER EVENT HANDLERS
  // ============================================================

  function onDocPointerMove(e) {
    if (!state.drag || e.pointerId !== state.drag.pointerId) return;

    var dx = e.clientX - state.drag.startX;
    var dy = e.clientY - state.drag.startY;
    state.drag.lastX = e.clientX;
    state.drag.lastY = e.clientY;

    if (state.drag.dragging) {
      e.preventDefault();
      updateGhost(e.clientX, e.clientY);
      return;
    }

    if (state.drag.source === 'list') {
      if (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) {
        if (state.drag.holdTimer) {
          clearTimeout(state.drag.holdTimer);
          state.drag.holdTimer = null;
        }
        return;
      }
      if (dy < -12 && Math.abs(dy) > Math.abs(dx)) {
        if (state.drag.holdTimer) {
          clearTimeout(state.drag.holdTimer);
          state.drag.holdTimer = null;
        }
        beginDrag(e.clientX, e.clientY);
        e.preventDefault();
      }
    } else if (state.drag.source === 'slot') {
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > SLOT_TAP_THRESHOLD) {
        beginDrag(e.clientX, e.clientY);
        e.preventDefault();
      }
    }
  }

  function onDocPointerUp(e) {
    if (!state.drag || e.pointerId !== state.drag.pointerId) return;

    if (state.drag.dragging) {
      var target = findTargetSlot(e.clientX, e.clientY - GHOST_OFFSET_Y);
      endDrag(target);
    } else {
      if (state.drag.source === 'slot') {
        var slotIdx = state.drag.sourceSlot;
        cancelDrag();
        setActiveSlot(slotIdx);
      } else {
        cancelDrag();
      }
    }
  }

  function onDocPointerCancel(e) {
    if (!state.drag || e.pointerId !== state.drag.pointerId) return;
    cancelDrag();
  }

  function handleHeroItemPointerDown(e, heroId) {
    if (state.drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startPendingDrag('list', heroId, -1, e.clientX, e.clientY, e.pointerId);
  }

  function handleSlotPointerDown(e, slotIdx) {
    if (state.drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startPendingDrag('slot', null, slotIdx, e.clientX, e.clientY, e.pointerId);
  }

  // ============================================================
  // LIFECYCLE
  // ============================================================

  function init() {
    if (state.initialized) return;
    state.initialized = true;

    state.dom.screen = document.getElementById('setupScreen');
    if (!state.dom.screen) {
      console.warn('SquadSetup: #setupScreen not found');
      return;
    }

    buildSetupDOM();

    root.addEventListener('blur', cancelDrag);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) cancelDrag();
    });

    state.playerTeam = loadTeam();
  }

  function show() {
    init();
    if (!state.playerTeam) state.playerTeam = loadTeam();
    state.activeSlot = -1;
    cancelDrag();
    renderAll();
    if (state.dom.screen) {
      state.dom.screen.classList.add('show');
      state.dom.screen.setAttribute('aria-hidden', 'false');
    }
  }

  function hide() {
    cancelDrag();
    if (state.dom.screen) {
      state.dom.screen.classList.remove('show');
      state.dom.screen.setAttribute('aria-hidden', 'true');
    }
  }

  function getCurrentTeams() {
    return {
      playerTeam: state.playerTeam ? cloneTeam(state.playerTeam) : null,
      enemyTeam: root.BattleEngine.getDefaultTeams().enemyTeam
    };
  }

  root.SquadSetup = {
    init: init,
    show: show,
    hide: hide,
    getCurrentTeams: getCurrentTeams
  };
})(typeof window !== 'undefined' ? window : global);
