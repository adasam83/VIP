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

  const dom = {
    boardsMount: document.getElementById('boardsMount'),
    boardWrap: document.getElementById('boardWrap'),
    sidePanel: document.getElementById('sidePanel'),
    mapChip: document.getElementById('mapChip'),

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
    rollMoveBtn: document.getElementById('rollMoveBtn'),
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
  function describePiece(p) { return teamLabel(p.team) + ' ' + capitalize(p.type); }
  function modifierNote(piece) {
    const m = E.movementModifier(piece.type, piece);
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

  // Flat cartoon centerpiece for the Volcano map. Sits on columns 4–5,
  // rows 6–7 (the center 2×2 of volcano squares). Solid fills only.
  const VOLCANO = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<g stroke="#4a2618" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">' +
      '<path fill="#fff6ea" d="M28 22 C26 12 38 6 46 12 C50 4 64 2 70 10 C78 4 90 8 90 16 C100 18 100 28 90 32 C84 36 74 32 68 28 C62 34 48 36 42 30 C34 34 24 30 28 22 Z"/>' +
      '<path fill="#e07848" d="M8 104 C6 90 14 66 28 50 C36 40 42 36 48 34 L72 34 C78 36 84 40 92 50 C106 66 114 90 112 104 C110 116 94 118 60 118 C26 118 10 116 8 104 Z"/>' +
      '<path fill="#ff4e1c" d="M32 46 C30 46 22 56 24 66 C25 72 34 72 36 66 C38 58 36 46 32 46 Z"/>' +
      '<path fill="#ff4e1c" d="M88 46 C92 48 100 58 96 68 C94 74 84 72 84 64 C82 54 84 46 88 46 Z"/>' +
      '<path fill="#ff4e1c" d="M56 42 C54 42 52 52 54 60 C55 66 65 66 66 60 C68 52 66 42 62 42 Z"/>' +
      '<ellipse cx="60" cy="36" rx="20" ry="9" fill="#9a4030"/>' +
      '<ellipse cx="60" cy="36" rx="13" ry="5.4" fill="#ff4e1c" stroke="none"/>' +
      '<ellipse cx="55" cy="35.2" rx="5.5" ry="2.5" fill="#ffc83d" stroke="none"/>' +
      '<circle cx="67" cy="34.6" r="2.2" fill="#ffe9a0" stroke="none"/>' +
      '<ellipse cx="46" cy="76" rx="7.2" ry="8.4" fill="#fffdf8"/>' +
      '<ellipse cx="74" cy="76" rx="7.2" ry="8.4" fill="#fffdf8"/>' +
      '<circle cx="47.5" cy="77.6" r="3.2" fill="#3a2216" stroke="none"/>' +
      '<circle cx="75.5" cy="77.6" r="3.2" fill="#3a2216" stroke="none"/>' +
      '<circle cx="49" cy="76" r="1.3" fill="#fffdf8" stroke="none"/>' +
      '<circle cx="77" cy="76" r="1.3" fill="#fffdf8" stroke="none"/>' +
      '<path d="M48 90 Q60 100 72 90" fill="none"/>' +
      '<ellipse cx="34" cy="84" rx="5" ry="3" fill="#ff9d88" stroke="none"/>' +
      '<ellipse cx="86" cy="84" rx="5" ry="3" fill="#ff9d88" stroke="none"/>' +
    '</g></svg>';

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
    squareEls.forEach(el => el.classList.remove('reachable', 'fight-target', 'placement-legal'));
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
        el.classList.toggle('forced-flag',
          !!(state.pendingForcedFight && state.pendingForcedFight.forcedPieceId === piece.id));
      } else if (!animatingRemoval.has(piece.id)) {
        const el = tokenEls.get(piece.id);
        if (el) { el.remove(); tokenEls.delete(piece.id); }
      }
    });
    syncReservePanels();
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

  async function animateStep(piece, step) {
    const lv = step.level || piece.level || 'over';
    let el = tokenEls.get(piece.id);
    if (!el) {
      piece.level = lv;
      el = getOrCreateTokenEl(piece);
    }
    const layer = tokenLayers.get(lv);
    if (layer && el.parentElement !== layer) layer.appendChild(el);
    const rect = squareRect(step.col, step.row);
    el.style.width = rect.width;
    el.style.height = rect.height;
    el.style.left = rect.left;
    el.style.top = rect.top;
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
      beginMatch(result.mapId);
    };
  }

  // ---------------- setup ----------------
  function beginMatch(mapId) {
    history = [];
    animatingRemoval.clear();
    tokenEls.forEach(el => el.remove());
    tokenEls.clear();
    dom.logPanel.innerHTML = '';
    state = E.createMatch(mapId, gameMode);
    if (Bot.resetMemory) Bot.resetMemory();
    dom.voteStage.classList.add('hidden');
    dom.sidePanel.classList.remove('hidden');
    dom.boardWrap.classList.remove('hidden');
    buildBoard();
    syncTokens();
    updateUndoButton();
    setupQueue = E.mapOf(state).teams.slice();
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
    dom.statusLine.textContent = teamLabel(team) + ' — arrange your 5 pieces on your ' + edge + '.';
    if (dom.setupHint) {
      dom.setupHint.textContent = 'Place all 5 pieces on your ' + edge + '. Click a piece below, then click a highlighted square.';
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
      item.title = capitalize(p.type);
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
    history.push(cloneState(state));
    updateUndoButton();
    enterTurnState();
  }

  function enterTurnState() {
    ui.selectedPieceId = null;
    ui.reachable = [];
    ui.pendingRescue = null;
    clearSquareHighlights();
    hideAllActionButtons();
    dom.endTurnBtn.textContent = 'End Turn';
    setModBadge(dom.dieMainSlot, 0);
    renderTurnIndicator();
    dom.statusLine.textContent = E.mapOf(state).name;
    syncTokens();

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
    dom.stayBtn.classList.add('hidden');
    dom.rescueBtn.classList.add('hidden');
    dom.endTurnBtn.classList.add('hidden');
  }

  function selectPiece(id) {
    ui.selectedPieceId = id;
    syncTokens();
    const piece = getPiece(id);
    dom.turnHint.textContent = 'Selected ' + describePiece(piece) + modifierNote(piece) + '. Roll to see how far it can move.';
    setModBadge(dom.dieMainSlot, E.movementModifier(piece.type, piece), 'move');
    dom.rollMoveBtn.classList.remove('hidden');
    ui.mode = 'await-roll';
  }

  dom.rollMoveBtn.addEventListener('click', async () => {
    setBusy(true);
    dom.rollMoveBtn.classList.add('hidden');
    ui.mode = 'resolving';
    const piece = getPiece(ui.selectedPieceId);
    const val = await rollDieAnimated(dom.dieMain);
    const allowance = E.computeAllowance(piece.type, val, piece);
    log(describePiece(piece) + ' rolls ' + val + modifierNote(piece) + ' → can move up to ' + allowance + '.');
    if (allowance === 0) {
      dom.turnHint.textContent = 'No movement possible (rolled ' + val + ').';
      dom.endTurnBtn.classList.remove('hidden');
      ui.mode = 'turn-end-ready';
      setBusy(false);
      return;
    }
    showReachable(piece, allowance);
    dom.stayBtn.classList.remove('hidden');
    dom.turnHint.textContent = 'Click a highlighted square to move there (up to ' + allowance + '), or stay in place.';
    ui.mode = 'choose-destination';
    setBusy(false);
  });

  function showReachable(piece, allowance) {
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
    dom.turnHint.textContent = 'No move made this turn.';
    dom.endTurnBtn.classList.remove('hidden');
    ui.mode = 'turn-end-ready';
  });

  async function handleDestinationClick(col, row, level) {
    const hit = ui.reachable.find(s => s.col === col && s.row === row && (s.level || 'over') === (level || 'over'));
    if (!hit) return;
    setBusy(true);
    clearSquareHighlights();
    dom.stayBtn.classList.add('hidden');
    ui.mode = 'resolving';
    const piece = getPiece(ui.selectedPieceId);
    await finishMove(piece, hit);
  }

  async function walkPath(piece, path) {
    const map = E.mapOf(state);
    for (const step of path) {
      await animateStep(piece, step);
      piece.col = step.col;
      piece.row = step.row;
      piece.level = step.level || piece.level || 'over';
      syncTokens();
      if (step.transit) continue;
      if (E.isLava(map, step.col, step.row)) {
        const res = E.applyLava(state, piece);
        log(describePiece(piece) + ' steps into lava and is ' + (res.outcome === 'vip-captured' ? 'lost' : 'sent to ' + res.outcome) + '.', true);
        syncTokens();
        if (state.phase === 'gameover') { showGameOver(); return 'over'; }
        return 'removed';
      }
      if (E.isVolcano(map, step.col, step.row)) {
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
    }
    return 'arrived';
  }

  function fadeToken(piece) {
    const el = tokenEls.get(piece.id);
    if (!el) return;
    animatingRemoval.add(piece.id);
    el.classList.add('dead-fade');
    setTimeout(() => {
      el.remove();
      tokenEls.delete(piece.id);
      animatingRemoval.delete(piece.id);
    }, 550);
  }

  async function finishMove(piece, hit) {
    const path = E.findPath(state, piece, hit.col, hit.row, hit.level || piece.level || 'over');
    if (!path) {
      dom.turnHint.textContent = 'That square can no longer be reached.';
      dom.endTurnBtn.classList.remove('hidden');
      ui.mode = 'turn-end-ready';
      setBusy(false);
      return;
    }
    const walked = await walkPath(piece, path);
    if (walked === 'over') return;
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
      setModBadge(dom.fightAttackerRoll, E.attackModifier(attacker, state), 'atk');
      const dieA = await rollDieAnimated(attackerDieEl, botDelay > 200 ? 700 : 40);

      const defenderDieEl = document.createElement('div');
      defenderDieEl.className = 'die';
      dom.fightDefenderRoll.appendChild(defenderDieEl);
      setModBadge(dom.fightDefenderRoll, E.attackModifier(defender, state), 'atk');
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
    let deathDie = null;
    if (scores.needsDeathRoll) {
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
    if (outcome.loserOutcome === 'vip-captured') resultMsg = describePiece(loser) + ' is captured! Game over.';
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
    if (botDelay > 200) await waitForContinue(dom.fightContinueBtn);
    dom.fightOverlay.classList.add('hidden');
    syncTokens();
    return outcome;
  }

  function applyLoserVisual(loser, outcome) {
    if (!loser) return;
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
      if (layer && el.parentElement !== layer) layer.appendChild(el);
      el.style.left = rect.left;
      el.style.top = rect.top;
    } else {
      fadeToken(loser);
      setTimeout(syncReservePanels, 550);
    }
  }

  async function checkRescueAndProceed(piece) {
    if (piece.location !== 'board') { await requestEndTurn(); return; }
    const elig = E.jailEligibleForRescue(state, piece);
    if (!elig) {
      dom.turnHint.textContent = 'Move complete.';
      dom.endTurnBtn.classList.remove('hidden');
      ui.mode = 'turn-end-ready';
      setBusy(false);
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
    dom.turnHint.textContent = teamLabel(team) + ' is choosing a piece...';
    await delay(botDelay);
    const piece = Bot.choosePieceToMove(state, team);
    if (!piece) { await requestEndTurn(); return; }
    ui.selectedPieceId = piece.id;
    syncTokens();
    dom.turnHint.textContent = 'CPU selects ' + describePiece(piece) + modifierNote(piece) + '.';
    setModBadge(dom.dieMainSlot, E.movementModifier(piece.type, piece), 'move');
    await delay(botDelay);
    const val = await rollDieAnimated(dom.dieMain, botDelay > 200 ? 800 : 40);
    const allowance = E.computeAllowance(piece.type, val, piece);
    log(describePiece(piece) + ' rolls ' + val + modifierNote(piece) + ' → can move up to ' + allowance + '.');
    if (allowance === 0) {
      dom.turnHint.textContent = teamLabel(team) + ' rolled ' + val + ' — no movement.';
      await delay(botDelay);
      await requestEndTurn();
      return;
    }
    const reachable = showReachable(piece, allowance);
    Bot.noteVisited(piece);
    const dest = Bot.chooseDestination(state, piece, reachable, team);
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
    await finishMove(piece, dest);
    if (piece.location === 'board' && piece.col != null) Bot.noteVisited(piece);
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
    if (ui.mode === 'setup') handleSetupTokenClick(piece);
    else if (ui.mode === 'select-piece' || ui.mode === 'await-roll') {
      if (piece.team === state.turn && piece.location === 'board' && !isCpu(state.turn)) selectPiece(pieceId);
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
    else if (ui.mode === 'choose-destination') handleDestinationClick(col, row, level);
    else if (ui.mode === 'awaiting-placement' && ui.onPlacementPick) ui.onPlacementPick(col, row, level);
  });

  dom.endTurnBtn.addEventListener('click', () => {
    if (ui.mode === 'turn-end-ready' || ui.mode === 'rescue-decision') endTurn();
  });

  function endTurn() {
    ui.selectedPieceId = null;
    ui.reachable = [];
    ui.pendingRescue = null;
    clearSquareHighlights();
    hideAllActionButtons();
    if (state.phase === 'gameover') { showGameOver(); return; }
    state.turn = E.nextTeam(state, state.turn);
    beginTurn();
  }

  async function requestEndTurn() {
    if (isCpu(state.turn)) {
      dom.rescueBtn.classList.add('hidden');
      dom.turnHint.textContent = teamLabel(state.turn) + ' finished. Click Continue when you’re ready.';
      dom.endTurnBtn.textContent = 'Continue';
      ui.mode = 'bot-turn-end';
      if (botDelay > 200) await waitForContinue(dom.endTurnBtn);
      dom.endTurnBtn.textContent = 'End Turn';
    }
    endTurn();
  }

  dom.undoBtn.addEventListener('click', () => {
    if (history.length === 0 || ui.busy) return;
    state = history.pop();
    ui.selectedPieceId = null;
    ui.reachable = [];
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
    updateUndoButton();
    buildBoard();
    syncReservePanels();
    showModeSelect();
  }

  function showModeSelect() {
    dom.voteStage.classList.add('hidden');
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

  window.__VIP_DEBUG__ = {
    get state() { return state; },
    get ui() { return ui; },
    get history() { return history; },
    E: E,
    startOnMap(mode, mapId) {
      gameMode = mode || 'human';
      dom.voteResultOverlay.classList.add('hidden');
      dom.handoffOverlay.classList.add('hidden');
      beginMatch(mapId || 'classic');
    },
    setFast(on) { botDelay = on ? 0 : 480; },
  };
})();
