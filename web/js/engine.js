// VIP game rules engine — pure logic, no DOM access.
// Coordinates: (col, row), col 1-8 left->right, row 1-11 bottom->top.
// Exposed as window.VIPEngine.

(function (global) {
  'use strict';

  const COLS = 8, ROWS = 11, RIVER_ROW = 6;
  const SOUTH = 'south', NORTH = 'north';
  const TYPES = ['vip', 'doctor', 'sneaker', 'normal'];

  const JAILS = {
    // jail physically on the south side; holds pieces captured from north
    southSide: { id: 'southSide', squares: [[7, 1], [8, 1]], holds: NORTH },
    // jail physically on the north side; holds pieces captured from south
    northSide: { id: 'northSide', squares: [[1, 11], [2, 11]], holds: SOUTH },
  };

  const SNEAKER_AREAS = [
    // on the south side; only the north player's sneaker may enter
    { id: 'southArea', squares: [[1, 3], [1, 4], [2, 3], [2, 4]], eligible: NORTH },
    // on the north side; only the south player's sneaker may enter
    { id: 'northArea', squares: [[7, 8], [7, 9], [8, 8], [8, 9]], eligible: SOUTH },
  ];

  function otherTeam(team) { return team === SOUTH ? NORTH : SOUTH; }

  function key(col, row) { return col + ',' + row; }

  function inBounds(col, row) { return col >= 1 && col <= COLS && row >= 1 && row <= ROWS; }

  function territoryOf(row) {
    if (row <= 5) return SOUTH;
    if (row >= 7) return NORTH;
    return null; // river, no piece ever stands here
  }

  function jailAt(col, row) {
    for (const k in JAILS) {
      const j = JAILS[k];
      if (j.squares.some(sq => sq[0] === col && sq[1] === row)) return j;
    }
    return null;
  }

  function jailFor(capturedTeam) {
    for (const k in JAILS) if (JAILS[k].holds === capturedTeam) return JAILS[k];
    return null;
  }

  function sneakerAreaAt(col, row) {
    for (const a of SNEAKER_AREAS) {
      if (a.squares.some(sq => sq[0] === col && sq[1] === row)) return a;
    }
    return null;
  }

  function movementModifier(type) {
    switch (type) {
      case 'doctor': return 1;
      case 'vip': return -1;
      case 'sneaker': return -1;
      default: return 0;
    }
  }

  function attackModifier(piece) {
    switch (piece.type) {
      case 'doctor': return -1;
      case 'vip': return territoryOf(piece.row) === piece.team ? 1 : 2;
      default: return 0;
    }
  }

  function computeAllowance(type, dieRoll) {
    return Math.max(0, dieRoll + movementModifier(type));
  }

  // ---- game state ----

  function createInitialState() {
    return {
      phase: 'setup-south', // setup-south -> setup-north -> roll-first -> playing -> gameover
      turn: null,
      pieces: [],
      reserve: { south: [], north: [] },
      pendingForcedFight: null,
      winner: null,
      log: [],
    };
  }

  function makeSquad(team) {
    const pieces = [];
    let n = 0;
    const add = (type, count) => {
      for (let i = 0; i < count; i++) {
        pieces.push({
          id: team + '-' + type + '-' + (n++),
          type, team,
          col: null, row: null,
          location: 'unplaced', // unplaced -> board -> jail -> reserve -> dead
        });
      }
    };
    add('vip', 1);
    add('doctor', 1);
    add('sneaker', 1);
    add('normal', 2);
    return pieces;
  }

  function getPieceAt(state, col, row) {
    return state.pieces.find(p => p.location === 'board' && p.col === col && p.row === row) || null;
  }

  function isProtectedSneaker(piece) {
    if (piece.type !== 'sneaker') return false;
    const area = sneakerAreaAt(piece.col, piece.row);
    return !!(area && area.eligible === piece.team);
  }

  const NEIGHBOR_ORDER = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // N, E, S, W

  function adjacentEnemies(state, col, row, team) {
    const out = [];
    for (const [dc, dr] of NEIGHBOR_ORDER) {
      const p = getPieceAt(state, col + dc, row + dr);
      if (p && p.team !== team && !isProtectedSneaker(p)) out.push(p);
    }
    return out;
  }

  function isLegalTransitSquare(state, team, pieceType, col, row) {
    if (!inBounds(col, row)) return false;
    if (row === RIVER_ROW) return false; // never a landing/stopping square (handled separately for pathing)
    if (jailAt(col, row)) return false; // always impassable
    const area = sneakerAreaAt(col, row);
    if (area && !(pieceType === 'sneaker' && team === area.eligible)) return false;
    if (getPieceAt(state, col, row)) return false;
    return true;
  }

  // Returns array of {col,row} squares reachable within `allowance` movement
  // points, respecting: blocked terrain, the free-but-uncrossable river hop,
  // and the rule that movement stops the instant it becomes adjacent to an
  // enemy (such squares are reachable but not further explorable).
  function computeReachableSquares(state, piece, allowance) {
    const start = { col: piece.col, row: piece.row };
    const visited = new Set([key(start.col, start.row)]);
    const queue = [{ col: start.col, row: start.row, cost: 0 }];
    const reachable = [];

    while (queue.length) {
      const node = queue.shift();
      const isStart = node.col === start.col && node.row === start.row;

      if (!isStart) {
        reachable.push({ col: node.col, row: node.row, cost: node.cost });
        const blocked = adjacentEnemies(state, node.col, node.row, piece.team).length > 0;
        if (blocked) continue; // terminal: forced stop, cannot explore further
      }

      // Enumerate the up-to-4 next squares, folding the river crossing into
      // a single discounted step (row 5 <-> row 7 directly).
      const steps = [];
      for (const [dc, dr] of NEIGHBOR_ORDER) {
        let nc = node.col + dc, nr = node.row + dr;
        if (dr !== 0 && nr === RIVER_ROW) {
          nr = node.row + dr * 2; // hop straight over the river
        }
        steps.push([nc, nr]);
      }

      for (const [nc, nr] of steps) {
        const k = key(nc, nr);
        if (visited.has(k)) continue;
        if (!isLegalTransitSquare(state, piece.team, piece.type, nc, nr)) continue;
        const cost = node.cost + 1;
        if (cost > allowance) continue;
        visited.add(k);
        queue.push({ col: nc, row: nr, cost });
      }
    }
    return reachable;
  }

  // Builds the actual square-by-square path (for animation) from start to a
  // chosen destination that was produced by computeReachableSquares. Since
  // that function guarantees a shortest path exists, plain BFS parent-chase
  // reconstructs one valid path (river hop shown as a single jump).
  function findPath(state, piece, destCol, destRow) {
    const start = { col: piece.col, row: piece.row };
    if (start.col === destCol && start.row === destRow) return [];
    const visited = new Map();
    visited.set(key(start.col, start.row), null);
    const queue = [{ col: start.col, row: start.row }];
    while (queue.length) {
      const node = queue.shift();
      if (node.col === destCol && node.row === destRow) break;
      const isStart = node.col === start.col && node.row === start.row;
      if (!isStart && adjacentEnemies(state, node.col, node.row, piece.team).length > 0) continue;
      for (const [dc, dr] of NEIGHBOR_ORDER) {
        let nc = node.col + dc, nr = node.row + dr;
        if (dr !== 0 && nr === RIVER_ROW) nr = node.row + dr * 2;
        const k = key(nc, nr);
        if (visited.has(k)) continue;
        if (!isLegalTransitSquare(state, piece.team, piece.type, nc, nr)) continue;
        visited.set(k, { col: node.col, row: node.row });
        queue.push({ col: nc, row: nr });
      }
    }
    const destKey = key(destCol, destRow);
    if (!visited.has(destKey)) return null; // unreachable, shouldn't happen if pre-validated
    const path = [];
    let cur = { col: destCol, row: destRow };
    while (cur) {
      path.unshift(cur);
      const k = key(cur.col, cur.row);
      cur = visited.get(k);
    }
    path.shift(); // drop the start square itself
    return path;
  }

  function selectFightTarget(state, attackerCol, attackerRow, attackerTeam, die) {
    const enemies = adjacentEnemies(state, attackerCol, attackerRow, attackerTeam);
    if (enemies.length === 0) return null;
    if (enemies.length === 1) return enemies[0];
    const idx = Math.floor((die - 1) * enemies.length / 6);
    return enemies[idx];
  }

  function sendToJailOrReserve(state, piece) {
    const jail = jailFor(piece.team);
    const occupied = state.pieces.filter(p => p.location === 'jail' && p.jailId === jail.id);
    if (occupied.length < 2) {
      const takenSlots = new Set(occupied.map(p => p.jailSlot));
      const slot = takenSlots.has(0) ? 1 : 0;
      piece.location = 'jail';
      piece.jailId = jail.id;
      piece.jailSlot = slot;
      piece.col = jail.squares[slot][0];
      piece.row = jail.squares[slot][1];
      return { where: 'jail' };
    } else {
      piece.location = 'reserve';
      piece.col = null; piece.row = null;
      piece.jailId = null; piece.jailSlot = null;
      state.reserve[piece.team].push(piece.id);
      return { where: 'reserve' };
    }
  }

  function promoteReserveIfWaiting(state, team) {
    const jail = jailFor(team);
    const occupied = state.pieces.filter(p => p.location === 'jail' && p.jailId === jail.id);
    if (occupied.length >= 2) return null;
    const waitingId = state.reserve[team].shift();
    if (!waitingId) return null;
    const piece = state.pieces.find(p => p.id === waitingId);
    const takenSlots = new Set(occupied.map(p => p.jailSlot));
    const slot = takenSlots.has(0) ? 1 : 0;
    piece.location = 'jail';
    piece.jailId = jail.id;
    piece.jailSlot = slot;
    piece.col = jail.squares[slot][0];
    piece.row = jail.squares[slot][1];
    return piece;
  }

  // Pure: computes attack scores and the winning side. No state mutation.
  function computeFightScores(attacker, defender, attackerDie, defenderDie) {
    const attackerScore = attackerDie + attackModifier(attacker);
    const defenderScore = defenderDie + attackModifier(defender);
    let winnerSide;
    let tieBroken = false;
    if (attackerScore > defenderScore) winnerSide = 'attacker';
    else if (defenderScore > attackerScore) winnerSide = 'defender';
    else {
      tieBroken = true;
      const sharedTerritory = territoryOf(attacker.row);
      winnerSide = sharedTerritory === attacker.team ? 'attacker' : 'defender';
    }
    return {
      attackerRoll: attackerDie, attackerScore,
      defenderRoll: defenderDie, defenderScore,
      winnerSide, tieBroken,
      needsDeathRoll: winnerSide === 'attacker' && defender.type !== 'vip',
    };
  }

  // Mutates state given an already-decided winnerSide (from
  // computeFightScores). `deathDie` is required iff scores.needsDeathRoll.
  function applyFightOutcome(state, attacker, defender, winnerSide, deathDie) {
    const result = {
      attacker: attacker.id, defender: defender.id,
      winnerSide,
      loserOutcome: null, // 'vip-captured' | 'killed' | 'jail' | 'reserve'
      loserId: null,
      forcedFightSetup: null,
      gameOver: null,
    };

    const loser = winnerSide === 'attacker' ? defender : attacker;
    const winner = winnerSide === 'attacker' ? attacker : defender;
    result.loserId = loser.id;

    if (loser.type === 'vip') {
      result.loserOutcome = 'vip-captured';
      state.phase = 'gameover';
      state.winner = winner.team;
      result.gameOver = { winner: winner.team };
      return result;
    }

    if (winnerSide === 'attacker') {
      result.deathRoll = deathDie;
      if (deathDie <= 3) {
        loser.location = 'dead';
        loser.col = null; loser.row = null;
        result.loserOutcome = 'killed';
      } else {
        const dest = sendToJailOrReserve(state, loser);
        result.loserOutcome = dest.where;
      }
    } else {
      const dest = sendToJailOrReserve(state, loser);
      result.loserOutcome = dest.where;
    }

    // Forced counter-fight setup: winner remains adjacent to another
    // surviving enemy piece (this generalizes to chained forced fights too).
    const stillAdjacent = adjacentEnemies(state, winner.col, winner.row, winner.team);
    if (stillAdjacent.length > 0) {
      const nextForced = stillAdjacent[0];
      state.pendingForcedFight = {
        forcedPieceId: nextForced.id,
        standingPieceId: winner.id,
        forTeam: nextForced.team,
      };
      result.forcedFightSetup = { forcedPieceId: nextForced.id, standingPieceId: winner.id };
    }

    return result;
  }

  // Convenience wrapper combining both phases (used by tests / simple callers).
  function resolveFight(state, attacker, defender, attackerDie, defenderDie, deathDie) {
    const scores = computeFightScores(attacker, defender, attackerDie, defenderDie);
    const outcome = applyFightOutcome(state, attacker, defender, scores.winnerSide, deathDie);
    return Object.assign({}, scores, outcome);
  }

  function rescueRollSucceeds(rescuerType, die) {
    if (rescuerType === 'doctor') return true;
    if (rescuerType === 'vip') return die >= 3;
    return die >= 5;
  }

  function jailEligibleForRescue(state, piece) {
    // Returns the jail (holding piece.team's captured members) if `piece`
    // (just moved) is adjacent to it and it currently holds >=1 piece.
    const jail = jailFor(piece.team);
    const occupants = state.pieces.filter(p => p.location === 'jail' && p.jailId === jail.id);
    if (occupants.length === 0) return null;
    const adjacent = jail.squares.some(([jc, jr]) =>
      Math.abs(jc - piece.col) + Math.abs(jr - piece.row) === 1);
    return adjacent ? { jail, occupants } : null;
  }

  function isLegalPlacementSquare(state, team, pieceType, col, row) {
    if (!inBounds(col, row)) return false;
    if (territoryOf(row) !== team) return false;
    if (jailAt(col, row)) return false;
    const area = sneakerAreaAt(col, row);
    if (area && !(pieceType === 'sneaker' && team === area.eligible)) return false;
    if (getPieceAt(state, col, row)) return false;
    if (adjacentEnemies(state, col, row, team).length > 0) return false;
    return true;
  }

  function performRescue(state, freedPiece, rescuerPos, freedPos) {
    freedPiece.location = 'board';
    freedPiece.jailId = null; freedPiece.jailSlot = null;
    freedPiece.col = freedPos.col; freedPiece.row = freedPos.row;
    promoteReserveIfWaiting(state, freedPiece.team);
  }

  function isSetupSquareLegal(col, row, team) {
    const homeRow = team === SOUTH ? 1 : ROWS;
    if (row !== homeRow || col < 1 || col > COLS) return false;
    if (jailAt(col, row)) return false; // never place your own pieces on a jail square
    return true;
  }

  global.VIPEngine = {
    COLS, ROWS, RIVER_ROW, SOUTH, NORTH, TYPES, JAILS, SNEAKER_AREAS,
    otherTeam, inBounds, territoryOf, jailAt, jailFor, sneakerAreaAt,
    movementModifier, attackModifier, computeAllowance,
    createInitialState, makeSquad, getPieceAt, isProtectedSneaker,
    adjacentEnemies, isLegalTransitSquare, computeReachableSquares, findPath,
    selectFightTarget, resolveFight, computeFightScores, applyFightOutcome,
    rescueRollSucceeds, jailEligibleForRescue,
    isLegalPlacementSquare, performRescue, sendToJailOrReserve,
    promoteReserveIfWaiting, isSetupSquareLegal,
  };
})(window);
