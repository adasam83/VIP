(function () {
  'use strict';
  const E = window.VIPEngine;
  const ART = window.VIPArt;
  const COLS = E.COLS, ROWS = E.ROWS;

  // ---------------- DOM refs ----------------
  const dom = {
    board: document.getElementById('board'),
    tokensLayer: document.getElementById('tokensLayer'),
    turnIndicator: document.getElementById('turnIndicator'),
    statusLine: document.getElementById('statusLine'),
    undoBtn: document.getElementById('undoBtn'),
    resetBtn: document.getElementById('resetBtn'),

    reserveSouthList: document.getElementById('reserveSouthList'),
    reserveNorthList: document.getElementById('reserveNorthList'),

    setupPanel: document.getElementById('setupPanel'),
    setupTitle: document.getElementById('setupTitle'),
    setupTray: document.getElementById('setupTray'),
    confirmSetupBtn: document.getElementById('confirmSetupBtn'),

    rollOffPanel: document.getElementById('rollOffPanel'),
    dieSouth: document.getElementById('dieSouth'),
    dieNorth: document.getElementById('dieNorth'),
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

  // ---------------- helpers ----------------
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
  function teamLabel(team) { return team === 'south' ? 'Red (South)' : 'Blue (North)'; }
  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function describePiece(p) { return teamLabel(p.team) + ' ' + capitalize(p.type); }
  function modifierNote(type) {
    const m = E.movementModifier(type);
    if (m === 0) return '';
    return ' (' + (m > 0 ? '+' + m : m) + ' move)';
  }

  // Shows/clears a small "+1 move" style badge pinned to the corner of a die.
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
    const w = 100 / COLS, h = 100 / ROWS;
    return {
      left: ((col - 1) * w) + '%',
      top: ((ROWS - row) * h) + '%',
      width: w + '%',
      height: h + '%',
    };
  }

  function log(msg, important) {
    const div = document.createElement('div');
    div.className = 'log-entry' + (important ? ' important' : '');
    div.textContent = msg;
    dom.logPanel.appendChild(div);
  }

  // ---------------- dice ----------------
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
    Array.from(el.children).forEach((pip, i) => {
      pip.classList.toggle('on', on.has(i));
    });
  }

  function rollDieAnimated(el, durationMs) {
    durationMs = durationMs || 1000;
    ensureDiePips(el);
    el.classList.add('rolling');
    return new Promise(resolve => {
      const iv = setInterval(() => {
        renderDieFace(el, 1 + Math.floor(Math.random() * 6));
      }, 80);
      setTimeout(() => {
        clearInterval(iv);
        const finalVal = 1 + Math.floor(Math.random() * 6);
        renderDieFace(el, finalVal);
        el.classList.remove('rolling');
        resolve(finalVal);
      }, durationMs);
    });
  }

  // ---------------- board build ----------------
  const squareEls = new Map(); // "col,row" -> element

  function buildBoardSquares() {
    dom.board.innerHTML = '';
    squareEls.clear();
    for (let row = 1; row <= ROWS; row++) {
      for (let col = 1; col <= COLS; col++) {
        const el = document.createElement('div');
        const rect = squareRect(col, row);
        el.className = 'square';
        el.style.left = rect.left;
        el.style.top = rect.top;
        el.style.width = rect.width;
        el.style.height = rect.height;
        el.dataset.col = col;
        el.dataset.row = row;

        if (row === E.RIVER_ROW) {
          el.classList.add('river');
          if (col === 1) addLabel(el, 'River', 'tag-river');
        } else if (E.jailAt(col, row)) {
          el.classList.add('jail');
          if (E.jailAt(col, row).squares[0][0] === col && E.jailAt(col, row).squares[0][1] === row) {
            addLabel(el, 'Jail', 'tag-jail');
          }
        } else if (E.sneakerAreaAt(col, row)) {
          el.classList.add('sneaker');
          const area = E.sneakerAreaAt(col, row);
          if (area.squares[0][0] === col && area.squares[0][1] === row) {
            addLabel(el, 'Sneaker area', 'tag-sneaker');
          }
        } else if (row === 1) {
          el.classList.add('home-south');
        } else if (row === ROWS) {
          el.classList.add('home-north');
        } else {
          el.classList.add('default');
          if ((col + row) % 2 === 0) el.classList.add('checker-alt');
        }

        dom.board.appendChild(el);
        squareEls.set(col + ',' + row, el);
      }
    }
  }

  function addLabel(parent, text, cls) {
    const l = document.createElement('div');
    l.className = 'square-label ' + cls;
    l.textContent = text;
    parent.appendChild(l);
  }

  function clearSquareHighlights() {
    squareEls.forEach(el => el.classList.remove('reachable', 'fight-target', 'placement-legal'));
  }

  // ---------------- game state ----------------
  let state = null;
  let history = [];
  let tokenEls = new Map();
  let animatingRemoval = new Set();
  const ui = {
    mode: 'idle',
    busy: false,
    selectedPieceId: null,
    reachable: [],
    allowance: null,
    pendingRescue: null,
    onPlacementPick: null,
    onJailPick: null,
    setupSelectedId: null,
  };

  function getPiece(id) { return state.pieces.find(p => p.id === id); }
  function cloneState(s) { return JSON.parse(JSON.stringify(s)); }

  function setBusy(b) {
    ui.busy = b;
    updateUndoButton();
  }

  function updateUndoButton() {
    dom.undoBtn.disabled = ui.busy || history.length === 0;
  }

  // ---------------- token rendering ----------------
  function getOrCreateTokenEl(piece) {
    let el = tokenEls.get(piece.id);
    if (el) return el;
    el = document.createElement('div');
    el.className = 'token';
    el.innerHTML = ART.pieceSVG(piece.type, piece.team);
    el.dataset.pieceId = piece.id;
    const rect = squareRect(piece.col, piece.row);
    el.style.width = rect.width;
    el.style.height = rect.height;
    el.style.left = rect.left;
    el.style.top = rect.top;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onTokenClick(piece.id);
    });
    dom.tokensLayer.appendChild(el);
    tokenEls.set(piece.id, el);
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
      } else {
        if (animatingRemoval.has(piece.id)) return;
        const el = tokenEls.get(piece.id);
        if (el) { el.remove(); tokenEls.delete(piece.id); }
      }
    });
    syncReservePanels();
  }

  function syncReservePanels() {
    dom.reserveSouthList.innerHTML = '';
    dom.reserveNorthList.innerHTML = '';
    state.reserve.south.forEach(id => {
      const p = getPiece(id);
      const mini = document.createElement('div');
      mini.className = 'mini-token';
      mini.title = capitalize(p.type);
      mini.innerHTML = ART.pieceSVG(p.type, p.team);
      dom.reserveSouthList.appendChild(mini);
    });
    state.reserve.north.forEach(id => {
      const p = getPiece(id);
      const mini = document.createElement('div');
      mini.className = 'mini-token';
      mini.title = capitalize(p.type);
      mini.innerHTML = ART.pieceSVG(p.type, p.team);
      dom.reserveNorthList.appendChild(mini);
    });
  }

  async function animateMove(piece, path) {
    const el = getOrCreateTokenEl(piece);
    for (const step of path) {
      const rect = squareRect(step.col, step.row);
      el.style.left = rect.left;
      el.style.top = rect.top;
      await delay(320);
    }
  }

  function renderTurnIndicator() {
    if (state.phase !== 'playing') { dom.turnIndicator.textContent = ''; return; }
    dom.turnIndicator.textContent = teamLabel(state.turn) + "'s turn";
    dom.turnIndicator.className = 'turn-indicator ' + state.turn;
  }

  // ---------------- overlays ----------------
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

  function showGameOver() {
    dom.gameOverTitle.textContent = teamLabel(state.winner) + ' Wins!';
    dom.gameOverText.textContent = 'The opposing VIP was captured. Game over.';
    dom.gameOverOverlay.classList.remove('hidden');
    setBusy(false);
  }

  // ---------------- setup flow ----------------
  function startSetup(team) {
    state.phase = 'setup-' + team;
    ui.mode = 'setup';
    ui.setupTeam = team;
    ui.setupSelectedId = null;
    dom.setupPanel.classList.remove('hidden');
    dom.rollOffPanel.classList.add('hidden');
    dom.playPanel.classList.add('hidden');
    dom.setupTitle.textContent = teamLabel(team) + ' Setup';
    dom.statusLine.textContent = teamLabel(team) + ' — arrange your 5 pieces on your home row.';
    clearSquareHighlights();
    renderSetupTray();
    refreshHomeRowHighlight();
    updateConfirmSetupState();
  }

  function renderSetupTray() {
    dom.setupTray.innerHTML = '';
    const unplaced = state.pieces.filter(p => p.team === ui.setupTeam && p.location === 'unplaced');
    unplaced.forEach(p => {
      const item = document.createElement('div');
      item.className = 'tray-item' + (p.id === ui.setupSelectedId ? ' selected' : '');
      item.innerHTML = ART.pieceSVG(p.type, p.team);
      item.title = capitalize(p.type);
      item.addEventListener('click', () => {
        ui.setupSelectedId = (ui.setupSelectedId === p.id) ? null : p.id;
        renderSetupTray();
        refreshHomeRowHighlight();
      });
      dom.setupTray.appendChild(item);
    });
  }

  function refreshHomeRowHighlight() {
    clearSquareHighlights();
    if (!ui.setupSelectedId) return;
    const homeRow = ui.setupTeam === 'south' ? 1 : ROWS;
    for (let col = 1; col <= COLS; col++) {
      if (!E.isSetupSquareLegal(col, homeRow, ui.setupTeam)) continue;
      if (!E.getPieceAt(state, col, homeRow)) {
        const el = squareEls.get(col + ',' + homeRow);
        el.classList.add('reachable');
      }
    }
  }

  function updateConfirmSetupState() {
    const remaining = state.pieces.filter(p => p.team === ui.setupTeam && p.location === 'unplaced').length;
    dom.confirmSetupBtn.disabled = remaining > 0;
  }

  function handleSetupSquareClick(col, row) {
    if (!ui.setupSelectedId) return;
    if (!E.isSetupSquareLegal(col, row, ui.setupTeam)) return;
    if (E.getPieceAt(state, col, row)) return;
    const piece = getPiece(ui.setupSelectedId);
    piece.col = col; piece.row = row; piece.location = 'board';
    ui.setupSelectedId = null;
    syncTokens();
    renderSetupTray();
    refreshHomeRowHighlight();
    updateConfirmSetupState();
  }

  function handleSetupTokenClick(piece) {
    if (piece.team !== ui.setupTeam || piece.location !== 'board') return;
    piece.location = 'unplaced'; piece.col = null; piece.row = null;
    syncTokens();
    renderSetupTray();
    refreshHomeRowHighlight();
    updateConfirmSetupState();
  }

  dom.confirmSetupBtn.addEventListener('click', () => {
    if (ui.setupTeam === 'south') {
      showHandoff('Pass the device to Player 2',
        'South (Red) setup is locked in. Hand the device to the North (Blue) player, then continue to arrange their pieces.',
        () => startSetup('north'));
    } else {
      showHandoff('Pass the device back',
        'North (Blue) setup is locked in. Hand the device back so both players can see the roll-off.',
        () => startRollOff());
    }
  });

  // ---------------- roll-off flow ----------------
  function startRollOff() {
    state.phase = 'roll-first';
    dom.setupPanel.classList.add('hidden');
    dom.rollOffPanel.classList.remove('hidden');
    dom.playPanel.classList.add('hidden');
    dom.statusLine.textContent = 'Roll to see who goes first.';
    dom.rollOffMsg.textContent = '';
    renderDieFace(dom.dieSouth, 1);
    renderDieFace(dom.dieNorth, 1);
    dom.rollOffBtn.disabled = false;
  }

  dom.rollOffBtn.addEventListener('click', async () => {
    dom.rollOffBtn.disabled = true;
    const s = await rollDieAnimated(dom.dieSouth);
    const n = await rollDieAnimated(dom.dieNorth);
    if (s === n) {
      dom.rollOffMsg.textContent = 'Tie (' + s + '-' + n + ')! Roll again.';
      dom.rollOffBtn.disabled = false;
      return;
    }
    const winner = s > n ? 'south' : 'north';
    dom.rollOffMsg.textContent = teamLabel(winner) + ' rolled higher (' + s + ' vs ' + n + ') and goes first!';
    await delay(1500);
    state.turn = winner;
    state.phase = 'playing';
    dom.rollOffPanel.classList.add('hidden');
    dom.playPanel.classList.remove('hidden');
    beginTurn();
  });

  // ---------------- turn flow ----------------
  function beginTurn() {
    history.push(cloneState(state));
    updateUndoButton();
    enterTurnState();
  }

  function enterTurnState() {
    ui.selectedPieceId = null;
    ui.reachable = [];
    ui.allowance = null;
    ui.pendingRescue = null;
    clearSquareHighlights();
    hideAllActionButtons();
    setModBadge(dom.dieMainSlot, 0);
    renderTurnIndicator();
    dom.statusLine.textContent = '';
    syncTokens();

    if (state.pendingForcedFight && state.pendingForcedFight.forTeam === state.turn) {
      startForcedFight();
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
    dom.turnHint.textContent = 'Selected ' + describePiece(piece) + modifierNote(piece.type) + '. Roll to see how far it can move.';
    setModBadge(dom.dieMainSlot, E.movementModifier(piece.type), 'move');
    dom.rollMoveBtn.classList.remove('hidden');
    ui.mode = 'await-roll';
  }

  dom.rollMoveBtn.addEventListener('click', async () => {
    setBusy(true);
    dom.rollMoveBtn.classList.add('hidden');
    ui.mode = 'resolving';
    const piece = getPiece(ui.selectedPieceId);
    const val = await rollDieAnimated(dom.dieMain);
    const allowance = E.computeAllowance(piece.type, val);
    log(describePiece(piece) + ' rolls ' + val + modifierNote(piece.type) + ' → can move up to ' + allowance + '.');

    if (allowance === 0) {
      dom.turnHint.textContent = 'No movement possible (rolled ' + val + ').';
      dom.endTurnBtn.classList.remove('hidden');
      ui.mode = 'turn-end-ready';
      setBusy(false);
      return;
    }

    const reachable = E.computeReachableSquares(state, piece, allowance);
    ui.reachable = reachable;
    ui.allowance = allowance;
    reachable.forEach(sq => {
      const el = squareEls.get(sq.col + ',' + sq.row);
      el.classList.add('reachable');
      if (E.adjacentEnemies(state, sq.col, sq.row, piece.team).length > 0) {
        el.classList.add('fight-target');
      }
    });
    dom.stayBtn.classList.remove('hidden');
    dom.turnHint.textContent = 'Click a highlighted square to move there (up to ' + allowance + '), or stay in place.';
    ui.mode = 'choose-destination';
    setBusy(false);
  });

  dom.stayBtn.addEventListener('click', () => {
    clearSquareHighlights();
    dom.stayBtn.classList.add('hidden');
    dom.turnHint.textContent = 'No move made this turn.';
    dom.endTurnBtn.classList.remove('hidden');
    ui.mode = 'turn-end-ready';
  });

  async function handleDestinationClick(col, row) {
    const hit = ui.reachable.find(s => s.col === col && s.row === row);
    if (!hit) return;
    setBusy(true);
    clearSquareHighlights();
    dom.stayBtn.classList.add('hidden');
    ui.mode = 'resolving';
    const piece = getPiece(ui.selectedPieceId);
    const path = E.findPath(state, piece, col, row);
    await animateMove(piece, path);
    piece.col = col; piece.row = row;
    syncTokens();
    await resolveArrival(piece);
  }

  async function resolveArrival(piece) {
    const enemies = E.adjacentEnemies(state, piece.col, piece.row, piece.team);
    if (enemies.length > 0) {
      let defender;
      if (enemies.length === 1) {
        defender = enemies[0];
      } else {
        dom.turnHint.textContent = 'Adjacent to ' + enemies.length + ' enemies — rolling to pick the target...';
        setModBadge(dom.dieMainSlot, 0);
        const die = await rollDieAnimated(dom.dieMain);
        defender = E.selectFightTarget(state, piece.col, piece.row, piece.team, die);
        log('Target roll: ' + die + ' → fighting ' + describePiece(defender) + '.');
      }
      const outcome = await runFight(piece, defender);
      if (state.phase === 'gameover') { showGameOver(); return; }
      if (outcome.winnerSide === 'attacker') {
        await checkRescueAndProceed(piece);
      } else {
        endTurn();
      }
    } else {
      await checkRescueAndProceed(piece);
    }
  }

  // ---------------- fight resolution ----------------
  async function runFight(attacker, defender) {
    dom.fightAttackerIcon.innerHTML = ART.pieceSVG(attacker.type, attacker.team);
    dom.fightDefenderIcon.innerHTML = ART.pieceSVG(defender.type, defender.team);
    dom.fightAttackerRoll.innerHTML = '';
    dom.fightDefenderRoll.innerHTML = '';
    dom.fightResultText.textContent = describePiece(attacker) + ' attacks ' + describePiece(defender) + '!';
    dom.fightOverlay.classList.remove('hidden');
    dom.fightAttackerIcon.classList.add('clash');
    dom.fightDefenderIcon.classList.add('clash');
    await delay(450);
    dom.fightAttackerIcon.classList.remove('clash');
    dom.fightDefenderIcon.classList.remove('clash');

    const attackerDieEl = document.createElement('div');
    attackerDieEl.className = 'die';
    dom.fightAttackerRoll.appendChild(attackerDieEl);
    setModBadge(dom.fightAttackerRoll, E.attackModifier(attacker), 'atk');
    const dieA = await rollDieAnimated(attackerDieEl);

    const defenderDieEl = document.createElement('div');
    defenderDieEl.className = 'die';
    dom.fightDefenderRoll.appendChild(defenderDieEl);
    setModBadge(dom.fightDefenderRoll, E.attackModifier(defender), 'atk');
    const dieB = await rollDieAnimated(defenderDieEl);

    const scores = E.computeFightScores(attacker, defender, dieA, dieB);
    const aMod = E.attackModifier(attacker), dMod = E.attackModifier(defender);
    dom.fightResultText.textContent =
      describePiece(attacker) + ': ' + dieA + (aMod ? (aMod > 0 ? '+' + aMod : aMod) : '') + ' = ' + scores.attackerScore +
      '  |  ' + describePiece(defender) + ': ' + dieB + (dMod ? (dMod > 0 ? '+' + dMod : dMod) : '') + ' = ' + scores.defenderScore +
      (scores.tieBroken ? '  (tie — home side wins)' : '');
    await delay(1100);

    let deathDie = null;
    if (scores.needsDeathRoll) {
      dom.fightResultText.textContent = 'Rolling fate for ' + describePiece(defender) + '’s loss (1–3 killed, 4–6 jailed)...';
      dom.fightAttackerRoll.innerHTML = '';
      const fateDieEl = document.createElement('div');
      fateDieEl.className = 'die';
      dom.fightAttackerRoll.appendChild(fateDieEl);
      deathDie = await rollDieAnimated(fateDieEl);
    }

    const outcome = E.applyFightOutcome(state, attacker, defender, scores.winnerSide, deathDie);
    log(describePiece(attacker) + ' vs ' + describePiece(defender) + ': ' + scores.winnerSide + ' wins.' , true);

    let resultMsg;
    const loser = getPiece(outcome.loserId);
    if (outcome.loserOutcome === 'vip-captured') {
      resultMsg = describePiece(loser) + ' is captured! Game over.';
    } else if (outcome.loserOutcome === 'killed') {
      resultMsg = describePiece(loser) + ' is killed.';
    } else if (outcome.loserOutcome === 'jail') {
      resultMsg = describePiece(loser) + ' is sent to jail.';
    } else {
      resultMsg = describePiece(loser) + ' is sent to the reserve (jail full).';
    }
    dom.fightResultText.textContent = resultMsg;
    log(resultMsg);

    if (outcome.forcedFightSetup) {
      log(describePiece(getPiece(outcome.forcedFightSetup.forcedPieceId)) +
        ' remains adjacent and must fight first thing next turn!', true);
    }

    applyLoserVisual(loser, outcome);
    await delay(500);
    await waitForContinue(dom.fightContinueBtn);
    dom.fightOverlay.classList.add('hidden');
    syncTokens();
    return outcome;
  }

  function applyLoserVisual(loser, outcome) {
    if (outcome.loserOutcome === 'vip-captured') return;
    const el = tokenEls.get(loser.id);
    if (!el) return;
    if (outcome.loserOutcome === 'killed') {
      animatingRemoval.add(loser.id);
      el.classList.add('dead-fade');
      setTimeout(() => {
        el.remove();
        tokenEls.delete(loser.id);
        animatingRemoval.delete(loser.id);
      }, 550);
    } else if (outcome.loserOutcome === 'jail') {
      const rect = squareRect(loser.col, loser.row);
      el.style.left = rect.left;
      el.style.top = rect.top;
    } else {
      // reserve: fade off the board, will appear in the reserve panel
      animatingRemoval.add(loser.id);
      el.classList.add('dead-fade');
      setTimeout(() => {
        el.remove();
        tokenEls.delete(loser.id);
        animatingRemoval.delete(loser.id);
        syncReservePanels();
      }, 550);
    }
  }

  // ---------------- rescue flow ----------------
  async function checkRescueAndProceed(piece) {
    const elig = E.jailEligibleForRescue(state, piece);
    if (!elig) {
      dom.turnHint.textContent = 'Move complete.';
      dom.endTurnBtn.classList.remove('hidden');
      ui.mode = 'turn-end-ready';
      setBusy(false);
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
    if (occupants.length === 1) {
      freed = occupants[0];
    } else {
      dom.turnHint.textContent = 'Click the captured piece you want to rescue.';
      ui.mode = 'choose-rescue-target';
      freed = await new Promise(resolve => { ui.onJailPick = resolve; });
    }

    let die = null;
    let success;
    if (piece.type === 'doctor') {
      success = true;
      dom.turnHint.textContent = 'Doctor rescues automatically — no roll needed.';
      await delay(700);
    } else {
      dom.turnHint.textContent = 'Rolling for rescue (' + (piece.type === 'vip' ? '3–6 succeeds' : '5–6 succeeds') + ')...';
      setModBadge(dom.dieMainSlot, 0);
      die = await rollDieAnimated(dom.dieMain);
      success = E.rescueRollSucceeds(piece.type, die);
    }
    log('Rescue attempt by ' + describePiece(piece) + (die ? ' (rolled ' + die + ')' : '') + ': ' + (success ? 'SUCCESS' : 'failed'), success);

    if (success) {
      dom.turnHint.textContent = 'Rescue succeeded! Choose a square on your own side for the rescuer.';
      const rescuerDest = await waitForPlacement(piece.team, piece.type, piece.id);
      piece.col = rescuerDest.col; piece.row = rescuerDest.row;
      syncTokens();
      dom.turnHint.textContent = 'Now choose a square on your own side for the freed piece.';
      const freedDest = await waitForPlacement(freed.team, freed.type, freed.id);
      E.performRescue(state, freed, rescuerDest, freedDest);
      syncTokens();
      log(describePiece(freed) + ' is free!', true);
    } else {
      dom.turnHint.textContent = 'Rescue failed.';
      await delay(600);
    }
    endTurn();
  });

  function waitForPlacement(team, pieceType, excludeId) {
    const excluded = excludeId ? getPiece(excludeId) : null;
    const prevLoc = excluded ? excluded.location : null;
    if (excluded) excluded.location = 'placing';
    clearSquareHighlights();
    const legal = [];
    for (let row = 1; row <= ROWS; row++) {
      for (let col = 1; col <= COLS; col++) {
        if (E.isLegalPlacementSquare(state, team, pieceType, col, row)) {
          legal.push({ col, row });
          squareEls.get(col + ',' + row).classList.add('placement-legal');
        }
      }
    }
    if (excluded) excluded.location = prevLoc;
    ui.mode = 'awaiting-placement';
    return new Promise(resolve => {
      ui.onPlacementPick = (col, row) => {
        if (!legal.some(s => s.col === col && s.row === row)) return;
        clearSquareHighlights();
        ui.onPlacementPick = null;
        ui.mode = 'resolving';
        resolve({ col, row });
      };
    });
  }

  // ---------------- forced counter-fight ----------------
  async function startForcedFight() {
    const pf = state.pendingForcedFight;
    const forced = getPiece(pf.forcedPieceId);
    const standing = getPiece(pf.standingPieceId);
    state.pendingForcedFight = null;
    setBusy(true);
    ui.mode = 'resolving';
    dom.turnHint.textContent = describePiece(forced) + ' is forced into an immediate counter-fight!';
    log(describePiece(forced) + ' must fight ' + describePiece(standing) + ' immediately (forced counter-fight).', true);
    await delay(500);
    const outcome = await runFight(forced, standing);
    if (state.phase === 'gameover') { showGameOver(); return; }
    endTurn();
  }

  // ---------------- token / square click dispatch ----------------
  function onTokenClick(pieceId) {
    const piece = getPiece(pieceId);
    if (ui.mode === 'setup') {
      handleSetupTokenClick(piece);
    } else if (ui.mode === 'select-piece' || ui.mode === 'await-roll') {
      // Free to (re)select any of your own pieces up until the movement die is rolled.
      if (piece.team === state.turn && piece.location === 'board') selectPiece(pieceId);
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

  dom.board.addEventListener('click', (e) => {
    const sq = e.target.closest('.square');
    if (!sq) return;
    const col = parseInt(sq.dataset.col, 10), row = parseInt(sq.dataset.row, 10);
    if (ui.mode === 'setup') handleSetupSquareClick(col, row);
    else if (ui.mode === 'choose-destination') handleDestinationClick(col, row);
    else if (ui.mode === 'awaiting-placement' && ui.onPlacementPick) ui.onPlacementPick(col, row);
  });

  dom.endTurnBtn.addEventListener('click', () => endTurn());

  function endTurn() {
    ui.selectedPieceId = null;
    ui.reachable = [];
    ui.pendingRescue = null;
    clearSquareHighlights();
    hideAllActionButtons();
    if (state.phase === 'gameover') { showGameOver(); return; }
    state.turn = E.otherTeam(state.turn);
    beginTurn();
  }

  // ---------------- undo / reset ----------------
  dom.undoBtn.addEventListener('click', () => {
    if (history.length === 0) return;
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
    log('Undo: reverted to start of previous turn.', true);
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
    animatingRemoval.clear();
    tokenEls.forEach(el => el.remove());
    tokenEls.clear();
    dom.logPanel.innerHTML = '';
    state = E.createInitialState();
    state.pieces = [...E.makeSquad('south'), ...E.makeSquad('north')];
    dom.gameOverOverlay.classList.add('hidden');
    dom.fightOverlay.classList.add('hidden');
    dom.handoffOverlay.classList.add('hidden');
    updateUndoButton();
    syncReservePanels();
    startSetup('south');
  }

  // ---------------- init ----------------
  buildBoardSquares();
  resetGame();

  // Read-only debug hook for inspection/testing (harmless in normal play).
  window.__VIP_DEBUG__ = {
    get state() { return state; },
    get ui() { return ui; },
    get history() { return history; },
  };
})();
