// VIP bot AI — pure decision logic, no DOM access.
// Consumes VIPEngine and game state; never mutates state.
// Exposed as window.VIPBot.

(function (global) {
  'use strict';

  const E = global.VIPEngine;

  function rand(spread) { return Math.random() * spread; }

  function boardPieces(state, team) {
    return state.pieces.filter(p => p.team === team && p.location === 'board');
  }

  function enemiesOf(state, team) {
    const gone = state.eliminated || [];
    return state.pieces.filter(p =>
      p.location === 'board' && p.team !== team && !gone.includes(p.team));
  }

  function findOnBoard(state, team, type) {
    return state.pieces.find(p => p.team === team && p.type === type && p.location === 'board') || null;
  }

  function enemyVips(state, team) {
    return enemiesOf(state, team).filter(p => p.type === 'vip');
  }

  function manhattan(a, b) {
    return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
  }

  // Distance that understands ladders between levels. Same-level squares
  // stay orthogonal. A different level is routed through the nearest ladder.
  function dist(state, a, b) {
    if (!a || !b || a.col == null || b.col == null) return Infinity;
    const la = a.level || 'over';
    const lb = b.level || 'over';
    if (la === lb) return manhattan(a, b);
    const ladders = E.mapOf(state).ladders || [];
    if (!ladders.length) return manhattan(a, b) + 24;
    let best = Infinity;
    for (const [c, r] of ladders) {
      const via = Math.abs(a.col - c) + Math.abs(a.row - r) + Math.abs(b.col - c) + Math.abs(b.row - r) + 1;
      if (via < best) best = via;
    }
    return best;
  }

  function nearestEnemyDist(state, from, team) {
    const enemies = enemiesOf(state, team);
    if (!enemies.length) return Infinity;
    return Math.min(...enemies.map(e => dist(state, from, e)));
  }

  function eligibleAreas(state, team) {
    return E.mapOf(state).sneakerAreas.filter(a => E.sneakerAllowed(a, team, 'sneaker'));
  }

  function distToSquares(from, squares) {
    if (!squares.length) return Infinity;
    return Math.min(...squares.map(sq => {
      const col = sq.col != null ? sq.col : sq[0];
      const row = sq.row != null ? sq.row : sq[1];
      return Math.abs(from.col - col) + Math.abs(from.row - row);
    }));
  }

  function distToArea(from, area) { return distToSquares(from, area.squares); }

  function distToAnyArea(from, areas) {
    if (!areas.length) return Infinity;
    return Math.min(...areas.map(a => distToArea(from, a)));
  }

  function ourJails(state, team) {
    return E.mapOf(state).jails.filter(j =>
      state.pieces.some(p => p.location === 'jail' && p.jailId === j.id && p.team === team));
  }

  function activeCount(state, team) { return boardPieces(state, team).length; }
  function isRunningLow(state, team) { return activeCount(state, team) <= 2; }

  function chooseSetupPlacement(state, team) {
    const used = new Set();
    const areas = eligibleAreas(state, team);
    const home = E.homeSquares(E.mapOf(state), team);
    const cols = home.map(s => s.col);
    const rows = home.map(s => s.row);
    const midC = (Math.min(...cols) + Math.max(...cols)) / 2;
    const midR = (Math.min(...rows) + Math.max(...rows)) / 2;

    function take(type, scoreFn) {
      const options = E.legalSetupSquares(state, team, type)
        .filter(s => !used.has(s.col + ',' + s.row));
      if (!options.length) return null;
      let best = options[0];
      let bestScore = Infinity;
      for (const sq of options) {
        const score = scoreFn(sq) + rand(0.2);
        if (score < bestScore) { bestScore = score; best = sq; }
      }
      used.add(best.col + ',' + best.row);
      return { col: best.col, row: best.row };
    }

    const sneaker = take('sneaker', sq => areas.length ? distToAnyArea(sq, areas) : 0);
    const vip = take('vip', sq => Math.abs(sq.col - midC) + Math.abs(sq.row - midR));
    const doctor = take('doctor', () => rand(1));
    const normals = [take('normal', () => rand(1)), take('normal', () => rand(1))];
    return { sneaker, vip, doctor, normals };
  }

  function choosePieceToMove(state, team) {
    const pieces = boardPieces(state, team);
    if (!pieces.length) return null;
    const vips = enemyVips(state, team);
    const doctors = enemiesOf(state, team).filter(p => p.type === 'doctor');
    const jails = ourJails(state, team);
    const low = isRunningLow(state, team);
    const ownVip = findOnBoard(state, team, 'vip');
    const areas = eligibleAreas(state, team);
    const map = E.mapOf(state);

    let best = null, bestScore = -Infinity;
    for (const p of pieces) {
      let score = rand(3);
      doctors.forEach(doc => {
        if (p.type === 'doctor') return;
        const d = dist(state, p, doc);
        if (d <= 8) score += (9 - d) * 3;
      });
      vips.forEach(vip => {
        if (p.type === 'vip') return;
        const d = dist(state, p, vip);
        if (d <= 8) score += (9 - d) * 4;
      });
      const nd = nearestEnemyDist(state, p, team);
      if (nd <= 8) score += Math.max(0, 6 - nd) * 0.6;

      if (p.type === 'sneaker' && !E.isProtectedSneaker(state, p) && areas.length) {
        score += Math.max(0, 12 - distToAnyArea(p, areas)) * 2;
        if (map.ladders && (p.level || 'over') === 'over') score += 4;
      }
      if (p.type === 'doctor' && jails.length) {
        score += Math.max(0, 12 - Math.min(...jails.map(j => distToSquares(p, j.squares)))) * 2.5;
      }
      if (p.type === 'vip') score += low ? 5 : -4;
      else if (ownVip && p.type === 'normal') score += Math.max(0, 4 - dist(state, p, ownVip)) * 0.4;

      if (map.flags && p.type !== 'vip') {
        E.enemyFlags(state, team).forEach(f => {
          const d = Math.max(Math.abs(p.col - f.col), Math.abs(p.row - f.row));
          score += Math.max(0, 10 - d) * 1.4;
        });
      }
      score += rand(2);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  function chooseDestination(state, piece, reachable, team) {
    if (!reachable || !reachable.length) return null;
    const low = isRunningLow(state, team);
    const ownVip = findOnBoard(state, team, 'vip');
    const jails = ourJails(state, team);
    const areas = piece.type === 'sneaker' ? eligibleAreas(state, team) : [];
    const map = E.mapOf(state);
    const flags = E.enemyFlags(state, team);

    let best = null, bestScore = -Infinity;
    const stay = 3 + rand(2);

    for (const sq of reachable) {
      let score = rand(2) - sq.cost * 0.15 - (sq.hazard || 0) * 18;
      if (sq.lava || E.isLava(map, sq.col, sq.row)) score -= 500;
      const here = { col: sq.col, row: sq.row, level: sq.level || piece.level || 'over' };
      const viewer = {
        type: piece.type, team, col: sq.col, row: sq.row,
        level: here.level, location: 'board',
      };
      const enemies = sq.assault
        ? [{ type: 'normal', team: 'x' }]
        : E.adjacentEnemies(state, sq.col, sq.row, team, here.level, viewer);

      if (enemies.length > 0 || sq.assault) {
        const real = sq.assault ? [] : enemies;
        const hasVip = real.some(e => e.type === 'vip');
        const hasDoctor = real.some(e => e.type === 'doctor');
        if (hasVip && piece.type !== 'vip') score += 50;
        else if (hasDoctor && piece.type !== 'doctor') score += 30;
        else score += 8;
        if (piece.type === 'doctor') score -= 25;
        if (piece.type === 'vip') score -= (low ? 2 : 40);
        if (sq.assault && (piece.type === 'vip' || piece.type === 'doctor')) score += 10;
      } else {
        if (piece.type === 'sneaker' && areas.length) {
          const inside = areas.some(a => a.squares.some(([c, r]) => c === sq.col && r === sq.row)
            && (a.level || 'over') === here.level);
          if (inside) score += 25;
          else if (!E.isProtectedSneaker(state, piece)) score += Math.max(0, 12 - distToAnyArea(here, areas)) * 1.5;
        }
        if (map.ladders && piece.type === 'sneaker' && (piece.level || 'over') === 'over' && here.level === 'under') {
          score += 18;
        }
        if (piece.type === 'doctor' && jails.length) {
          const d = Math.min(...jails.map(j => distToSquares(here, j.squares)));
          score += d === 1 ? 35 : Math.max(0, 12 - d) * 1.5;
        }
        if (piece.type === 'vip') {
          const terr = E.territoryOf(state, sq.col, sq.row);
          if (low) {
            if (terr && terr !== team) score += 15;
            const forward = team === E.SOUTH || team === E.WEST ? 1 : -1;
            const progress = team === E.WEST || team === E.EAST
              ? (sq.col - piece.col) * (team === E.EAST ? -1 : 1)
              : (sq.row - piece.row) * forward;
            // South (bottom, low row on 8×11) advances by increasing row.
            const southish = team === E.SOUTH ? (sq.row - piece.row) : (team === E.NORTH ? (piece.row - sq.row) : progress);
            score += Math.max(0, southish) * 2;
          } else {
            score -= sq.cost * 0.5;
          }
        } else if (ownVip && piece.type === 'normal') {
          score += Math.max(0, 5 - dist(state, here, ownVip)) * 0.3;
        }
        if (piece.type !== 'vip' || low) {
          const curD = nearestEnemyDist(state, piece, team);
          if (curD !== Infinity) score += Math.max(0, curD - nearestEnemyDist(state, here, team)) * 1.2;
        }
      }

      flags.forEach(f => {
        const d = Math.max(Math.abs(sq.col - f.col), Math.abs(sq.row - f.row));
        if (d <= 1) score += 70;
        else score += Math.max(0, 9 - d) * 1.6;
      });

      if (score > bestScore) { bestScore = score; best = sq; }
    }

    if (!best || bestScore < stay) return null;
    return { col: best.col, row: best.row, level: best.level || piece.level || 'over', assault: best.assault || null };
  }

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

  function choosePlacement(state, team, legalSquares) {
    if (!legalSquares.length) return null;
    const map = E.mapOf(state);
    const home = E.homeSquares(map, team);
    const homeRow = home.length ? home[0].row : 1;
    let best = null, bestScore = -Infinity;
    for (const sq of legalSquares) {
      if (E.isVolcano(map, sq.col, sq.row)) continue;
      const d = nearestEnemyDist(state, sq, team);
      let score = (d === Infinity ? 10 : Math.min(d, 8)) + rand(2);
      score -= Math.abs(sq.row - homeRow) * 0.3;
      if (score > bestScore) { bestScore = score; best = sq; }
    }
    return best || legalSquares[0];
  }

  global.VIPBot = {
    chooseSetupPlacement, choosePieceToMove, chooseDestination,
    shouldAttemptRescue, chooseRescueTarget, choosePlacement,
  };
})(window);
