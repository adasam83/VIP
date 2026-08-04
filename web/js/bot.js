// VIP bot AI — pure decision logic, no DOM access.
// Consumes VIPEngine (window.VIPEngine) and game state; never mutates state.
// Exposed as window.VIPBot.

(function (global) {
  'use strict';

  const E = global.VIPEngine;

  function manhattan(a, b) { return Math.abs(a.col - b.col) + Math.abs(a.row - b.row); }
  function rand(spread) { return Math.random() * spread; }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function boardPieces(state, team) {
    return state.pieces.filter(p => p.team === team && p.location === 'board');
  }

  function findOnBoard(state, team, type) {
    return state.pieces.find(p => p.team === team && p.type === type && p.location === 'board') || null;
  }

  function nearestEnemyDist(state, from, team) {
    const enemies = boardPieces(state, E.otherTeam(team));
    if (enemies.length === 0) return Infinity;
    return Math.min(...enemies.map(e => manhattan(from, e)));
  }

  function eligibleSneakerArea(team) {
    return E.SNEAKER_AREAS.find(a => a.eligible === team);
  }

  function distToArea(from, area) {
    return Math.min(...area.squares.map(([c, r]) => manhattan(from, { col: c, row: r })));
  }

  function distToJail(from, jail) {
    return Math.min(...jail.squares.map(([c, r]) => manhattan(from, { col: c, row: r })));
  }

  // "Running low" — few pieces still free to act on the board.
  function activeCount(state, team) { return boardPieces(state, team).length; }
  function isRunningLow(state, team) { return activeCount(state, team) <= 2; }

  // ---------------- setup placement ----------------

  function chooseSetupPlacement(state, team) {
    const homeRow = team === E.SOUTH ? 1 : E.ROWS;
    const cols = [];
    for (let c = 1; c <= E.COLS; c++) {
      if (E.isSetupSquareLegal(c, homeRow, team)) cols.push(c);
    }
    const area = eligibleSneakerArea(team);
    const areaColAvg = area.squares.reduce((sum, sq) => sum + sq[0], 0) / area.squares.length;
    const byCloseness = [...cols].sort((a, b) => Math.abs(a - areaColAvg) - Math.abs(b - areaColAvg));
    const sneakerCol = byCloseness[0];

    let remaining = cols.filter(c => c !== sneakerCol);
    // shuffle for variety
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    const edgeCols = [Math.min(...cols), Math.max(...cols)];
    let vipCol = remaining.find(c => !edgeCols.includes(c));
    if (vipCol === undefined) vipCol = remaining[0];
    remaining = remaining.filter(c => c !== vipCol);

    const doctorCol = remaining.pop();
    const normalCols = [remaining.pop(), remaining.pop()].filter(c => c !== undefined);

    return { sneaker: sneakerCol, vip: vipCol, doctor: doctorCol, normals: normalCols };
  }

  // ---------------- piece selection (before rolling) ----------------

  function choosePieceToMove(state, team) {
    const pieces = boardPieces(state, team);
    if (pieces.length === 0) return null;

    const enemyDoctor = findOnBoard(state, E.otherTeam(team), 'doctor');
    const enemyVip = findOnBoard(state, E.otherTeam(team), 'vip');
    const ownVip = findOnBoard(state, team, 'vip');
    const jail = E.jailFor(team);
    const jailOccupants = state.pieces.filter(p => p.location === 'jail' && p.jailId === jail.id);
    const low = isRunningLow(state, team);

    let best = null, bestScore = -Infinity;
    for (const p of pieces) {
      let score = rand(3);

      // Always strike a doctor in range.
      if (p.type !== 'doctor' && enemyDoctor) {
        const d = manhattan(p, enemyDoctor);
        if (d <= 6) score += (7 - d) * 3;
      }

      // Always attempt to strike the enemy VIP in range — worst case is jail.
      if (p.type !== 'vip' && enemyVip) {
        const d = manhattan(p, enemyVip);
        if (d <= 6) score += (7 - d) * 4;
      }

      // General "attack rather than defend" bias toward the nearest enemy.
      const nd = nearestEnemyDist(state, p, team);
      if (nd <= 6) score += Math.max(0, 6 - nd) * 0.6;

      if (p.type === 'sneaker' && !E.isProtectedSneaker(p)) {
        const area = eligibleSneakerArea(team);
        score += (12 - distToArea(p, area)) * 2;
      }

      if (p.type === 'doctor' && jailOccupants.length > 0) {
        score += (12 - distToJail(p, jail)) * 2.5;
      }

      if (p.type === 'vip') {
        score += low ? 5 : -4;
      } else if (ownVip) {
        // Mild pull to stay near the VIP as a guard, unless we're the sneaker/doctor on a mission.
        if (p.type === 'normal') score += Math.max(0, 4 - manhattan(p, ownVip)) * 0.4;
      }

      score += rand(2);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  // ---------------- destination selection (after rolling) ----------------

  // reachable: [{col,row,cost}]. Returns {col,row} or null (stay in place).
  function chooseDestination(state, piece, reachable, team) {
    if (reachable.length === 0) return null;
    const low = isRunningLow(state, team);
    const ownVip = findOnBoard(state, team, 'vip');
    const jail = E.jailFor(team);
    const jailOccupants = state.pieces.filter(p => p.location === 'jail' && p.jailId === jail.id);
    const area = piece.type === 'sneaker' ? eligibleSneakerArea(team) : null;

    let best = null, bestScore = -Infinity;
    const STAY_BASELINE = 3 + rand(2);

    for (const sq of reachable) {
      let score = rand(2) - sq.cost * 0.15;
      const enemies = E.adjacentEnemies(state, sq.col, sq.row, team);

      if (enemies.length > 0) {
        const hasVip = enemies.some(e => e.type === 'vip');
        const hasDoctor = enemies.some(e => e.type === 'doctor');
        if (hasVip && piece.type !== 'vip') {
          score += 50; // always strike the enemy VIP — worst case is jail
        } else if (hasDoctor && piece.type !== 'doctor') {
          score += 30; // always strike a doctor in range
        } else {
          score += 8; // attack rather than defend
        }
        if (piece.type === 'doctor') score -= 25; // keep the doctor out of fights it starts
        // Normally keep the VIP out of fights entirely; but once desperately
        // low on pieces, the strategy is to lean into the +2 away-territory
        // modifier and accept the risk rather than stall forever.
        if (piece.type === 'vip') score -= (low ? 2 : 40);
      } else {
        if (piece.type === 'sneaker' && area) {
          const inArea = area.squares.some(([c, r]) => c === sq.col && r === sq.row);
          if (inArea) score += 25;
          else if (!E.isProtectedSneaker(piece)) {
            // Only chase the area while still outside it — once safely inside,
            // don't let the "getting closer" bonus lure it back out again.
            score += Math.max(0, 12 - distToArea(sq, area)) * 1.5;
          }
        }
        if (piece.type === 'doctor' && jailOccupants.length > 0) {
          const d = distToJail(sq, jail);
          score += d === 1 ? 35 : Math.max(0, 12 - d) * 1.5;
        }
        if (piece.type === 'vip') {
          const inEnemyHalf = E.territoryOf(sq.row) !== team;
          if (low) {
            if (inEnemyHalf) score += 15;
            // Reward incremental progress toward enemy territory too, not
            // just squares that already cross the river in a single move.
            const progress = (team === E.SOUTH ? sq.row : (E.ROWS + 1 - sq.row)) -
              (team === E.SOUTH ? piece.row : (E.ROWS + 1 - piece.row));
            score += Math.max(0, progress) * 2;
          } else {
            score -= sq.cost * 0.5; // stay put / protected when not desperate
          }
        } else if (ownVip && piece.type === 'normal') {
          score += Math.max(0, 5 - manhattan(sq, ownVip)) * 0.3;
        }

        // General "attack rather than defend": close the distance to the
        // nearest enemy so pieces don't camp forever once other priorities
        // (VIP guard duty, sneaker run, rescue) are no longer relevant. The
        // VIP itself only joins in once desperately low on pieces.
        if (piece.type !== 'vip' || low) {
          const curD = nearestEnemyDist(state, piece, team);
          if (curD !== Infinity) {
            const newD = nearestEnemyDist(state, sq, team);
            score += Math.max(0, curD - newD) * 1.2;
          }
        }
      }

      if (score > bestScore) { bestScore = score; best = sq; }
    }

    if (bestScore < STAY_BASELINE) return null;
    return { col: best.col, row: best.row };
  }

  // ---------------- rescue decisions ----------------

  function shouldAttemptRescue() { return true; }

  const RESCUE_PRIORITY = { doctor: 3, sneaker: 2, normal: 1 };
  function chooseRescueTarget(occupants) {
    let best = occupants[0], bestScore = -Infinity;
    for (const o of occupants) {
      const score = (RESCUE_PRIORITY[o.type] || 0) + rand(0.5);
      if (score > bestScore) { bestScore = score; best = o; }
    }
    return best;
  }

  // legalSquares: [{col,row}] pre-computed via E.isLegalPlacementSquare.
  function choosePlacement(state, team, legalSquares) {
    if (legalSquares.length === 0) return null;
    const homeRow = team === E.SOUTH ? 1 : E.ROWS;
    let best = null, bestScore = -Infinity;
    for (const sq of legalSquares) {
      const d = nearestEnemyDist(state, sq, team);
      let score = (d === Infinity ? 10 : Math.min(d, 8)) + rand(2);
      score -= Math.abs(sq.row - homeRow) * 0.3; // mild pull toward the back
      if (score > bestScore) { bestScore = score; best = sq; }
    }
    return best;
  }

  global.VIPBot = {
    chooseSetupPlacement, choosePieceToMove, chooseDestination,
    shouldAttemptRescue, chooseRescueTarget, choosePlacement,
  };
})(window);
