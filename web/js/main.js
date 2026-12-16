(function () {
  'use strict';
  const E = window.VIPEngine;
  const ART = window.VIPArt;
  const Bot = window.VIPBot;

  const TEAM_NAMES = {
    south: 'Red (South)',
    north: 'Blue (North)',
    west: 'Green (West)',
    east: 'Purple (East)',
  };

  let botDelay = 480;
  // A finished CPU action stays on screen briefly, then that side ends
  // its own turn. Fast mode (botDelay <= 200) skips the pause.
  const CPU_READ_BEAT_MS = 700;
  let flowSerial = 0;

  const dom = {
    boardsMount: document.getElementById('boardsMount'),
    boardWrap: document.getElementById('boardWrap'),
    sidePanel: document.getElementById('sidePanel'),
    mapChip: document.getElementById('mapChip'),
    extChip: document.getElementById('extChip'),
    buffLine: document.getElementById('buffLine'),

    modeSelectPanel: document.getElementById('modeSelectPanel'),
    mode2pBtn: document.getElementById('mode2pBtn'),
    modeBotBtn: document.getElementById('modeBotBtn'),
    turnIndicator: document.getElementById('turnIndicator'),
    statusLine: document.getElementById('statusLine'),
    undoBtn: document.getElementById('undoBtn'),
    resetBtn: document.getElementById('resetBtn'),

    reserveSouthList: document.getElementById('reserveSouthList'),
    reserveNorthList: document.getElementById('reserveNorthList'),
    reserveWestList: document.getElementById('reserveWestList'),
    reserveEastList: document.getElementById('reserveEastList'),

    voteStage: document.getElementById('voteStage'),
    voteTitle: document.getElementById('voteTitle'),
    voteHint: document.getElementById('voteHint'),
    voteGrid: document.getElementById('voteGrid'),
    voteResultOverlay: document.getElementById('voteResultOverlay'),
    voteResultTitle: document.getElementById('voteResultTitle'),
    voteResultText: document.getElementById('voteResultText'),
    voteResultCards: document.getElementById('voteResultCards'),
    voteGoBtn: document.getElementById('voteGoBtn'),
    extStage: document.getElementById('extStage'),
    extTitle: document.getElementById('extTitle'),
    extHint: document.getElementById('extHint'),
    extBanner: document.getElementById('extBanner'),
    extChoices: document.getElementById('extChoices'),
    extBlockedOverlay: document.getElementById('extBlockedOverlay'),
    extBlockedText: document.getElementById('extBlockedText'),
    extBlockedBtn: document.getElementById('extBlockedBtn'),
    extResultOverlay: document.getElementById('extResultOverlay'),
    extResultTitle: document.getElementById('extResultTitle'),
    extResultText: document.getElementById('extResultText'),
    extResultCards: document.getElementById('extResultCards'),
    extGoBtn: document.getElementById('extGoBtn'),

    setupPanel: document.getElementById('setupPanel'),
    setupTitle: document.getElementById('setupTitle'),
    setupHint: document.getElementById('setupHint'),
    setupTray: document.getElementById('setupTray'),
    confirmSetupBtn: document.getElementById('confirmSetupBtn'),

    rollOffPanel: document.getElementById('rollOffPanel'),
    rollOffDice: document.getElementById('rollOffDice'),
    rollOffMsg: document.getElementById('rollOffMsg'),
    rollOffBtn: document.getElementById('rollOffBtn'),

    playPanel: document.getElementById('playPanel'),
    turnHint: document.getElementById('turnHint'),
    dieMainSlot: document.getElementById('dieMainSlot'),
    dieMain: document.getElementById('dieMain'),
    fireBtn: document.getElementById('fireBtn'),
    skipFireBtn: document.getElementById('skipFireBtn'),
    rollMoveBtn: document.getElementById('rollMoveBtn'),
    itemPanel: document.getElementById('itemPanel'),
    itemLockNote: document.getElementById('itemLockNote'),
    itemButtons: document.getElementById('itemButtons'),
    stayBtn: document.getElementById('stayBtn'),
    rescueBtn: document.getElementById('rescueBtn'),
    endTurnBtn: document.getElementById('endTurnBtn'),
    logPanel: document.getElementById('logPanel'),

    handoffOverlay: document.getElementById('handoffOverlay'),
    handoffTitle: document.getElementById('handoffTitle'),
    handoffText: document.getElementById('handoffText'),
    handoffBtn: document.getElementById('handoffBtn'),

    fightOverlay: document.getElementById('fightOverlay'),
    fightAttackerIcon: document.getElementById('fightAttackerIcon'),
    fightDefenderIcon: document.getElementById('fightDefenderIcon'),
    fightAttackerRoll: document.getElementById('fightAttackerRoll'),
    fightDefenderRoll: document.getElementById('fightDefenderRoll'),
    fightResultText: document.getElementById('fightResultText'),
    fightContinueBtn: document.getElementById('fightContinueBtn'),

    gameOverOverlay: document.getElementById('gameOverOverlay'),
    gameOverTitle: document.getElementById('gameOverTitle'),
    gameOverText: document.getElementById('gameOverText'),
    playAgainBtn: document.getElementById('playAgainBtn'),
  };

  const RESERVE_LISTS = {
    south: dom.reserveSouthList,
    north: dom.reserveNorthList,
    west: dom.reserveWestList,
    east: dom.reserveEastList,
  };

  function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
  function waitForContinue(btn) {
    btn.classList.remove('hidden');
    return new Promise(resolve => {
      const handler = () => {
        btn.removeEventListener('click', handler);
        btn.classList.add('hidden');
        resolve();
      };
      btn.addEventListener('click', handler);
    });
  }
  function teamLabel(team) {
    const name = TEAM_NAMES[team] || team;
    if (state && state.cpuTeams && state.cpuTeams.includes(team)) return name + ' (CPU)';
    return name;
  }
  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  const X = window.VIPExtensions;
  function pieceName(type) {
    const ext = X && X.pieceById(type);
    if (ext) return ext.name;
    return capitalize(type);
  }
  function describePiece(p) { return teamLabel(p.team) + ' ' + pieceName(p.type); }
  function modifierNote(piece) {
    const m = E.movementModifier(piece.type, piece, state);
    if (m === 0) return '';
    return ' (' + (m > 0 ? '+' + m : m) + ' move)';
  }
  function voterName(index) {
    if (index === 0) return 'Player 1';
    return gameMode === 'bot' ? 'CPU' : 'Player 2';
  }

  function setModBadge(container, mod, label) {
    let badge = container.querySelector('.die-mod');
    if (!mod) {
      if (badge) badge.remove();
      return;
    }
    if (!badge) {
      badge = document.createElement('div');
      badge.className = 'die-mod';
      container.appendChild(badge);
    }
    badge.textContent = (mod > 0 ? '+' + mod : mod) + (label ? ' ' + label : '');
  }

  function squareRect(col, row) {
    const map = E.mapOf(state);
    const w = 100 / map.cols;
    const h = 100 / map.rows;
    const top = map.rowOrigin === 'top' ? (row - 1) * h : (map.rows - row) * h;
    return {
      left: ((col - 1) * w) + '%',
      top: top + '%',
      width: w + '%',
      height: h + '%',
    };
  }

  function sqKey(level, col, row) { return (level || 'over') + ':' + col + ',' + row; }

  function log(msg, important) {
    const div = document.createElement('div');
    div.className = 'log-entry' + (important ? ' important' : '');
    div.textContent = msg;
    dom.logPanel.appendChild(div);
  }

  const PIP_PATTERNS = {
    1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
  };

  function ensureDiePips(el) {
    if (el.childElementCount === 9) return;
    el.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const pip = document.createElement('div');
      pip.className = 'pip';
      el.appendChild(pip);
    }
  }
  function renderDieFace(el, value) {
    ensureDiePips(el);
    const on = new Set(PIP_PATTERNS[value] || []);
    Array.from(el.children).forEach((pip, i) => pip.classList.toggle('on', on.has(i)));
  }
  function rollDieAnimated(el, durationMs) {
    durationMs = durationMs == null ? 900 : durationMs;
    ensureDiePips(el);
    el.classList.add('rolling');
    return new Promise(resolve => {
      const iv = setInterval(() => renderDieFace(el, 1 + Math.floor(Math.random() * 6)), 80);
      setTimeout(() => {
        clearInterval(iv);
        const finalVal = 1 + Math.floor(Math.random() * 6);
        renderDieFace(el, finalVal);
        el.classList.remove('rolling');
        resolve(finalVal);
      }, durationMs);
    });
  }

  // ---------------- icons ----------------
  function iconSVG(kind, team) {
    if (kind === 'portal') {
      return '<svg class="square-icon" viewBox="0 0 40 40" aria-hidden="true">' +
        '<ellipse cx="20" cy="20" rx="15" ry="17" fill="none" stroke="#3b1d8a" stroke-width="2.4"/>' +
        '<ellipse cx="20" cy="20" rx="9" ry="11" fill="none" stroke="#0e7490" stroke-width="2.2"/>' +
        '<ellipse cx="20" cy="20" rx="3.2" ry="4.2" fill="#5b21b6"/></svg>';
    }
    if (kind === 'ladder') {
      return '<svg class="square-icon" viewBox="0 0 40 40" aria-hidden="true">' +
        '<line x1="13" y1="4" x2="13" y2="36" stroke="#3f2a14" stroke-width="3" stroke-linecap="round"/>' +
        '<line x1="27" y1="4" x2="27" y2="36" stroke="#3f2a14" stroke-width="3" stroke-linecap="round"/>' +
        '<line x1="13" y1="10" x2="27" y2="10" stroke="#3f2a14" stroke-width="2.4"/>' +
        '<line x1="13" y1="18" x2="27" y2="18" stroke="#3f2a14" stroke-width="2.4"/>' +
        '<line x1="13" y1="26" x2="27" y2="26" stroke="#3f2a14" stroke-width="2.4"/>' +
        '<line x1="13" y1="34" x2="27" y2="34" stroke="#3f2a14" stroke-width="2.4"/></svg>';
    }
    if (kind === 'flag') {
      const color = team === 'north' ? '#2062c4' : '#c0392b';
      return '<svg class="square-icon" viewBox="0 0 40 40" aria-hidden="true">' +
        '<line x1="12" y1="4" x2="12" y2="36" stroke="#2a2114" stroke-width="2.5" stroke-linecap="round"/>' +
        '<path d="M14 6 h16 l-4 6 4 6 H14 z" fill="' + color + '" stroke="#2a2114" stroke-width="1.4"/></svg>';
    }
    return '';
  }

  // Top-down volcano on columns 4–5, rows 6–7. viewBox 0 0 140 140;
  // the 2×2 is the inner square (20,20)–(120,120). The margin is only for
  // lava that spills onto neighboring orange squares. Flat fills, no face.
  const VOLCANO = '<svg viewBox="0 0 140 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<circle cx="70" cy="70" r="49" fill="#5e534d"/>' +
    '<circle cx="70" cy="70" r="45" fill="#4a413d"/>' +
    '<circle cx="70" cy="70" r="29" fill="#362f2c"/>' +
    '<circle cx="70" cy="70" r="23" fill="#f26a12"/>' +
    '<path fill="#f26a12" d="M80 62 C98 54 118 56 132 66 C134 74 116 76 100 72 C88 68 78 66 80 62 Z"/>' +
    '<path fill="#f26a12" d="M108 62 C120 50 132 52 136 62 C132 68 118 66 108 64 Z"/>' +
    '<path fill="#f26a12" d="M76 82 C82 100 90 118 100 134 C112 132 104 112 92 96 C82 84 74 80 76 82 Z"/>' +
    '<path fill="#f26a12" d="M96 110 C110 118 122 128 132 136 C134 128 118 116 102 110 Z"/>' +
    '<path fill="#f26a12" d="M58 78 C42 88 22 98 8 108 C6 116 24 108 40 96 C50 88 58 82 58 78 Z"/>' +
    '<path fill="#e01515" d="M78 64 C94 58 112 60 124 66 C122 72 106 72 92 70 C82 68 76 66 78 64 Z"/>' +
    '<path fill="#e01515" d="M106 64 C116 54 126 56 130 64 C126 68 114 66 106 64 Z"/>' +
    '<path fill="#e01515" d="M76 80 C82 96 88 112 96 126 C104 124 98 108 88 94 C80 84 74 80 76 80 Z"/>' +
    '<path fill="#e01515" d="M94 108 C106 114 116 122 124 130 C128 124 114 112 100 108 Z"/>' +
    '<path fill="#e01515" d="M60 76 C46 86 28 96 16 106 C14 112 30 104 44 94 C52 86 60 80 60 76 Z"/>' +
    '<circle cx="70" cy="70" r="17" fill="#ff2418"/>' +
    '<path fill="#ffbe3b" d="M62 66 C70 63 80 64 82 68 C80 72 70 73 62 70 Z"/>' +
    '</svg>';

  // ---------------- board build ----------------
  const squareEls = new Map();
  const tokenLayers = new Map();

  function addLabel(parent, text, cls) {
    const l = document.createElement('div');
    l.className = 'square-label ' + cls;
    l.textContent = text;
    parent.appendChild(l);
  }

  function buildBoard() {
    const map = E.mapOf(state);
    dom.boardsMount.innerHTML = '';
    squareEls.clear();
    tokenLayers.clear();
    dom.boardWrap.className = 'board-wrap'
      + (map.levels.length > 1 ? ' dual' : '')
      + (map.id === 'four' ? ' four' : '');

    map.levels.forEach(level => {
      const colWrap = document.createElement('div');
      colWrap.className = 'level-col';
      if (map.levels.length > 1) {
        const title = document.createElement('div');
        title.className = 'level-title';
        title.textContent = map.levelNames[level] || level;
        colWrap.appendChild(title);
      }
      const frame = document.createElement('div');
      frame.className = 'level-frame';
      const board = document.createElement('div');
      board.className = 'board';
      board.dataset.level = level;
      const tokens = document.createElement('div');
      tokens.className = 'tokens-layer';
      tokens.dataset.level = level;

      for (let row = 1; row <= map.rows; row++) {
        for (let col = 1; col <= map.cols; col++) {
          const kind = E.squareKind(map, col, row, level);
          if (kind === 'void') continue;
          const el = document.createElement('div');
          const rect = squareRect(col, row);
          el.className = 'square ' + kind;
          if (kind === 'default' && (col + row) % 2 === 0) el.classList.add('checker-alt');
          el.style.left = rect.left;
          el.style.top = rect.top;
          el.style.width = rect.width;
          el.style.height = rect.height;
          el.dataset.col = String(col);
          el.dataset.row = String(row);
          el.dataset.level = level;

          // Draw each wall once: the +row side and the east side live on this cell.
          const w = E.wallsAround(map, col, row);
          if (w.plus) {
            const edge = document.createElement('div');
            edge.className = 'wall-edge ' + (map.rowOrigin === 'top' ? 'wall-bottom' : 'wall-top');
            el.appendChild(edge);
          }
          if (w.east) {
            const edge = document.createElement('div');
            edge.className = 'wall-edge wall-right';
            el.appendChild(edge);
          }

          if (map.cols <= 8) {
            if (kind === 'river' && col === 1 && row === 6) addLabel(el, 'River', 'tag-river');
            if (kind === 'bridge' && col === 4) addLabel(el, 'Bridge', 'tag-river');
            if (kind === 'jail') {
              const jail = E.jailAt(state, col, row, level);
              if (jail && jail.squares[0][0] === col && jail.squares[0][1] === row) addLabel(el, 'Jail', 'tag-jail');
            }
            if ((kind === 'sneaker' || kind === 'sneaker-public') ) {
              const area = E.sneakerAreaAt(state, col, row, level);
              if (area && area.squares[0][0] === col && area.squares[0][1] === row) {
                addLabel(el, kind === 'sneaker-public' ? 'Public' : 'Sneaker', 'tag-sneaker');
              }
            }
          }
          if (kind === 'portal' || kind === 'ladder' || kind === 'flag') {
            const holder = document.createElement('div');
            holder.innerHTML = iconSVG(kind, flagOwner(map, col, row));
            if (holder.firstChild) el.appendChild(holder.firstChild);
          }
          board.appendChild(el);
          squareEls.set(sqKey(level, col, row), el);
        }
      }

      frame.appendChild(board);
      frame.appendChild(tokens);
      if (map.id === 'volcano' && level === 'over') {
        const emblem = document.createElement('div');
        emblem.className = 'emblem';
        emblem.innerHTML = VOLCANO;
        emblem.title = 'Volcano';
        frame.appendChild(emblem);
      }
      colWrap.appendChild(frame);
      dom.boardsMount.appendChild(colWrap);
      tokenLayers.set(level, tokens);
    });

    document.querySelectorAll('[data-reserve]').forEach(el => {
      el.classList.toggle('hidden', !map.teams.includes(el.dataset.reserve));
    });
    dom.mapChip.textContent = map.name;
    dom.mapChip.classList.toggle('hidden', !map.name);
  }

  function flagOwner(map, col, row) {
    if (!map.flags) return 'south';
    for (const team of Object.keys(map.flags)) {
      const f = map.flags[team];
      if (f[0] === col && f[1] === row) return team;
    }
    return 'south';
  }

  function clearSquareHighlights() {
    squareEls.forEach(el => el.classList.remove('reachable', 'attack-range', 'fight-target', 'placement-legal'));
  }

  function renderMini(map, host) {
    host.innerHTML = '';
    const rowOrder = [];
    for (let r = 1; r <= map.rows; r++) rowOrder.push(r);
    if (map.rowOrigin !== 'top') rowOrder.reverse();
    map.levels.forEach(level => {
      const col = document.createElement('div');
      col.className = 'mini-col';
      if (map.levels.length > 1) {
        const cap = document.createElement('div');
        cap.className = 'mini-caption';
        cap.textContent = map.levelNames[level] || '';
        col.appendChild(cap);
      }
      const grid = document.createElement('div');
      grid.className = 'mini-board' + (map.cols > 8 ? ' wide' : '');
      grid.style.gridTemplateColumns = 'repeat(' + map.cols + ', 1fr)';
      rowOrder.forEach(row => {
        for (let c = 1; c <= map.cols; c++) {
          const kind = E.squareKind(map, c, row, level);
          const cell = document.createElement('div');
          cell.className = 'mini-cell ' + kind + ((kind === 'default' && (c + row) % 2 === 0) ? ' alt' : '');
          const w = E.wallsAround(map, c, row);
          const shadows = [];
          const topIsPlus = map.rowOrigin !== 'top';
          if (w.plus) shadows.push(topIsPlus ? 'inset 0 2px 0 #1a120c' : 'inset 0 -2px 0 #1a120c');
          if (w.minus) shadows.push(topIsPlus ? 'inset 0 -2px 0 #1a120c' : 'inset 0 2px 0 #1a120c');
          if (w.east) shadows.push('inset -2px 0 0 #1a120c');
          if (w.west) shadows.push('inset 2px 0 0 #1a120c');
          if (shadows.length) cell.style.boxShadow = shadows.join(', ');
          grid.appendChild(cell);
        }
      });
      col.appendChild(grid);
      host.appendChild(col);
    });
  }

  // ---------------- game state ----------------
  let state = null;
  let history = [];
  let gameMode = 'human';
  let voteStep = 0;
  let votes = [null, null];
  let setupQueue = [];
  let tokenEls = new Map();
  let rollOffDice = new Map();
  let animatingRemoval = new Set();
  const ui = {
    mode: 'idle',
    busy: false,
    selectedPieceId: null,
    reachable: [],
    pendingRescue: null,
    onPlacementPick: null,
    onJailPick: null,
    setupSelectedId: null,
    setupTeam: null,
    onShieldPick: null,
    shotInfo: null,
  };

  function getPiece(id) { return state.pieces.find(p => p.id === id); }
  function cloneState(s) { return JSON.parse(JSON.stringify(s)); }
  function isCpu(team) { return !!(state.cpuTeams && state.cpuTeams.includes(team)); }

  function setBusy(b) {
    ui.busy = b;
    updateUndoButton();
  }
  function updateUndoButton() {
    dom.undoBtn.disabled = ui.busy || history.length === 0;
  }

  // ---------------- tokens ----------------
  function getOrCreateTokenEl(piece) {
    let el = tokenEls.get(piece.id);
    const layer = tokenLayers.get(piece.level || 'over') || tokenLayers.get('over');
    if (!el) {
      el = document.createElement('div');
      el.className = 'token';
      el.dataset.pieceId = piece.id;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onTokenClick(piece.id);
      });
      tokenEls.set(piece.id, el);
    }
    if (el.dataset.team !== piece.team || el.dataset.type !== piece.type) {
      el.innerHTML = ART.pieceSVG(piece.type, piece.team);
      el.dataset.team = piece.team;
      el.dataset.type = piece.type;
    }
    if (layer && el.parentElement !== layer) layer.appendChild(el);
    const rect = squareRect(piece.col, piece.row);
    el.style.width = rect.width;
    el.style.height = rect.height;
    return el;
  }

  function syncTokens() {
    state.pieces.forEach(piece => {
      if (piece.location === 'board' || piece.location === 'jail') {
        if (animatingRemoval.has(piece.id)) return;
        const el = getOrCreateTokenEl(piece);
        const rect = squareRect(piece.col, piece.row);
        el.style.left = rect.left;
        el.style.top = rect.top;
    el.classList.toggle('selected', piece.id === ui.selectedPieceId);
    el.classList.toggle('shot-target', !!(ui.shotInfo && ui.shotInfo.targets.some(t => t.enemy && t.enemy.id === piece.id)));
    el.classList.toggle('forced-flag',
      !!(state.pendingForcedFight && state.pendingForcedFight.forcedPieceId === piece.id));
    el.classList.toggle('aura', !!(X && X.receivesAura(state, piece)));
    el.classList.toggle('immortal', piece.type === 'magic-woman');
    el.classList.toggle('entrenched', !!(X && piece.location === 'board' && X.isTrenchAt(state, piece.col, piece.row, piece.level)));
    el.querySelectorAll('.piece-badge').forEach(n => n.remove());
    if (piece.type === 'archer' && (piece.bulletsRemaining || 0) > 0) {
      const b = document.createElement('span');
      b.className = 'piece-badge bullets';
      b.textContent = String(piece.bulletsRemaining);
      b.title = piece.bulletsRemaining + ' arrow' + (piece.bulletsRemaining === 1 ? '' : 's') + ' left';
      el.appendChild(b);
    }
    if (piece.shield && piece.shield.turnsRemaining > 0) {
      const b = document.createElement('span');
      b.className = 'piece-badge shield';
      b.textContent = 'S' + piece.shield.turnsRemaining;
      b.title = 'Shielded for ' + piece.shield.turnsRemaining + ' more turn' + (piece.shield.turnsRemaining === 1 ? '' : 's');
      el.appendChild(b);
    }
    if (piece.type === 'magic-woman') {
      const b = document.createElement('span');
      b.className = 'piece-badge immortal';
      b.textContent = 'Immortal';
      b.title = 'Immortal — cannot be attacked, shot, or captured';
      el.appendChild(b);
      el.title = 'Immortal — cannot be attacked, shot, or captured';
    } else if (X && piece.location === 'board' && X.isTrenchAt(state, piece.col, piece.row, piece.level)) {
      el.title = 'Unattackable while standing in the trench';
    } else {
      el.removeAttribute('title');
    }
      } else if (!animatingRemoval.has(piece.id)) {
        const el = tokenEls.get(piece.id);
        if (el) { el.remove(); tokenEls.delete(piece.id); }
      }
    });
    syncReservePanels();
    refreshTrenchMarks();
    refreshBuffHud();
  }

  function refreshTrenchMarks() {
    if (!dom.boardsMount) return;
    dom.boardsMount.querySelectorAll('.square.trench').forEach(el => {
      el.classList.remove('trench');
      if (el.dataset.trenchTitle) {
        el.removeAttribute('title');
        delete el.dataset.trenchTitle;
      }
      const tag = el.querySelector('.trench-tag');
      if (tag) tag.remove();
    });
    if (!state || !state.trenches) return;
    state.trenches.forEach(t => {
      const el = squareEls.get(sqKey(t.level || 'over', t.col, t.row));
      if (!el) return;
      el.classList.add('trench');
      el.dataset.trenchTitle = '1';
      el.title = 'Trench — occupants are unattackable. Non-VIP pieces may enter. Stay at most 3 turns. VIPs cannot enter.';
      if (!el.querySelector('.trench-tag')) {
        const tag = document.createElement('span');
        tag.className = 'trench-tag';
        tag.textContent = 'Safe';
        el.appendChild(tag);
      }
    });
  }

  function refreshBuffHud() {
    if (!dom.buffLine) return;
    const horns = (state && state.warHorns) || [];
    if (!horns.length || !state || !state.pieces) {
      dom.buffLine.textContent = '';
      dom.buffLine.classList.add('hidden');
      return;
    }
    dom.buffLine.classList.remove('hidden');
    dom.buffLine.textContent = horns.map(w => (TEAM_NAMES[w.team] || w.team) + ' War Horn +1 move').join(' · ');
  }

  function renderExtChip() {
    if (!dom.extChip) return;
    if (!state || !state.matchLive) {
      dom.extChip.classList.add('hidden');
      return;
    }
    dom.extChip.classList.remove('hidden');
    const on = !!state.extensionsEnabled;
    dom.extChip.textContent = on ? 'Extensions on' : 'Extensions off';
    dom.extChip.classList.toggle('on', on);
    dom.extChip.classList.toggle('off', !on);
  }

  function syncReservePanels() {
    Object.keys(RESERVE_LISTS).forEach(team => {
      const list = RESERVE_LISTS[team];
      if (!list) return;
      list.innerHTML = '';
      (state.reserve[team] || []).forEach(id => {
        const p = getPiece(id);
        if (!p) return;
        const mini = document.createElement('div');
        mini.className = 'mini-token';
        mini.title = capitalize(p.type);
        mini.innerHTML = ART.pieceSVG(p.type, p.team);
        list.appendChild(mini);
      });
    });
  }

  function cancelSlide(el) {
    if (!el) return;
    el._slideGen = (el._slideGen || 0) + 1;
    if (el._onSlideEnd) {
      el.removeEventListener('transitionend', el._onSlideEnd);
      el._onSlideEnd = null;
    }
    el.classList.remove('sliding');
    el.style.transform = '';
  }

  // Move the token to rect. left/top update immediately; the motion is a
  // transform so the drop-shadow is not stretched into a trail.
  function slideToken(el, rect, layer) {
    // A level change reparents first, then slides inside the destination
    // board. Carrying the old screen position across would fly over the gap.
    if (layer && el.parentElement !== layer) {
      cancelSlide(el);
      el.style.transform = 'none';
      layer.appendChild(el);
    }
    const visual = el.getBoundingClientRect();
    cancelSlide(el);
    el.style.transform = 'none';
    if (rect.width) el.style.width = rect.width;
    if (rect.height) el.style.height = rect.height;
    el.style.left = rect.left;
    el.style.top = rect.top;
    const dest = el.getBoundingClientRect();
    const dx = visual.left - dest.left;
    const dy = visual.top - dest.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
      el.style.transform = '';
      return;
    }
    const gen = el._slideGen;
    el.style.transform = 'translate(' + dx.toFixed(2) + 'px, ' + dy.toFixed(2) + 'px)';
    el.getBoundingClientRect();
    el.classList.add('sliding');
    el.getBoundingClientRect();
    el.style.transform = 'translate(0px, 0px)';
    const onEnd = (ev) => {
      if (ev.target !== el || ev.propertyName !== 'transform' || el._slideGen !== gen) return;
      el.removeEventListener('transitionend', onEnd);
      el._onSlideEnd = null;
      el.classList.remove('sliding');
      el.style.transform = '';
    };
    el._onSlideEnd = onEnd;
    el.addEventListener('transitionend', onEnd);
  }

  async function animateStep(piece, step) {
    const lv = step.level || piece.level || 'over';
    let el = tokenEls.get(piece.id);
    if (!el) {
      piece.level = lv;
      el = getOrCreateTokenEl(piece);
    }
    const layer = tokenLayers.get(lv);
    const rect = squareRect(step.col, step.row);
    if (!el.style.left || !el.style.top) {
      if (layer && el.parentElement !== layer) layer.appendChild(el);
      el.style.width = rect.width;
      el.style.height = rect.height;
      el.style.left = rect.left;
      el.style.top = rect.top;
    } else {
      slideToken(el, rect, layer);
    }
    await delay(step.transit ? 160 : 280);
  }

  function renderTurnIndicator() {
    if (!state || state.phase !== 'playing') { dom.turnIndicator.textContent = ''; dom.turnIndicator.className = 'turn-indicator'; return; }
    dom.turnIndicator.textContent = teamLabel(state.turn) + "'s turn";
    dom.turnIndicator.className = 'turn-indicator ' + state.turn;
  }

  function showHandoff(title, text, onContinue) {
    dom.handoffTitle.textContent = title;
    dom.handoffText.textContent = text;
    dom.handoffOverlay.classList.remove('hidden');
    const handler = () => {
      dom.handoffOverlay.classList.add('hidden');
      dom.handoffBtn.removeEventListener('click', handler);
      onContinue();
    };
    dom.handoffBtn.addEventListener('click', handler);
  }

  function winBlurb() {
    switch (state.winReason) {
      case 'flag': return 'A piece stood next to the enemy flag.';
      case 'lava': return 'The VIP stepped into the lava.';
      case 'volcano': return 'The VIP was destroyed by an eruption.';
      case 'last-standing': return 'Every other player has been eliminated.';
      default: return 'The opposing VIP was captured.';
    }
  }

  function showGameOver() {
    dom.gameOverTitle.textContent = teamLabel(state.winner) + ' Wins!';
    dom.gameOverText.textContent = winBlurb();
    dom.gameOverOverlay.classList.remove('hidden');
    setBusy(false);
  }

  // ---------------- voting ----------------
  function showVote() {
    voteStep = 0;
    votes = [null, null];
    dom.modeSelectPanel.classList.add('hidden');
    dom.setupPanel.classList.add('hidden');
    dom.rollOffPanel.classList.add('hidden');
    dom.playPanel.classList.add('hidden');
    dom.sidePanel.classList.add('hidden');
    dom.boardWrap.classList.add('hidden');
    dom.voteStage.classList.remove('hidden');
    dom.voteResultOverlay.classList.add('hidden');
    dom.extStage.classList.add('hidden');
    dom.extBlockedOverlay.classList.add('hidden');
    dom.extResultOverlay.classList.add('hidden');
    renderVote();
    dom.statusLine.textContent = 'Vote for a map.';
    dom.mapChip.textContent = '';
  }

  function renderVote() {
    const who = voterName(voteStep);
    dom.voteTitle.textContent = who + ' — choose a map';
    dom.voteHint.textContent = voteStep === 0
      ? 'Pick the board you want. The other player votes next. Matching votes win; otherwise a coin flip decides.'
      : 'Player 2, pick a map. You are not shown Player 1’s vote yet.';
    dom.voteGrid.innerHTML = '';
    E.MAPS.forEach(map => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vote-card';
      btn.dataset.mapId = map.id;
      const preview = document.createElement('div');
      preview.className = 'mini-row';
      renderMini(map, preview);
      const title = document.createElement('h3');
      title.textContent = map.name;
      const blurb = document.createElement('p');
      blurb.className = 'blurb';
      blurb.textContent = map.blurb;
      const list = document.createElement('ul');
      map.bullets.forEach(text => {
        const li = document.createElement('li');
        li.textContent = text;
        list.appendChild(li);
      });
      btn.appendChild(preview);
      btn.appendChild(title);
      btn.appendChild(blurb);
      btn.appendChild(list);
      btn.addEventListener('click', () => castVote(map.id));
      dom.voteGrid.appendChild(btn);
    });
  }

  function castVote(mapId) {
    votes[voteStep] = mapId;
    if (voteStep === 0 && gameMode === 'human') {
      showHandoff('Pass the device to Player 2',
        'Player 1 has voted. Hand the device over so Player 2 can vote without seeing that choice.',
        () => { voteStep = 1; renderVote(); });
      return;
    }
    if (voteStep === 0 && gameMode === 'bot') {
      votes[1] = E.cpuMapVote(Math.random());
    }
    const result = E.resolveMapVote(votes[0], votes[1], Math.random());
    showVoteResult(result);
  }

  function showVoteResult(result) {
    const name = id => E.mapById(id).name;
    dom.voteResultCards.innerHTML = '';
    result.votes.forEach((id, i) => {
      const pill = document.createElement('div');
      pill.className = 'vote-pill' + (id === result.mapId ? ' winner' : '');
      const who = document.createElement('div');
      who.className = 'who';
      who.textContent = voterName(i);
      const what = document.createElement('div');
      what.className = 'what';
      what.textContent = name(id);
      pill.appendChild(who);
      pill.appendChild(what);
      if (id === result.mapId) {
        const won = document.createElement('div');
        won.className = 'won';
        won.textContent = result.decidedBy === 'agreement' ? 'Agreed' : 'Coin flip';
        pill.appendChild(won);
      }
      dom.voteResultCards.appendChild(pill);
    });
    if (result.decidedBy === 'agreement') {
      dom.voteResultTitle.textContent = name(result.mapId) + ' it is';
      dom.voteResultText.textContent = 'Both votes are ' + name(result.mapId) + '. That map is set.';
    } else {
      dom.voteResultTitle.textContent = name(result.mapId) + ' won the flip';
      dom.voteResultText.textContent = voterName(0) + ' voted ' + name(result.votes[0]) + '. '
        + voterName(1) + ' voted ' + name(result.votes[1]) + '. '
        + 'The coin flip chose ' + name(result.mapId) + '.';
    }
    if (result.mapId === 'four') {
      dom.voteResultText.textContent += ' Two CPU players join, making this a four-player match.';
    }
    dom.voteResultOverlay.classList.remove('hidden');
    dom.voteGoBtn.onclick = () => {
      dom.voteResultOverlay.classList.add('hidden');
      afterMapChosen(result.mapId);
    };
  }

  // ---------------- extensions vote (after the map is chosen) ----------------
  let pendingMapId = null;
  let extensionsOn = false;
  let extensionVotes = [null, null];
  let extensionStep = 0;
  let extensionPicks = {};
  let pendingPicks = {};
  let claimedPieces = {};
  let humanQueue = [];
  let lastHumanAtDevice = null;
  let lastRound = null;
  let extensionBanner = '';
  let tieBreakLog = [];

  function seatName(team) {
    const cpus = pendingMapId ? E.cpuTeamsFor(pendingMapId, gameMode) : [];
    if (cpus.includes(team)) {
      if (team === 'north') return 'CPU';
      return (TEAM_NAMES[team] || team) + ' (CPU)';
    }
    if (team === 'south') return 'Player 1';
    if (team === 'north') return 'Player 2';
    return TEAM_NAMES[team] || team;
  }

  function afterMapChosen(mapId) {
    pendingMapId = mapId;
    extensionsOn = false;
    extensionPicks = {};
    clearExtensionDraft();
    const info = E.extensionAvailability(mapId);
    dom.voteStage.classList.add('hidden');
    if (!info.allowed) {
      const noun = info.min === 1 ? 'piece' : 'pieces';
      dom.extBlockedText.textContent = 'Extensions unavailable on this map — back row only fits ' + info.min + ' ' + noun + '.';
      dom.extBlockedOverlay.classList.remove('hidden');
      dom.extBlockedBtn.onclick = () => {
        dom.extBlockedOverlay.classList.add('hidden');
        beginMatch(mapId);
      };
      dom.statusLine.textContent = 'Extensions unavailable on this map.';
      return;
    }
    showExtVote();
  }

  function showExtVote() {
    extensionStep = 0;
    extensionVotes = [null, null];
    dom.extStage.classList.remove('hidden');
    dom.sidePanel.classList.add('hidden');
    dom.boardWrap.classList.add('hidden');
    dom.extResultOverlay.classList.add('hidden');
    renderExtVote();
    dom.statusLine.textContent = 'Vote on extensions.';
  }

  function renderExtVote() {
    const who = voterName(extensionStep);
    dom.extTitle.textContent = who + ' — play with Extensions?';
    dom.extHint.textContent = extensionStep === 0
      ? 'Extensions add a sixth piece. Both players must vote Yes or they stay off. The other side votes next, in private.'
      : 'Player 2, vote Yes or No. You are not shown Player 1’s vote yet. Extensions turn on only if you both vote Yes.';
    hideExtensionBanner();
    dom.extChoices.innerHTML = '';
    [['yes', 'Yes', 'Each player will choose a different extension piece.'], ['no', 'No', 'Standard pieces only.']].forEach(([id, label, sub]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary mode-choice-btn ext-vote-btn';
      btn.dataset.extVote = id;
      btn.innerHTML = label + '<span class="mode-choice-sub">' + sub + '</span>';
      btn.addEventListener('click', () => castExtVote(id === 'yes'));
      dom.extChoices.appendChild(btn);
    });
  }

  function castExtVote(yes) {
    extensionVotes[extensionStep] = yes;
    if (extensionStep === 0 && gameMode === 'human') {
      showHandoff('Pass the device to Player 2',
        'Player 1 has voted on Extensions. Hand the device over so Player 2 can vote without seeing that choice.',
        () => { extensionStep = 1; renderExtVote(); });
      return;
    }
    if (extensionStep === 0 && gameMode === 'bot') {
      extensionVotes[1] = E.cpuExtensionsVote(Math.random());
    }
    showExtResult(E.resolveExtensionsVote(extensionVotes[0], extensionVotes[1]));
  }

  function showExtResult(result) {
    extensionsOn = result.extensionsEnabled;
    dom.extResultCards.innerHTML = '';
    result.votes.forEach((yes, i) => {
      const pill = document.createElement('div');
      pill.className = 'vote-pill' + (yes ? ' winner' : '');
      const who = document.createElement('div');
      who.className = 'who';
      who.textContent = voterName(i);
      const what = document.createElement('div');
      what.className = 'what';
      what.textContent = yes ? 'Yes' : 'No';
      pill.appendChild(who);
      pill.appendChild(what);
      dom.extResultCards.appendChild(pill);
    });
    dom.extResultTitle.textContent = result.extensionsEnabled ? 'Extensions ON' : 'Extensions OFF';
    const v0 = result.votes[0] ? 'Yes' : 'No';
    const v1 = result.votes[1] ? 'Yes' : 'No';
    dom.extResultText.textContent = voterName(0) + ' voted ' + v0 + '. ' + voterName(1) + ' voted ' + v1 + '. '
      + (result.extensionsEnabled
        ? 'Both voted Yes, so Extensions are ON for this game.'
        : 'Extensions are OFF for this game. Both players have to vote Yes.');
    dom.extResultOverlay.classList.remove('hidden');
    dom.extGoBtn.textContent = result.extensionsEnabled ? 'Choose pieces' : 'Set up pieces';
    dom.extGoBtn.onclick = () => {
      dom.extResultOverlay.classList.add('hidden');
      if (result.extensionsEnabled) startExtensionPicks();
      else beginMatch(pendingMapId);
    };
  }

  function clearExtensionDraft() {
    pendingPicks = {};
    claimedPieces = {};
    humanQueue = [];
    lastHumanAtDevice = null;
    lastRound = null;
    extensionBanner = '';
    tieBreakLog = [];
    hideExtensionBanner();
  }

  function hideExtensionBanner() {
    if (!dom.extBanner) return;
    dom.extBanner.textContent = '';
    dom.extBanner.classList.add('hidden');
  }

  function showExtensionBanner(text) {
    if (!dom.extBanner) return;
    if (!text) {
      hideExtensionBanner();
      return;
    }
    dom.extBanner.textContent = text;
    dom.extBanner.classList.remove('hidden');
    dom.statusLine.textContent = text;
  }

  function startExtensionPicks() {
    const map = E.mapById(pendingMapId);
    extensionPicks = {};
    clearExtensionDraft();
    beginPickRound(map.teams.slice());
  }

  // Everyone in this round chooses from the same open list. CPU choices
  // stay hidden until the round is resolved, so a human can collide with
  // them. Claimed pieces from earlier tie-breaks are already closed.
  function beginPickRound(teamsThisRound) {
    pendingPicks = {};
    const cpus = E.cpuTeamsFor(pendingMapId, gameMode);
    const available = E.unclaimedExtensionIds(claimedPieces);
    teamsThisRound.forEach(team => {
      if (cpus.includes(team)) pendingPicks[team] = E.cpuExtensionPickFrom(available, Math.random);
    });
    humanQueue = teamsThisRound.filter(t => !cpus.includes(t));
    if (!humanQueue.length) {
      finishPickRound();
      return;
    }
    promptNextHuman();
  }

  function promptNextHuman() {
    if (!humanQueue.length) {
      finishPickRound();
      return;
    }
    const team = humanQueue[0];
    if (gameMode === 'human' && lastHumanAtDevice && lastHumanAtDevice !== team) {
      const text = extensionBanner
        ? seatName(team) + ' must choose a different extension. ' + extensionBanner
        : seatName(team) + ' will choose an extension piece in private.';
      showHandoff('Pass the device', text, () => renderExtensionPick(team));
      return;
    }
    renderExtensionPick(team);
  }

  function personalRepickHint(team) {
    const collisions = (lastRound && lastRound.collisions) || [];
    const mine = collisions.find(c => c.losers.indexOf(team) >= 0);
    if (!mine) return 'Choose one of the pieces still open. Taken pieces are marked and cannot be selected.';
    const piece = E.extensionById(mine.piece);
    const label = piece ? piece.name : mine.piece;
    return seatName(mine.winner) + ' won the tie-break for ' + label + '. Choose one of the pieces still open. Taken pieces are marked and cannot be selected.';
  }

  function renderExtensionPick(team) {
    const repick = !!extensionBanner;
    dom.extStage.classList.remove('hidden');
    dom.extResultOverlay.classList.add('hidden');
    dom.extTitle.textContent = seatName(team) + (repick ? ' — choose a different extension' : ' — choose one extension');
    dom.extHint.textContent = repick
      ? personalRepickHint(team)
      : 'This piece joins your five starters (six on the back row). Each extension goes to only one player. Choices stay hidden until everyone has picked, including a CPU. A shared choice is broken at random.';
    showExtensionBanner(extensionBanner);
    if (!repick) dom.statusLine.textContent = seatName(team) + ' is choosing an extension.';
    dom.extChoices.innerHTML = '';
    E.EXTENSIONS.forEach(ext => {
      const owner = claimedPieces[ext.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ext-card' + (owner ? ' taken' : '');
      btn.dataset.extId = ext.id;
      if (owner) {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
      }
      const title = document.createElement('h3');
      title.textContent = ext.name;
      btn.appendChild(title);
      if (owner) {
        const tag = document.createElement('p');
        tag.className = 'taken-tag';
        tag.textContent = 'Taken — ' + seatName(owner);
        btn.appendChild(tag);
      }
      const blurb = document.createElement('p');
      blurb.className = 'blurb';
      blurb.textContent = ext.blurb;
      const list = document.createElement('ul');
      ext.bullets.forEach(text => {
        const li = document.createElement('li');
        li.textContent = text;
        list.appendChild(li);
      });
      btn.appendChild(blurb);
      btn.appendChild(list);
      btn.addEventListener('click', () => {
        if (owner || claimedPieces[ext.id]) return;
        pendingPicks[team] = ext.id;
        lastHumanAtDevice = team;
        humanQueue.shift();
        promptNextHuman();
      });
      dom.extChoices.appendChild(btn);
    });
  }

  function finishPickRound() {
    const map = E.mapById(pendingMapId);
    const round = E.resolveExtensionRound(pendingPicks, Math.random, {
      teams: map.teams,
      priorClaimed: claimedPieces,
    });
    lastRound = round;
    Object.keys(round.kept).forEach(team => { extensionPicks[team] = round.kept[team]; });
    claimedPieces = round.claimed;
    if (round.collisions.length) {
      extensionBanner = E.describeExtensionTieBreak(round, seatName);
      tieBreakLog.push(extensionBanner);
      showExtensionBanner(extensionBanner);
    }
    if (!round.needsRepick.length) {
      showPickSummary();
      return;
    }
    // Losers choose again. CPU losers draw immediately inside the next
    // round; human losers see who won and which pieces are still open.
    beginPickRound(round.needsRepick.slice());
  }

  function showPickSummary() {
    hideExtensionBanner();
    const map = E.mapById(pendingMapId);
    dom.extResultCards.innerHTML = '';
    map.teams.forEach(team => {
      const pill = document.createElement('div');
      pill.className = 'vote-pill winner';
      const who = document.createElement('div');
      who.className = 'who';
      who.textContent = seatName(team);
      const what = document.createElement('div');
      what.className = 'what';
      const picked = E.extensionById(extensionPicks[team]);
      what.textContent = picked ? picked.name : '—';
      pill.appendChild(who);
      pill.appendChild(what);
      dom.extResultCards.appendChild(pill);
    });
    const lineup = 'Each player brings one extension. Place all six pieces on your back row.';
    dom.extResultTitle.textContent = tieBreakLog.length ? 'Tie-break settled' : 'Pieces chosen';
    dom.extResultText.textContent = tieBreakLog.length ? tieBreakLog.join(' ') + ' ' + lineup : lineup;
    if (tieBreakLog.length) dom.statusLine.textContent = tieBreakLog[tieBreakLog.length - 1];
    else dom.statusLine.textContent = 'Extension pieces chosen.';
    dom.extGoBtn.textContent = 'Set up pieces';
    dom.extGoBtn.onclick = () => {
      dom.extResultOverlay.classList.add('hidden');
      dom.extStage.classList.add('hidden');
      beginMatch(pendingMapId);
    };
    dom.extResultOverlay.classList.remove('hidden');
  }

  // ---------------- setup ----------------
  function beginMatch(mapId) {
    history = [];
    animatingRemoval.clear();
    tokenEls.forEach(el => el.remove());
    tokenEls.clear();
    dom.logPanel.innerHTML = '';
    state = E.createMatch(mapId, gameMode, {
      extensionsEnabled: extensionsOn,
      picks: extensionPicks,
    });
    state.matchLive = true;
    if (Bot.resetMemory) Bot.resetMemory();
    dom.voteStage.classList.add('hidden');
    dom.extStage.classList.add('hidden');
    dom.sidePanel.classList.remove('hidden');
    dom.boardWrap.classList.remove('hidden');
    buildBoard();
    syncTokens();
    updateUndoButton();
    setupQueue = E.mapOf(state).teams.slice();
    renderExtChip();
    const extNote = state.extensionsEnabled
      ? 'Extensions are ON. Each side has six pieces.'
      : 'Extensions are OFF.';
    log(extNote, true);
    tieBreakLog.forEach(line => log(line, true));
    const note = mapId === 'four'
      ? 'Four-player match. ' + (gameMode === 'bot' ? 'You are Red (South); three CPUs join.' : 'Red and Blue are human; Green and Purple are CPUs.')
      : E.mapById(mapId).name + ' selected.';
    log(note, true);
    advanceSetup();
  }

  function advanceSetup() {
    const team = setupQueue.shift();
    if (!team) { startRollOff(); return; }
    if (isCpu(team)) {
      dom.setupPanel.classList.add('hidden');
      botSetupPlace(team).then(() => advanceSetup());
      return;
    }
    const humansBefore = E.mapOf(state).teams.filter(t => !isCpu(t) && t !== team);
    const someoneAlreadySet = humansBefore.some(t => state.pieces.some(p => p.team === t && p.location === 'board'));
    if (someoneAlreadySet && gameMode === 'human') {
      showHandoff('Pass the device to ' + teamLabel(team),
        teamLabel(team) + ' will arrange their pieces in private.',
        () => startSetup(team));
    } else {
      startSetup(team);
    }
  }

  function startSetup(team) {
    state.phase = 'setup-' + team;
    ui.mode = 'setup';
    ui.setupTeam = team;
    ui.setupSelectedId = null;
    dom.setupPanel.classList.remove('hidden');
    dom.rollOffPanel.classList.add('hidden');
    dom.playPanel.classList.add('hidden');
    dom.modeSelectPanel.classList.add('hidden');
    dom.setupTitle.textContent = teamLabel(team) + ' Setup';
    const edge = E.mapOf(state).home[team].row ? 'home row' : 'home column';
    const squad = state.pieces.filter(p => p.team === team).length;
    dom.statusLine.textContent = teamLabel(team) + ' — arrange your ' + squad + ' pieces on your ' + edge + '.';
    if (dom.setupHint) {
      dom.setupHint.textContent = 'Place all ' + squad + ' pieces on your ' + edge + '. Click a piece below, then click a highlighted square.';
    }
    clearSquareHighlights();
    renderSetupTray();
    refreshHomeHighlight();
    updateConfirmSetupState();
  }

  function renderSetupTray() {
    dom.setupTray.innerHTML = '';
    state.pieces.filter(p => p.team === ui.setupTeam && p.location === 'unplaced').forEach(p => {
      const item = document.createElement('div');
      item.className = 'tray-item' + (p.id === ui.setupSelectedId ? ' selected' : '');
      item.innerHTML = ART.pieceSVG(p.type, p.team);
      item.title = pieceName(p.type);
      item.addEventListener('click', () => {
        ui.setupSelectedId = (ui.setupSelectedId === p.id) ? null : p.id;
        renderSetupTray();
        refreshHomeHighlight();
      });
      dom.setupTray.appendChild(item);
    });
  }

  function refreshHomeHighlight() {
    clearSquareHighlights();
    if (!ui.setupSelectedId) return;
    const piece = getPiece(ui.setupSelectedId);
    E.legalSetupSquares(state, ui.setupTeam, piece.type).forEach(sq => {
      const el = squareEls.get(sqKey('over', sq.col, sq.row));
      if (el) el.classList.add('reachable');
    });
  }

  function updateConfirmSetupState() {
    const remaining = state.pieces.filter(p => p.team === ui.setupTeam && p.location === 'unplaced').length;
    dom.confirmSetupBtn.disabled = remaining > 0;
  }

  function handleSetupSquareClick(col, row) {
    if (!ui.setupSelectedId) return;
    const piece = getPiece(ui.setupSelectedId);
    if (!E.isSetupSquareLegal(col, row, ui.setupTeam, state, piece.type)) return;
    if (E.getPieceAt(state, col, row, 'over')) return;
    piece.col = col; piece.row = row; piece.level = 'over'; piece.location = 'board';
    ui.setupSelectedId = null;
    syncTokens();
    renderSetupTray();
    refreshHomeHighlight();
    updateConfirmSetupState();
  }

  function handleSetupTokenClick(piece) {
    if (piece.team !== ui.setupTeam || piece.location !== 'board') return;
    piece.location = 'unplaced'; piece.col = null; piece.row = null;
    syncTokens();
    renderSetupTray();
    refreshHomeHighlight();
    updateConfirmSetupState();
  }

  dom.confirmSetupBtn.addEventListener('click', () => {
    dom.confirmSetupBtn.disabled = true;
    advanceSetup();
  });

  async function botSetupPlace(team) {
    dom.statusLine.textContent = teamLabel(team) + ' is arranging pieces...';
    const plan = Bot.chooseSetupPlacement(state, team);
    const seq = [
      ['sneaker', plan.sneaker],
      ['doctor', plan.doctor],
      ['vip', plan.vip],
      ['normal', plan.normals[0]],
      ['normal', plan.normals[1]],
    ];
    if (plan.extension) seq.push([plan.extensionType, plan.extension]);
    for (const [type, sq] of seq) {
      const p = state.pieces.find(x => x.team === team && x.type === type && x.location === 'unplaced');
      p.col = sq.col; p.row = sq.row; p.level = 'over'; p.location = 'board';
      syncTokens();
      await delay(Math.min(botDelay, 280));
    }
    dom.statusLine.textContent = '';
  }

  // ---------------- roll-off ----------------
  function startRollOff() {
    state.phase = 'roll-first';
    ui.mode = 'roll-off';
    dom.setupPanel.classList.add('hidden');
    dom.rollOffPanel.classList.remove('hidden');
    dom.playPanel.classList.add('hidden');
    dom.statusLine.textContent = 'Roll to see who goes first.';
    dom.rollOffMsg.textContent = '';
    dom.rollOffDice.innerHTML = '';
    rollOffDice = new Map();
    E.mapOf(state).teams.forEach(team => {
      const slot = document.createElement('div');
      slot.className = 'die-slot';
      const label = document.createElement('div');
      label.className = 'die-label';
      label.textContent = TEAM_NAMES[team];
      const die = document.createElement('div');
      die.className = 'die';
      slot.appendChild(label);
      slot.appendChild(die);
      dom.rollOffDice.appendChild(slot);
      renderDieFace(die, 1);
      rollOffDice.set(team, die);
    });
    dom.rollOffBtn.disabled = false;
  }

  dom.rollOffBtn.addEventListener('click', async () => {
    dom.rollOffBtn.disabled = true;
    const rolls = {};
    const teams = E.mapOf(state).teams;
    for (const team of teams) {
      rolls[team] = await rollDieAnimated(rollOffDice.get(team), 700);
    }
    const best = Math.max(...teams.map(t => rolls[t]));
    const leaders = teams.filter(t => rolls[t] === best);
    if (leaders.length !== 1) {
      dom.rollOffMsg.textContent = 'Tie for first (' + leaders.map(t => TEAM_NAMES[t]).join(', ') + '). Roll again.';
      dom.rollOffBtn.disabled = false;
      return;
    }
    const winner = leaders[0];
    dom.rollOffMsg.textContent = teamLabel(winner) + ' rolled highest and goes first.';
    await delay(1200);
    state.turn = winner;
    state.phase = 'playing';
    dom.rollOffPanel.classList.add('hidden');
    dom.playPanel.classList.remove('hidden');
    beginTurn();
  });

  // ---------------- turns ----------------
  function beginTurn() {
    if (X) X.prepareTurn(state, state.turn);
    history.push(cloneState(state));
    updateUndoButton();
    enterTurnState();
  }

  function enterTurnState() {
    ui.selectedPieceId = null;
    ui.reachable = [];
    ui.shotInfo = null;
    ui.moveAllowance = null;
    ui.pendingRescue = null;
    clearSquareHighlights();
    hideAllActionButtons();
    dom.endTurnBtn.textContent = 'End Turn';
    setModBadge(dom.dieMainSlot, 0);
    renderTurnIndicator();
    dom.statusLine.textContent = E.mapOf(state).name;
    syncTokens();
    refreshItemPanel();

    if (state.pendingForcedFight && state.pendingForcedFight.forTeam === state.turn) {
      const pf = state.pendingForcedFight;
      const forced = getPiece(pf.forcedPieceId);
      const standing = getPiece(pf.standingPieceId);
      if (!forced || !standing || forced.location !== 'board' || standing.location !== 'board' || forced.team === standing.team) {
        state.pendingForcedFight = null;
      } else {
        startForcedFight();
        return;
      }
    }

    if (isCpu(state.turn)) {
      runBotTurn();
      return;
    }
    ui.mode = 'select-piece';
    dom.turnHint.textContent = teamLabel(state.turn) + ': choose one of your pieces to move.';
    setBusy(false);
  }

  function hideAllActionButtons() {
    dom.rollMoveBtn.classList.add('hidden');
    dom.fireBtn.classList.add('hidden');
    dom.skipFireBtn.classList.add('hidden');
    dom.stayBtn.classList.add('hidden');
    dom.rescueBtn.classList.add('hidden');
    dom.endTurnBtn.classList.add('hidden');
  }

  function showArcherAttackRange(piece) {
    clearSquareHighlights();
    ui.shotInfo = E.archerTargets(state, piece);
    ui.shotInfo.rays.forEach(ray => {
      ray.squares.forEach(sq => {
        const el = squareEls.get(sqKey(sq.level, sq.col, sq.row));
        if (!el) return;
        el.classList.add('attack-range');
        if (sq.enemyId) el.classList.add('fight-target');
      });
    });
  }

  function deselectPiece() {
    ui.selectedPieceId = null;
    ui.shotInfo = null;
    ui.reachable = [];
    ui.mode = 'select-piece';
    clearSquareHighlights();
    hideAllActionButtons();
    syncTokens();
    dom.turnHint.textContent = teamLabel(state.turn) + ': choose one of your pieces to move.';
  }

  function selectPiece(id) {
    ui.selectedPieceId = id;
    ui.shotInfo = null;
    clearSquareHighlights();
    const piece = getPiece(id);
    if (E.canArcherFire(piece)) {
      const range = E.archerRange(state, piece);
      ui.mode = 'archer-choice';
      showArcherAttackRange(piece);
      syncTokens();
      dom.turnHint.textContent = describePiece(piece) + ' has ' + piece.bulletsRemaining
        + ' arrow' + (piece.bulletsRemaining === 1 ? '' : 's') + ' left (max 1 this turn). '
        + 'Gray squares are within ' + range + ' orthogonal steps'
        + (range === 2 ? ' (trench)' : '') + ' — the path may turn, the same way a piece moves. '
        + 'Click an enemy there to fire, or skip and move.';
      dom.fireBtn.classList.remove('hidden');
      dom.skipFireBtn.classList.remove('hidden');
      dom.rollMoveBtn.classList.add('hidden');
      return;
    }
    syncTokens();
    promptMoveRoll(piece);
  }

  function promptMoveRoll(piece) {
    const spent = piece.type === 'archer' && (piece.bulletsRemaining || 0) === 0;
    dom.turnHint.textContent = spent
      ? describePiece(piece) + ' is out of arrows and moves as a normal piece. Roll to see how far.'
      : 'Selected ' + describePiece(piece) + modifierNote(piece) + '. Roll to see how far it can move.';
    setModBadge(dom.dieMainSlot, E.movementModifier(piece.type, piece, state), 'move');
    dom.fireBtn.classList.add('hidden');
    dom.skipFireBtn.classList.add('hidden');
    dom.rollMoveBtn.classList.remove('hidden');
    ui.mode = 'await-roll';
  }

  dom.fireBtn.addEventListener('click', () => {
    const piece = getPiece(ui.selectedPieceId);
    if (!piece || !E.canArcherFire(piece)) return;
    beginArcherAim(piece);
  });
  dom.skipFireBtn.addEventListener('click', () => {
    const piece = getPiece(ui.selectedPieceId);
    if (!piece) return;
    ui.shotInfo = null;
    clearSquareHighlights();
    syncTokens();
    dom.fireBtn.classList.add('hidden');
    dom.skipFireBtn.classList.add('hidden');
    promptMoveRoll(piece);
  });

  function beginArcherAim(piece) {
    showArcherAttackRange(piece);
    syncTokens();
    ui.mode = 'choose-shot';
    dom.fireBtn.classList.add('hidden');
    dom.skipFireBtn.classList.remove('hidden');
    const range = ui.shotInfo.range;
    dom.turnHint.textContent = ui.shotInfo.targets.length
      ? 'Click a gray square to fire (up to ' + range + ' steps, may turn). One arrow this turn. Misses (1–3) end the turn.'
      : 'No one to shoot. Skip firing and move, or click a gray square to loose the arrow.';
  }

  async function handleShotClick(col, row, level) {
    if (ui.busy) return;
    const piece = getPiece(ui.selectedPieceId);
    if (!piece || !ui.shotInfo) return;
    const lv = level || 'over';
    const ray = ui.shotInfo.rays.find(r => r.squares.some(s => s.col === col && s.row === row && (s.level || 'over') === lv));
    if (!ray) return;
    const sq = ray.squares.find(s => s.col === col && s.row === row && (s.level || 'over') === lv);
    if (ui.mode === 'archer-choice' && !(sq && sq.enemyId)) return;
    setBusy(true);
    ui.shotInfo = null;
    clearSquareHighlights();
    syncTokens();
    dom.fireBtn.classList.add('hidden');
    dom.skipFireBtn.classList.add('hidden');
    ui.mode = 'resolving';
    const enemy = sq.enemyId ? getPiece(sq.enemyId) : (ray.enemy || null);
    const shotResult = await runArcherShot(piece, enemy);
    if (state.phase === 'gameover') { showGameOver(); return; }
    if (!shotResult || !shotResult.ok) {
      await offerEndTurn('That shot cannot be taken.');
      return;
    }
    if (shotResult.turnEnds || piece.location !== 'board') {
      await requestEndTurn();
      return;
    }
    setBusy(false);
    promptMoveRoll(piece);
  }

  async function runArcherShot(archer, enemy) {
    dom.fightAttackerIcon.innerHTML = ART.pieceSVG(archer.type, archer.team);
    dom.fightDefenderIcon.innerHTML = enemy ? ART.pieceSVG(enemy.type, enemy.team) : '';
    dom.fightAttackerRoll.innerHTML = '';
    dom.fightDefenderRoll.innerHTML = '';
    dom.fightResultText.textContent = enemy
      ? describePiece(archer) + ' shoots at ' + describePiece(enemy) + '!'
      : describePiece(archer) + ' looses an arrow.';
    dom.fightOverlay.classList.remove('hidden');
    let aim = null;
    let armor = null;
    if (enemy) {
      const aimEl = document.createElement('div');
      aimEl.className = 'die';
      dom.fightAttackerRoll.appendChild(aimEl);
      aim = await rollDieAnimated(aimEl, botDelay > 200 ? 700 : 40);
      log(describePiece(archer) + ' aim roll: ' + aim + ' (1–3 miss, 4–6 hit).', true);
      if (aim >= 4) {
        dom.fightResultText.textContent = 'Hit! ' + describePiece(enemy) + ' rolls armor (1–2 killed, 3–5 jailed, 6 saved).';
        const armorEl = document.createElement('div');
        armorEl.className = 'die';
        dom.fightDefenderRoll.appendChild(armorEl);
        armor = await rollDieAnimated(armorEl, botDelay > 200 ? 700 : 40);
        log(describePiece(enemy) + ' armor roll: ' + armor + '.', true);
      }
    }
    const outcome = E.resolveArcherShot(state, archer, enemy, aim, armor);
    let msg;
    if (!outcome.ok) msg = 'The shot is not allowed (' + outcome.reason + ').';
    else if (outcome.result === 'miss') msg = 'The arrow misses (rolled ' + outcome.aimDie + '). The turn ends.';
    else if (outcome.result === 'spent') msg = 'The arrow finds no target. ' + describePiece(archer) + ' may still move.';
    else if (outcome.result === 'armor') msg = describePiece(enemy) + '’s armor saves them (rolled ' + outcome.armorDie + ').';
    else if (outcome.result === 'killed') msg = describePiece(enemy) + ' is killed by the arrow (rolled ' + outcome.armorDie + ').';
    else if (outcome.result === 'jail') msg = describePiece(enemy) + ' is ' + (outcome.outcome === 'jail' ? 'sent to jail' : 'sent to the reserve') + ' (rolled ' + outcome.armorDie + ').';
    else msg = 'The arrow is spent.';
    dom.fightResultText.textContent = msg;
    log(msg, true);
    if (enemy && (outcome.result === 'killed' || outcome.outcome === 'vip-captured' || outcome.outcome === 'vip-eliminated')) {
      fadeToken(enemy);
    }
    syncTokens();
    refreshItemPanel();
    await delay(botDelay > 200 ? 400 : 20);
    await settleFightOverlay();
    return outcome;
  }

  function refreshItemPanel() {
    if (!dom.itemPanel) return;
    dom.itemButtons.innerHTML = '';
    const playing = state && state.phase === 'playing' && !isCpu(state.turn);
    const finder = playing && state.pieces.find(p =>
      p.team === state.turn && p.type === 'item-finder' && p.location !== 'dead' && p.location !== 'unplaced');
    if (!finder) {
      dom.itemPanel.classList.add('hidden');
      return;
    }
    dom.itemPanel.classList.remove('hidden');
    const locked = !!finder.itemUsed;
    const used = locked ? X.itemById(finder.itemUsed) : null;
    dom.itemLockNote.textContent = locked
      ? (used ? used.name : 'An item') + ' was used. The other items are locked for the rest of the game.'
      : 'Choose one item. This choice is permanent — the other two can never be used.';
    X.ITEMS.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn';
      btn.textContent = item.name;
      const legal = !locked && X.legalItems(state, finder).indexOf(item.id) >= 0;
      btn.disabled = !legal;
      if (locked) btn.title = 'Already used an item — locked for the rest of the game.';
      else if (item.id === 'shovel' && finder.location !== 'board') btn.title = 'Shovel can only be used on the square the Item Finder is standing on.';
      else btn.title = item.summary;
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        if (item.id === 'shield') {
          dom.turnHint.textContent = 'Click a piece on your team to give them the Shield.';
          ui.mode = 'choose-shield-target';
          ui.onShieldPick = (target) => {
            const res = X.useItem(state, finder.id, 'shield', { targetId: target.id });
            if (!res.ok) {
              dom.turnHint.textContent = 'Shield could not be used.';
              refreshItemPanel();
              return;
            }
            log(describePiece(finder) + ' gives the Shield to ' + describePiece(target) + ' (5 turns). The other items are locked.', true);
            syncTokens();
            refreshItemPanel();
          };
          return;
        }
        const res = X.useItem(state, finder.id, item.id, {});
        if (!res.ok) {
          dom.turnHint.textContent = item.name + ' could not be used.';
          refreshItemPanel();
          return;
        }
        log(describePiece(finder) + ' uses ' + item.name + '. The other items are locked for the game.', true);
        syncTokens();
        refreshItemPanel();
        if (ui.mode === 'choose-shot') beginArcherAim(getPiece(ui.selectedPieceId));
      });
      dom.itemButtons.appendChild(btn);
    });
  }

  dom.rollMoveBtn.addEventListener('click', async () => {
    setBusy(true);
    dom.rollMoveBtn.classList.add('hidden');
    ui.mode = 'resolving';
    const piece = getPiece(ui.selectedPieceId);
    const val = await rollDieAnimated(dom.dieMain);
    const allowance = E.computeAllowance(piece.type, val, piece, state);
    log(describePiece(piece) + ' rolls ' + val + modifierNote(piece) + ' → can move up to ' + allowance + '.');
    if (allowance === 0) {
      await offerEndTurn('No movement possible (rolled ' + val + ').');
      return;
    }
    ui.moveAllowance = allowance;
    showReachable(piece, allowance);
    const mustLeave = X && X.mustLeaveTrench(state, piece);
    if (mustLeave) {
      dom.stayBtn.classList.add('hidden');
      dom.turnHint.textContent = 'You have spent 3 turns in the trench and must leave. Click a highlighted square.';
    } else {
      dom.stayBtn.classList.remove('hidden');
      dom.turnHint.textContent = 'Click a highlighted square to move there (up to ' + allowance + '), or stay in place.';
    }
    ui.mode = 'choose-destination';
    setBusy(false);
  });

  function showReachable(piece, allowance) {
    // Highlights are exactly the legal landings. A ladder arrival is included;
    // squares past that crossing are not, so leftover steps are not offered.
    clearSquareHighlights();
    ui.shotInfo = null;
    const reachable = E.computeReachableSquares(state, piece, allowance);
    ui.reachable = reachable;
    reachable.forEach(sq => {
      const el = squareEls.get(sqKey(sq.level, sq.col, sq.row));
      if (!el) return;
      el.classList.add('reachable');
      const viewer = { type: piece.type, team: piece.team, col: sq.col, row: sq.row, level: sq.level, location: 'board' };
      if (sq.assault || sq.lava || E.adjacentEnemies(state, sq.col, sq.row, piece.team, sq.level, viewer).length > 0) {
        el.classList.add('fight-target');
      }
    });
    return reachable;
  }

  dom.stayBtn.addEventListener('click', () => {
    clearSquareHighlights();
    dom.stayBtn.classList.add('hidden');
    offerEndTurn('No move made this turn.');
  });

  async function handleDestinationClick(col, row, level) {
    const hit = ui.reachable.find(s => s.col === col && s.row === row && (s.level || 'over') === (level || 'over'));
    if (!hit) return;
    setBusy(true);
    clearSquareHighlights();
    dom.stayBtn.classList.add('hidden');
    ui.mode = 'resolving';
    const piece = getPiece(ui.selectedPieceId);
    await finishMove(piece, hit, ui.moveAllowance);
  }

  async function walkPath(piece, path) {
    const map = E.mapOf(state);
    for (const step of path) {
      await animateStep(piece, step);
      piece.col = step.col;
      piece.row = step.row;
      piece.level = step.level || piece.level || 'over';
      syncTokens();
      // One eruption roll covers every orange square in this move.
      // hazardRoll is set only on the first orange step of the path.
      if (step.hazardRoll && E.isVolcano(map, step.col, step.row)) {
        dom.turnHint.textContent = 'The ground shakes under ' + describePiece(piece) + '...';
        setModBadge(dom.dieMainSlot, 0);
        const die = await rollDieAnimated(dom.dieMain, 700);
        const res = E.applyVolcano(state, piece, die);
        if (res.died) {
          log(describePiece(piece) + ' is caught in an eruption (rolled ' + die + ').', true);
          fadeToken(piece);
          syncTokens();
          if (state.phase === 'gameover') { showGameOver(); return 'over'; }
          return 'removed';
        }
        log(describePiece(piece) + ' survives the volcano (rolled ' + die + ').');
      }
      if (step.transit) continue;
      if (E.isLava(map, step.col, step.row)) {
        const res = E.applyLava(state, piece);
        log(describePiece(piece) + ' steps into lava and is ' + (res.outcome === 'vip-captured' ? 'lost' : 'sent to ' + res.outcome) + '.', true);
        syncTokens();
        if (state.phase === 'gameover') { showGameOver(); return 'over'; }
        return 'removed';
      }
    }
    return 'arrived';
  }

  function fadeToken(piece) {
    const el = tokenEls.get(piece.id);
    if (!el) return;
    cancelSlide(el);
    animatingRemoval.add(piece.id);
    el.classList.add('dead-fade');
    setTimeout(() => {
      el.remove();
      tokenEls.delete(piece.id);
      animatingRemoval.delete(piece.id);
    }, 550);
  }

  async function finishMove(piece, hit, allowance) {
    const cap = typeof allowance === 'number' ? allowance : ui.moveAllowance;
    const path = E.findPath(state, piece, hit.col, hit.row, hit.level || piece.level || 'over', cap);
    if (!path) {
      await offerEndTurn('That square can no longer be reached.');
      return;
    }
    const walked = await walkPath(piece, path);
    if (walked === 'over') return;
    if (isCpu(piece.team) && piece.location === 'board' && piece.col != null) Bot.noteVisited(piece);
    if (walked !== 'arrived') { await requestEndTurn(); return; }
    if (hit.assault) await resolveAssault(piece, hit.assault);
    else await resolveArrival(piece);
  }

  async function resolveAssault(piece, assault) {
    const enemy = getPiece(assault.enemyId);
    if (!enemy || enemy.location !== 'board') {
      piece.col = assault.destCol; piece.row = assault.destRow; piece.level = assault.destLevel;
      syncTokens();
      await resolveArrival(piece);
      return;
    }
    log(describePiece(piece) + ' crosses onto ' + describePiece(enemy) + '.', true);
    const outcome = await runFight(piece, enemy);
    if (state.phase === 'gameover') { showGameOver(); return; }
    if (piece.location === 'board' && outcome.winnerSide === 'attacker') {
      state.pendingForcedFight = null;
      piece.col = assault.destCol;
      piece.row = assault.destRow;
      piece.level = assault.destLevel;
      const still = E.adjacentEnemies(state, piece.col, piece.row, piece.team, piece.level, piece);
      if (still.length) {
        state.pendingForcedFight = {
          forcedPieceId: still[0].id,
          standingPieceId: piece.id,
          forTeam: still[0].team,
        };
      }
      syncTokens();
      if (E.flagVictory(state, piece)) {
        E.applyFlagWin(state, piece.team);
        log(describePiece(piece) + ' reaches the enemy flag!', true);
        showGameOver();
        return;
      }
      await checkRescueAndProceed(piece);
    } else {
      await requestEndTurn();
    }
  }

  async function resolveArrival(piece) {
    if (piece.location !== 'board') { await requestEndTurn(); return; }
    const enemies = E.adjacentEnemies(state, piece.col, piece.row, piece.team, piece.level, piece);
    if (enemies.length > 0) {
      let defender;
      if (enemies.length === 1) defender = enemies[0];
      else {
        dom.turnHint.textContent = 'Adjacent to ' + enemies.length + ' enemies — rolling to pick the target...';
        setModBadge(dom.dieMainSlot, 0);
        const die = await rollDieAnimated(dom.dieMain);
        defender = E.selectFightTarget(state, piece.col, piece.row, piece.team, die, piece.level, piece);
        log('Target roll: ' + die + ' → fighting ' + describePiece(defender) + '.');
      }
      const outcome = await runFight(piece, defender);
      if (state.phase === 'gameover') { showGameOver(); return; }
      if (outcome.winnerSide !== 'attacker' || piece.location !== 'board') {
        await requestEndTurn();
        return;
      }
    }
    if (piece.location === 'board' && E.flagVictory(state, piece)) {
      E.applyFlagWin(state, piece.team);
      log(describePiece(piece) + ' reaches the enemy flag!', true);
      showGameOver();
      return;
    }
    await checkRescueAndProceed(piece);
  }

  async function runFight(attacker, defender) {
    dom.fightAttackerIcon.innerHTML = ART.pieceSVG(attacker.type, attacker.team);
    dom.fightDefenderIcon.innerHTML = ART.pieceSVG(defender.type, defender.team);
    dom.fightAttackerRoll.innerHTML = '';
    dom.fightDefenderRoll.innerHTML = '';
    dom.fightResultText.textContent = describePiece(attacker) + ' attacks ' + describePiece(defender) + '!';
    dom.fightOverlay.classList.remove('hidden');
    dom.fightAttackerIcon.classList.add('clash');
    dom.fightDefenderIcon.classList.add('clash');
    await delay(botDelay > 200 ? 400 : 40);
    dom.fightAttackerIcon.classList.remove('clash');
    dom.fightDefenderIcon.classList.remove('clash');

    let scores;
    let guard = 0;
    do {
      dom.fightAttackerRoll.innerHTML = '';
      dom.fightDefenderRoll.innerHTML = '';
      const attackerDieEl = document.createElement('div');
      attackerDieEl.className = 'die';
      dom.fightAttackerRoll.appendChild(attackerDieEl);
      setModBadge(dom.fightAttackerRoll, E.attackModifier(attacker, state, defender), 'atk');
      const dieA = await rollDieAnimated(attackerDieEl, botDelay > 200 ? 700 : 40);

      const defenderDieEl = document.createElement('div');
      defenderDieEl.className = 'die';
      dom.fightDefenderRoll.appendChild(defenderDieEl);
      setModBadge(dom.fightDefenderRoll, E.attackModifier(defender, state, attacker), 'atk');
      const dieB = await rollDieAnimated(defenderDieEl, botDelay > 200 ? 700 : 40);

      scores = E.computeFightScores(attacker, defender, dieA, dieB, state);
      const aMod = scores.attackerMod, dMod = scores.defenderMod;
      dom.fightResultText.textContent =
        describePiece(attacker) + ': ' + dieA + (aMod ? (aMod > 0 ? '+' + aMod : aMod) : '') + ' = ' + scores.attackerScore +
        '  |  ' + describePiece(defender) + ': ' + dieB + (dMod ? (dMod > 0 ? '+' + dMod : dMod) : '') + ' = ' + scores.defenderScore +
        (scores.needsReroll ? '  — draw, rolling again' : (scores.tieBroken ? '  (tie — home side wins)' : ''));
      if (scores.needsReroll) {
        log('Draw on the middle line — the fight is rolled again.');
        await delay(botDelay > 200 ? 700 : 20);
      }
    } while (scores.needsReroll && guard++ < 12);

    await delay(botDelay > 200 ? 600 : 20);
    const loserPreview = scores.winnerSide === 'attacker' ? defender : attacker;
    let shieldDie = null;
    if (X && X.hasActiveShield(loserPreview)) {
      dom.fightResultText.textContent = describePiece(loserPreview) + ' is shielded. Rolling a save (6 is safe)...';
      dom.fightDefenderRoll.innerHTML = '';
      const saveEl = document.createElement('div');
      saveEl.className = 'die';
      dom.fightDefenderRoll.appendChild(saveEl);
      shieldDie = await rollDieAnimated(saveEl, botDelay > 200 ? 700 : 40);
      log(describePiece(loserPreview) + ' shield roll: ' + shieldDie + '.', true);
      if (shieldDie === 6) {
        const saved = {
          loserOutcome: 'shield-save',
          loserId: loserPreview.id,
          winnerSide: scores.winnerSide,
          shieldDie: shieldDie,
        };
        dom.fightResultText.textContent = describePiece(loserPreview) + ' is saved by the shield (rolled 6).';
        log(dom.fightResultText.textContent, true);
        await delay(botDelay > 200 ? 400 : 20);
        await settleFightOverlay();
        syncTokens();
        return saved;
      }
    }
    let deathDie = null;
    if (scores.needsDeathRoll && !(X && X.isUnattackable(state, loserPreview))) {
      dom.fightResultText.textContent = 'Rolling fate for ' + describePiece(defender) + ' (1–3 killed, 4–6 jailed)...';
      dom.fightAttackerRoll.innerHTML = '';
      const fateDieEl = document.createElement('div');
      fateDieEl.className = 'die';
      dom.fightAttackerRoll.appendChild(fateDieEl);
      deathDie = await rollDieAnimated(fateDieEl, botDelay > 200 ? 700 : 40);
    }

    const outcome = E.applyFightOutcome(state, attacker, defender, scores.winnerSide, deathDie);
    log(describePiece(attacker) + ' vs ' + describePiece(defender) + ': ' + scores.winnerSide + ' wins.', true);

    const loser = getPiece(outcome.loserId);
    let resultMsg;
    if (outcome.loserOutcome === 'unattackable') resultMsg = describePiece(loser) + ' cannot be captured.';
    else if (outcome.loserOutcome === 'vip-captured') resultMsg = describePiece(loser) + ' is captured! Game over.';
    else if (outcome.loserOutcome === 'vip-eliminated') resultMsg = describePiece(loser) + ' is eliminated. Their remaining army joins ' + teamLabel(state.pieces.find(p => p.id === (scores.winnerSide === 'attacker' ? attacker.id : defender.id)).team) + '.';
    else if (outcome.loserOutcome === 'killed') resultMsg = describePiece(loser) + ' is killed.';
    else if (outcome.loserOutcome === 'jail') resultMsg = describePiece(loser) + ' is sent to jail.';
    else resultMsg = describePiece(loser) + ' is sent to the reserve (jail full).';
    if (outcome.gameOver && state.winReason === 'last-standing') {
      resultMsg += ' ' + teamLabel(state.winner) + ' is the last player standing.';
    }
    dom.fightResultText.textContent = resultMsg;
    log(resultMsg, outcome.loserOutcome === 'vip-eliminated' || outcome.loserOutcome === 'vip-captured');
    if (outcome.forcedFightSetup) {
      const fp = getPiece(outcome.forcedFightSetup.forcedPieceId);
      if (fp) log(describePiece(fp) + ' remains adjacent and must fight first thing next turn!', true);
    }
    applyLoserVisual(loser, outcome);
    await delay(botDelay > 200 ? 400 : 20);
    await settleFightOverlay();
    syncTokens();
    return outcome;
  }

  function applyLoserVisual(loser, outcome) {
    if (!loser) return;
    if (outcome.loserOutcome === 'unattackable' || outcome.loserOutcome === 'shield-save') return;
    if (outcome.loserOutcome === 'vip-captured' || outcome.loserOutcome === 'vip-eliminated') {
      if (loser.location !== 'board') fadeToken(loser);
      return;
    }
    const el = tokenEls.get(loser.id);
    if (!el) return;
    if (outcome.loserOutcome === 'killed') fadeToken(loser);
    else if (outcome.loserOutcome === 'jail') {
      const rect = squareRect(loser.col, loser.row);
      const layer = tokenLayers.get(loser.level || 'over');
      slideToken(el, rect, layer);
    } else {
      fadeToken(loser);
      setTimeout(syncReservePanels, 550);
    }
  }

  async function checkRescueAndProceed(piece) {
    if (piece.location !== 'board') { await requestEndTurn(); return; }
    const elig = E.jailEligibleForRescue(state, piece);
    if (!elig) {
      await offerEndTurn('Move complete.');
      return;
    }
    if (isCpu(piece.team)) {
      await botRescue(piece, elig);
      return;
    }
    ui.pendingRescue = { piece, jail: elig.jail, occupants: elig.occupants };
    dom.turnHint.textContent = describePiece(piece) + ' is next to the jail holding your captured teammate' +
      (elig.occupants.length > 1 ? 's' : '') + '! Attempt a rescue?';
    dom.rescueBtn.classList.remove('hidden');
    dom.endTurnBtn.classList.remove('hidden');
    ui.mode = 'rescue-decision';
    setBusy(false);
  }

  dom.rescueBtn.addEventListener('click', async () => {
    setBusy(true);
    dom.rescueBtn.classList.add('hidden');
    dom.endTurnBtn.classList.add('hidden');
    const { piece, occupants } = ui.pendingRescue;
    let freed;
    if (occupants.length === 1) freed = occupants[0];
    else {
      dom.turnHint.textContent = 'Click the captured piece you want to rescue.';
      ui.mode = 'choose-rescue-target';
      freed = await new Promise(resolve => { ui.onJailPick = resolve; });
    }
    await performRescueFlow(piece, freed, false);
  });

  async function performRescueFlow(piece, freed, byBot) {
    let die = null;
    let success;
    if (piece.type === 'doctor') {
      success = true;
      dom.turnHint.textContent = 'Doctor rescues automatically — no roll needed.';
      await delay(byBot ? botDelay : 500);
    } else {
      dom.turnHint.textContent = 'Rolling for rescue (' + (piece.type === 'vip' ? '3–6 succeeds' : '5–6 succeeds') + ')...';
      setModBadge(dom.dieMainSlot, 0);
      die = await rollDieAnimated(dom.dieMain, byBot && botDelay < 200 ? 40 : 800);
      success = E.rescueRollSucceeds(piece.type, die);
    }
    log('Rescue attempt by ' + describePiece(piece) + (die ? ' (rolled ' + die + ')' : '') + ': ' + (success ? 'SUCCESS' : 'failed'), success);
    if (success) {
      const rescuerDest = await choosePlacementSquare(piece.team, piece.type, piece.id, byBot);
      piece.col = rescuerDest.col; piece.row = rescuerDest.row; piece.level = rescuerDest.level || 'over';
      syncTokens();
      const freedDest = await choosePlacementSquare(freed.team, freed.type, freed.id, byBot);
      E.performRescue(state, freed, rescuerDest, freedDest);
      syncTokens();
      log(describePiece(freed) + ' is free!', true);
      if (await eruptIfNeeded(piece) === 'over') return;
      if (piece.location === 'board' && E.flagVictory(state, piece)) {
        E.applyFlagWin(state, piece.team); showGameOver(); return;
      }
      if (await eruptIfNeeded(freed) === 'over') return;
      if (freed.location === 'board' && E.flagVictory(state, freed)) {
        E.applyFlagWin(state, freed.team); showGameOver(); return;
      }
    } else {
      dom.turnHint.textContent = 'Rescue failed.';
      await delay(400);
    }
    await requestEndTurn();
  }

  async function eruptIfNeeded(piece) {
    if (!piece || piece.location !== 'board') return 'ok';
    if (!E.isVolcano(E.mapOf(state), piece.col, piece.row)) return 'ok';
    const die = await rollDieAnimated(dom.dieMain, 600);
    const res = E.applyVolcano(state, piece, die);
    if (!res.died) {
      log(describePiece(piece) + ' survives the volcano (rolled ' + die + ').');
      return 'ok';
    }
    log(describePiece(piece) + ' is caught in an eruption (rolled ' + die + ').', true);
    fadeToken(piece);
    syncTokens();
    if (state.phase === 'gameover') { showGameOver(); return 'over'; }
    return 'dead';
  }

  function computeLegalPlacementSquares(team, pieceType, excludeId, level) {
    const map = E.mapOf(state);
    const lv = level || 'over';
    const excluded = excludeId ? getPiece(excludeId) : null;
    const prevLoc = excluded ? excluded.location : null;
    if (excluded) excluded.location = 'placing';
    const legal = [];
    for (let row = 1; row <= map.rows; row++) {
      for (let col = 1; col <= map.cols; col++) {
        if (E.isLegalPlacementSquare(state, team, pieceType, col, row, lv)) legal.push({ col, row, level: lv });
      }
    }
    if (excluded) excluded.location = prevLoc;
    return legal;
  }

  function choosePlacementSquare(team, pieceType, excludeId, byBot) {
    const level = 'over';
    const legal = computeLegalPlacementSquares(team, pieceType, excludeId, level);
    if (byBot) {
      const pick = Bot.choosePlacement(state, team, legal);
      return Promise.resolve(pick || legal[0]);
    }
    clearSquareHighlights();
    legal.forEach(sq => {
      const el = squareEls.get(sqKey(sq.level, sq.col, sq.row));
      if (el) el.classList.add('placement-legal');
    });
    dom.turnHint.textContent = 'Choose a square on your own side.';
    ui.mode = 'awaiting-placement';
    return new Promise(resolve => {
      ui.onPlacementPick = (col, row, lv) => {
        if (!legal.some(s => s.col === col && s.row === row && s.level === (lv || 'over'))) return;
        clearSquareHighlights();
        ui.onPlacementPick = null;
        ui.mode = 'resolving';
        resolve({ col, row, level: lv || 'over' });
      };
    });
  }

  async function botRescue(piece, elig) {
    if (!Bot.shouldAttemptRescue()) { await requestEndTurn(); return; }
    const freed = elig.occupants.length === 1 ? elig.occupants[0] : Bot.chooseRescueTarget(elig.occupants);
    dom.turnHint.textContent = describePiece(piece) + ' attempts to rescue ' + describePiece(freed) + '...';
    await delay(botDelay);
    await performRescueFlow(piece, freed, true);
  }

  async function runBotTurn() {
    setBusy(true);
    ui.mode = 'bot-thinking';
    const team = state.turn;
    const itemChoice = Bot.chooseItemUse(state, team, Math.random());
    if (itemChoice) {
      const used = X.useItem(state, itemChoice.finderId, itemChoice.itemId, { targetId: itemChoice.targetId });
      if (used.ok) {
        const item = X.itemById(itemChoice.itemId);
        log(teamLabel(team) + ' uses ' + (item ? item.name : itemChoice.itemId) + '.', true);
        syncTokens();
        refreshItemPanel();
      }
    }
    dom.turnHint.textContent = teamLabel(team) + ' is choosing a piece...';
    await delay(botDelay);
    const piece = Bot.choosePieceToMove(state, team);
    if (!piece) { await requestEndTurn(); return; }
    ui.selectedPieceId = piece.id;
    syncTokens();
    if (E.canArcherFire(piece)) {
      const info = E.archerTargets(state, piece);
      const shot = Bot.chooseArcherShot(state, piece, info.targets);
      if (shot) {
        dom.turnHint.textContent = 'CPU fires with ' + describePiece(piece) + '.';
        const shotResult = await runArcherShot(piece, shot.enemy);
        if (state.phase === 'gameover') { showGameOver(); return; }
        if (!shotResult || shotResult.turnEnds || piece.location !== 'board') {
          await requestEndTurn();
          return;
        }
      }
    }
    dom.turnHint.textContent = 'CPU selects ' + describePiece(piece) + modifierNote(piece) + '.';
    setModBadge(dom.dieMainSlot, E.movementModifier(piece.type, piece, state), 'move');
    await delay(botDelay);
    const val = await rollDieAnimated(dom.dieMain, botDelay > 200 ? 800 : 40);
    const allowance = E.computeAllowance(piece.type, val, piece, state);
    log(describePiece(piece) + ' rolls ' + val + modifierNote(piece) + ' → can move up to ' + allowance + '.');
    if (allowance === 0) {
      dom.turnHint.textContent = teamLabel(team) + ' rolled ' + val + ' — no movement.';
      await delay(botDelay);
      await requestEndTurn();
      return;
    }
    ui.moveAllowance = allowance;
    const reachable = showReachable(piece, allowance);
    Bot.noteVisited(piece);
    let dest = Bot.chooseDestination(state, piece, reachable, team);
    if (!dest && X && X.mustLeaveTrench(state, piece) && reachable.length) dest = reachable[0];
    if (!dest) {
      clearSquareHighlights();
      dom.turnHint.textContent = describePiece(piece) + ' stays in place.';
      await delay(botDelay);
      await requestEndTurn();
      return;
    }
    dom.turnHint.textContent = 'CPU moves ' + describePiece(piece) + '.';
    await delay(Math.min(botDelay, 300));
    clearSquareHighlights();
    await finishMove(piece, dest, allowance);
  }

  async function startForcedFight() {
    const pf = state.pendingForcedFight;
    const forced = getPiece(pf.forcedPieceId);
    const standing = getPiece(pf.standingPieceId);
    state.pendingForcedFight = null;
    setBusy(true);
    ui.mode = 'resolving';
    dom.turnHint.textContent = describePiece(forced) + ' is forced into an immediate counter-fight!';
    log(describePiece(forced) + ' must fight ' + describePiece(standing) + ' immediately (forced counter-fight).', true);
    await delay(botDelay > 200 ? 400 : 20);
    await runFight(forced, standing);
    if (state.phase === 'gameover') { showGameOver(); return; }
    await requestEndTurn();
  }

  function onTokenClick(pieceId) {
    const piece = getPiece(pieceId);
    if (!piece) return;
    if (ui.mode === 'choose-shield-target') {
      if (piece.team === state.turn && piece.location !== 'dead' && ui.onShieldPick) {
        const pick = ui.onShieldPick;
        ui.onShieldPick = null;
        ui.mode = 'select-piece';
        pick(piece);
      }
      return;
    }
    if (ui.mode === 'setup') handleSetupTokenClick(piece);
    else if (ui.mode === 'select-piece' || ui.mode === 'await-roll' || ui.mode === 'archer-choice' || ui.mode === 'choose-shot') {
      if (isCpu(state.turn) || piece.location !== 'board') return;
      if (piece.team === state.turn) {
        if (piece.id === ui.selectedPieceId && (ui.mode === 'archer-choice' || ui.mode === 'choose-shot')) {
          deselectPiece();
          return;
        }
        selectPiece(pieceId);
        return;
      }
      if ((ui.mode === 'archer-choice' || ui.mode === 'choose-shot') && ui.shotInfo) {
        const target = ui.shotInfo.targets.find(t => t.enemy && t.enemy.id === piece.id);
        if (target) handleShotClick(target.col, target.row, target.level);
      }
    } else if (ui.mode === 'choose-rescue-target') {
      if (piece.location === 'jail' && ui.onJailPick &&
          ui.pendingRescue && ui.pendingRescue.occupants.some(o => o.id === pieceId)) {
        const pick = ui.onJailPick;
        ui.onJailPick = null;
        ui.mode = 'resolving';
        pick(piece);
      }
    }
  }

  dom.boardsMount.addEventListener('click', (e) => {
    const sq = e.target.closest('.square');
    if (!sq) return;
    const col = parseInt(sq.dataset.col, 10);
    const row = parseInt(sq.dataset.row, 10);
    const level = sq.dataset.level || 'over';
    if (ui.mode === 'setup') handleSetupSquareClick(col, row);
    else if (ui.mode === 'choose-shot' || ui.mode === 'archer-choice') handleShotClick(col, row, level);
    else if (ui.mode === 'choose-destination') handleDestinationClick(col, row, level);
    else if (ui.mode === 'awaiting-placement' && ui.onPlacementPick) ui.onPlacementPick(col, row, level);
  });

  dom.endTurnBtn.addEventListener('click', () => {
    if (!E.requiresHumanTurnEnd(state)) return;
    if (ui.mode === 'turn-end-ready' || ui.mode === 'rescue-decision') endTurn();
  });

  function bumpFlow() { flowSerial += 1; }

  function cpuReadBeatMs() {
    return botDelay > 200 ? CPU_READ_BEAT_MS : 0;
  }

  async function pauseSoCpuActionCanBeSeen() {
    const ms = cpuReadBeatMs();
    if (ms > 0) await delay(ms);
  }

  // Humans dismiss a fight by clicking Continue. A CPU fight closes itself
  // after the same readable beat, with no button.
  async function settleFightOverlay() {
    if (state && !E.requiresHumanTurnEnd(state)) {
      dom.fightContinueBtn.classList.add('hidden');
      await pauseSoCpuActionCanBeSeen();
    } else if (botDelay > 200) {
      await waitForContinue(dom.fightContinueBtn);
    }
    dom.fightOverlay.classList.add('hidden');
  }

  // Quiet human turns wait on End Turn. The same moment on a CPU turn
  // passes by itself.
  async function offerEndTurn(hint) {
    if (hint) dom.turnHint.textContent = hint;
    if (!E.requiresHumanTurnEnd(state)) {
      await requestEndTurn();
      return;
    }
    dom.endTurnBtn.textContent = 'End Turn';
    dom.endTurnBtn.classList.remove('hidden');
    ui.mode = 'turn-end-ready';
    setBusy(false);
  }

  function endTurn() {
    bumpFlow();
    ui.selectedPieceId = null;
    ui.reachable = [];
    ui.shotInfo = null;
    ui.moveAllowance = null;
    ui.pendingRescue = null;
    clearSquareHighlights();
    hideAllActionButtons();
    if (X) X.tickEndOfTurn(state, state.turn);
    syncTokens();
    if (state.phase === 'gameover') { showGameOver(); return; }
    state.turn = E.nextTeam(state, state.turn);
    beginTurn();
  }

  async function requestEndTurn() {
    if (!E.requiresHumanTurnEnd(state)) {
      const serial = flowSerial;
      hideAllActionButtons();
      dom.endTurnBtn.textContent = 'End Turn';
      ui.mode = 'bot-turn-end';
      setBusy(true);
      await pauseSoCpuActionCanBeSeen();
      if (serial !== flowSerial) return;
      if (!state || state.phase === 'gameover') return;
      if (E.requiresHumanTurnEnd(state)) return;
      endTurn();
      return;
    }
    endTurn();
  }

  dom.undoBtn.addEventListener('click', () => {
    if (history.length === 0 || ui.busy) return;
    bumpFlow();
    state = history.pop();
    ui.selectedPieceId = null;
    ui.reachable = [];
    ui.shotInfo = null;
    ui.moveAllowance = null;
    ui.pendingRescue = null;
    ui.onPlacementPick = null;
    ui.onJailPick = null;
    animatingRemoval.clear();
    tokenEls.forEach(el => el.remove());
    tokenEls.clear();
    clearSquareHighlights();
    hideAllActionButtons();
    dom.fightOverlay.classList.add('hidden');
    dom.gameOverOverlay.classList.add('hidden');
    dom.handoffOverlay.classList.add('hidden');
    dom.playPanel.classList.remove('hidden');
    dom.setupPanel.classList.add('hidden');
    dom.rollOffPanel.classList.add('hidden');
    log('Undo: reverted to the start of the previous turn.', true);
    renderTurnIndicator();
    syncTokens();
    updateUndoButton();
    enterTurnState();
  });

  dom.resetBtn.addEventListener('click', () => {
    if (!window.confirm('Start a new game? Current progress will be lost.')) return;
    resetGame();
  });
  dom.playAgainBtn.addEventListener('click', () => {
    dom.gameOverOverlay.classList.add('hidden');
    resetGame();
  });

  function resetGame() {
    bumpFlow();
    history = [];
    if (Bot.resetMemory) Bot.resetMemory();
    animatingRemoval.clear();
    tokenEls.forEach(el => el.remove());
    tokenEls.clear();
    dom.logPanel.innerHTML = '';
    state = E.createInitialState('classic');
    dom.gameOverOverlay.classList.add('hidden');
    dom.fightOverlay.classList.add('hidden');
    dom.handoffOverlay.classList.add('hidden');
    dom.voteResultOverlay.classList.add('hidden');
    dom.extResultOverlay.classList.add('hidden');
    dom.extBlockedOverlay.classList.add('hidden');
    dom.extStage.classList.add('hidden');
    extensionsOn = false;
    extensionPicks = {};
    clearExtensionDraft();
    updateUndoButton();
    buildBoard();
    syncReservePanels();
    showModeSelect();
  }

  function showModeSelect() {
    dom.voteStage.classList.add('hidden');
    dom.extStage.classList.add('hidden');
    dom.extChip.classList.add('hidden');
    dom.buffLine.classList.add('hidden');
    dom.setupPanel.classList.add('hidden');
    dom.rollOffPanel.classList.add('hidden');
    dom.playPanel.classList.add('hidden');
    dom.sidePanel.classList.remove('hidden');
    dom.boardWrap.classList.remove('hidden');
    dom.modeSelectPanel.classList.remove('hidden');
    dom.statusLine.textContent = 'Choose how you want to play.';
    dom.mapChip.textContent = '';
    dom.turnIndicator.textContent = '';
  }

  dom.mode2pBtn.addEventListener('click', () => {
    gameMode = 'human';
    showVote();
  });
  dom.modeBotBtn.addEventListener('click', () => {
    gameMode = 'bot';
    showVote();
  });

  buildBoardPlaceholder();
  function buildBoardPlaceholder() {
    state = E.createInitialState('classic');
    buildBoard();
  }
  resetGame();

  function placeSquadForPlay(team) {
    const plan = Bot.chooseSetupPlacement(state, team);
    const seq = [
      ['sneaker', plan.sneaker],
      ['doctor', plan.doctor],
      ['vip', plan.vip],
      ['normal', plan.normals[0]],
      ['normal', plan.normals[1]],
    ];
    if (plan.extension) seq.push([plan.extensionType, plan.extension]);
    seq.forEach(function (pair) {
      const type = pair[0];
      const sq = pair[1];
      if (!sq) return;
      const p = state.pieces.find(x => x.team === team && x.type === type && x.location === 'unplaced');
      if (!p) return;
      p.col = sq.col;
      p.row = sq.row;
      p.level = 'over';
      p.location = 'board';
    });
  }

  window.__VIP_DEBUG__ = {
    get state() { return state; },
    get ui() { return ui; },
    get history() { return history; },
    E: E,
    startOnMap(mode, mapId) {
      gameMode = mode || 'human';
      extensionsOn = false;
      extensionPicks = {};
      clearExtensionDraft();
      dom.voteResultOverlay.classList.add('hidden');
      dom.extResultOverlay.classList.add('hidden');
      dom.extBlockedOverlay.classList.add('hidden');
      dom.handoffOverlay.classList.add('hidden');
      beginMatch(mapId || 'classic');
    },
    // Pieces are set up and `turn` is to move. auto:false leaves the turn
    // sitting there so a test can script the action.
    startPlaying(mode, mapId, turn, opts) {
      const options = opts || {};
      bumpFlow();
      gameMode = mode || 'human';
      extensionsOn = false;
      extensionPicks = {};
      clearExtensionDraft();
      history = [];
      animatingRemoval.clear();
      tokenEls.forEach(el => el.remove());
      tokenEls.clear();
      dom.logPanel.innerHTML = '';
      dom.fightOverlay.classList.add('hidden');
      dom.gameOverOverlay.classList.add('hidden');
      dom.handoffOverlay.classList.add('hidden');
      dom.voteResultOverlay.classList.add('hidden');
      dom.extResultOverlay.classList.add('hidden');
      dom.extBlockedOverlay.classList.add('hidden');
      dom.voteStage.classList.add('hidden');
      dom.extStage.classList.add('hidden');
      dom.modeSelectPanel.classList.add('hidden');
      dom.setupPanel.classList.add('hidden');
      dom.rollOffPanel.classList.add('hidden');
      dom.sidePanel.classList.remove('hidden');
      dom.boardWrap.classList.remove('hidden');
      dom.playPanel.classList.remove('hidden');
      state = E.createMatch(mapId || 'classic', gameMode);
      state.matchLive = true;
      if (Bot.resetMemory) Bot.resetMemory();
      E.mapOf(state).teams.forEach(placeSquadForPlay);
      state.phase = 'playing';
      state.turn = turn || E.mapOf(state).turnOrder[0];
      ui.selectedPieceId = null;
      ui.reachable = [];
      ui.pendingRescue = null;
      ui.moveAllowance = null;
      buildBoard();
      syncTokens();
      renderExtChip();
      updateUndoButton();
      hideAllActionButtons();
      dom.endTurnBtn.textContent = 'End Turn';
      if (options.auto !== false) beginTurn();
      else {
        ui.mode = 'idle';
        setBusy(false);
        renderTurnIndicator();
      }
    },
    async arrive(pieceId) {
      const piece = getPiece(pieceId);
      setBusy(true);
      ui.mode = 'resolving';
      syncTokens();
      await resolveArrival(piece);
    },
    async playMove(pieceId, col, row, level) {
      const piece = getPiece(pieceId);
      setBusy(true);
      ui.mode = 'resolving';
      syncTokens();
      await finishMove(piece, { col: col, row: row, level: level || piece.level || 'over' }, 8);
    },
    async extensionShot(archerId, enemyId) {
      const piece = getPiece(archerId);
      const enemy = enemyId ? getPiece(enemyId) : null;
      setBusy(true);
      ui.mode = 'resolving';
      const shotResult = await runArcherShot(piece, enemy);
      if (state.phase === 'gameover') { showGameOver(); return shotResult && shotResult.result; }
      await requestEndTurn();
      return shotResult && shotResult.result;
    },
    setFast(on) { botDelay = on ? 0 : 480; },
    startSkirmish(opts) {
      const options = opts || {};
      bumpFlow();
      gameMode = 'human';
      extensionsOn = true;
      extensionPicks = options.picks || { south: 'archer', north: 'warrior' };
      history = [];
      animatingRemoval.clear();
      tokenEls.forEach(el => el.remove());
      tokenEls.clear();
      dom.logPanel.innerHTML = '';
      state = E.createMatch(options.mapId || 'classic', 'human', {
        extensionsEnabled: true,
        picks: extensionPicks,
      });
      state.matchLive = true;
      (options.trenches || []).forEach(t => {
        state.trenches.push({
          sourceId: t.sourceId || 'skirmish',
          team: t.team || 'south',
          col: t.col,
          row: t.row,
          level: t.level || 'over',
        });
      });
      (options.pieces || []).forEach(p => {
        const piece = state.pieces.find(x => x.id === p.id);
        if (!piece) return;
        piece.location = 'board';
        piece.col = p.col;
        piece.row = p.row;
        piece.level = p.level || 'over';
      });
      state.phase = 'playing';
      state.turn = options.turn || 'south';
      dom.voteStage.classList.add('hidden');
      dom.extStage.classList.add('hidden');
      dom.modeSelectPanel.classList.add('hidden');
      dom.setupPanel.classList.add('hidden');
      dom.rollOffPanel.classList.add('hidden');
      dom.fightOverlay.classList.add('hidden');
      dom.gameOverOverlay.classList.add('hidden');
      dom.sidePanel.classList.remove('hidden');
      dom.boardWrap.classList.remove('hidden');
      dom.playPanel.classList.remove('hidden');
      buildBoard();
      if (Bot.resetMemory) Bot.resetMemory();
      botDelay = 0;
      beginTurn();
    },
  };
})();
