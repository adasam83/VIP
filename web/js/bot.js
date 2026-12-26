// VIP bot AI — pure decision logic, no DOM access.
// Consumes VIPEngine and game state. Decision functions do not mutate the
// board; noteVisited / resetMemory are the only writers, and they only touch
// per-piece visit trails plus this module's recent-mover list.
// Exposed as window.VIPBot.

(function (global) {
  'use strict';

  const E = global.VIPEngine;

  const STAY_FLOOR = 3;
  const OBVIOUS_FLOOR = 72;
  const OBVIOUS_GAP = 16;
  const VARIETY_BAND = 7;
  const NOISE = 1.5;
  const TRAIL_LIMIT = 6;
  const RECENT_MOVERS = 8;

  const recentMovers = [];
  const graphCache = new Map();

  function rand(spread) { return Math.random() * spread; }

  function keyOf(n) {
    return (n.level || 'over') + ':' + n.col + ',' + n.row;
  }

  function samePos(a, b) {
    return !!(a && b && a.col === b.col && a.row === b.row && (a.level || 'over') === (b.level || 'over'));
  }

  function has(set, col, row) { return !!(set && set.has(col + ',' + row)); }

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

  function activeCount(state, team) { return boardPieces(state, team).length; }
  function isRunningLow(state, team) { return activeCount(state, team) <= 2; }

  function noteVisited(piece) {
    if (!piece || piece.col == null || piece.row == null) return;
    const lv = piece.level || 'over';
    if (!piece.trail) piece.trail = [];
    const last = piece.trail[piece.trail.length - 1];
    if (last && last.col === piece.col && last.row === piece.row && (last.level || 'over') === lv) return;
    piece.trail.push({ col: piece.col, row: piece.row, level: lv });
    if (piece.trail.length > TRAIL_LIMIT) piece.trail.splice(0, piece.trail.length - TRAIL_LIMIT);
  }

  function resetMemory(state) {
    recentMovers.length = 0;
    if (state && state.pieces) state.pieces.forEach(p => { p.trail = []; });
  }

  function rememberMover(id) {
    recentMovers.push(id);
    if (recentMovers.length > RECENT_MOVERS) recentMovers.shift();
  }

  function movesAgo(id) {
    for (let i = recentMovers.length - 1; i >= 0; i--) {
      if (recentMovers[i] === id) return recentMovers.length - 1 - i;
    }
    return Infinity;
  }

  // Squares a piece of this type is allowed to stand on. Lava is excluded so
  // approach paths route over the bridge (or around) instead of through a trap.
  function canStand(state, piece, col, row, level) {
    const map = E.mapOf(state);
    const lv = level || 'over';
    if (!E.inBoard(map, col, row)) return false;
    if (has(map.solidRiver, col, row) || has(map.hopRiver, col, row) || has(map.centerBlock, col, row)) return false;
    if (has(map.lava, col, row)) return false;
    if (E.jailAt(state, col, row, lv)) return false;
    if (map.flags && map.flags[piece.team] && map.flags[piece.team][0] === col && map.flags[piece.team][1] === row) return false;
    if (piece.type === 'vip' && map.flagBan && map.flagBan[piece.team]
      && map.flagBan[piece.team].some(sq => sq[0] === col && sq[1] === row)) return false;
    const vipArea = (map.vipAreas || []).find(a => a.squares.some(sq => sq[0] === col && sq[1] === row));
    if (vipArea && !(piece.type === 'vip' && piece.team === vipArea.owner)) return false;
    const area = E.sneakerAreaAt(state, col, row, lv);
    if (area && !E.sneakerAllowed(area, piece.team, piece.type)) return false;
    return true;
  }

  // One legal planning step: walls, free river / center hops, portals, ladders.
  // Occupied squares are NOT blocking — this is a distance heuristic, not a move.
  // A ladder ends the current turn, but later turns may walk on from the exit,
  // so this multi-turn graph continues after the crossing.
  function planStep(state, piece, from, dc, dr) {
    const map = E.mapOf(state);
    const level = from.level || 'over';
    let nc = from.col + dc;
    let nr = from.row + dr;
    if (E.wallBetween(map, from.col, from.row, nc, nr)) return null;
    const hop = (c, r) => has(map.hopRiver, c, r) || has(map.centerBlock, c, r);
    if (!E.inBoard(map, nc, nr) && !hop(nc, nr)) return null;
    if (hop(nc, nr)) {
      let guard = 0;
      while (hop(nc, nr) && guard++ < 8) { nc += dc; nr += dr; }
    }
    if (!E.inBoard(map, nc, nr)) return null;
    if (hop(nc, nr) || has(map.solidRiver, nc, nr) || has(map.lava, nc, nr)) return null;
    if (!canStand(state, piece, nc, nr, level)) return null;

    const link = E.linkAt(map, nc, nr, level);
    if (link && E.canUseLink(piece, link)) {
      const dest = link.dest;
      if (!canStand(state, piece, dest.col, dest.row, dest.level || level)) return null;
      return { col: dest.col, row: dest.row, level: dest.level || level };
    }
    return { col: nc, row: nr, level };
  }

  function reverseGraph(state, piece) {
    const map = E.mapOf(state);
    const cacheKey = map.id + '|' + piece.team + '|' + piece.type;
    const cached = graphCache.get(cacheKey);
    if (cached) return cached;
    const preds = new Map();
    const levels = map.levels && map.levels.length ? map.levels : ['over'];
    for (let li = 0; li < levels.length; li++) {
      const level = levels[li];
      for (let row = 1; row <= map.rows; row++) {
        for (let col = 1; col <= map.cols; col++) {
          if (!canStand(state, piece, col, row, level)) continue;
          const from = { col, row, level };
          for (let n = 0; n < E.NEIGHBOR_ORDER.length; n++) {
            const dc = E.NEIGHBOR_ORDER[n][0];
            const dr = E.NEIGHBOR_ORDER[n][1];
            const nxt = planStep(state, piece, from, dc, dr);
            if (!nxt) continue;
            const k = keyOf(nxt);
            let list = preds.get(k);
            if (!list) { list = []; preds.set(k, list); }
            list.push(from);
          }
        }
      }
    }
    graphCache.set(cacheKey, preds);
    return preds;
  }

  // Shortest forward-step distance from `from` to `to` for this piece type.
  function pathDistance(state, piece, from, to) {
    if (!from || !to || from.col == null || to.col == null) return Infinity;
    const field = distToGoals(state, piece, [to]);
    const d = field.get(keyOf(from));
    return d == null ? Infinity : d;
  }

  function distToGoals(state, piece, goals) {
    const dist = new Map();
    if (!goals || !goals.length) return dist;
    const preds = reverseGraph(state, piece);
    const queue = [];
    for (let i = 0; i < goals.length; i++) {
      const g = goals[i];
      if (!g || g.col == null) continue;
      const node = { col: g.col, row: g.row, level: g.level || 'over' };
      const k = keyOf(node);
      if (dist.has(k)) continue;
      dist.set(k, 0);
      queue.push(node);
    }
    while (queue.length) {
      const node = queue.shift();
      const d0 = dist.get(keyOf(node));
      const prevs = preds.get(keyOf(node));
      if (!prevs) continue;
      for (let i = 0; i < prevs.length; i++) {
        const p = prevs[i];
        const k = keyOf(p);
        if (dist.has(k)) continue;
        dist.set(k, d0 + 1);
        queue.push(p);
      }
    }
    return dist;
  }

  function lookup(field, sq) {
    if (!field || !sq || sq.col == null) return Infinity;
    const d = field.get(keyOf(sq));
    return d == null ? Infinity : d;
  }

  function approach(field, from, to) {
    const a = lookup(field, from);
    const b = lookup(field, to);
    if (a === Infinity && b === Infinity) return 0;
    if (a === Infinity) return 6;
    if (b === Infinity) return -6;
    return a - b;
  }

  function wingDepth(map, team, sq) {
    if (!map || map.id !== 'four' || !sq) return 0;
    if (team === E.NORTH) return Math.max(0, 9 - sq.row);
    if (team === E.SOUTH) return Math.max(0, sq.row - 8);
    if (team === E.WEST) return Math.max(0, 9 - sq.col);
    if (team === E.EAST) return Math.max(0, sq.col - 8);
    return 0;
  }

  function inCentral(map, sq) {
    return map.id === 'four' && sq.col >= 5 && sq.col <= 12 && sq.row >= 5 && sq.row <= 12;
  }

  function onHome(map, team, sq) {
    return E.homeSquares(map, team).some(s => s.col === sq.col && s.row === sq.row);
  }

  function flagGoals(state, team) {
    const map = E.mapOf(state);
    if (!map.flags) return [];
    const goals = [];
    map.teams.forEach(t => {
      if (t === team || !map.flags[t]) return;
      const fc = map.flags[t][0];
      const fr = map.flags[t][1];
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) goals.push({ col: fc + dc, row: fr + dr, level: 'over' });
      }
    });
    return goals;
  }

  function areaGoals(state, team) {
    const goals = [];
    E.mapOf(state).sneakerAreas.forEach(a => {
      if (!E.sneakerAllowed(a, team, 'sneaker')) return;
      const lv = a.level || 'over';
      a.squares.forEach(sq => goals.push({ col: sq[0], row: sq[1], level: lv }));
    });
    return goals;
  }

  function rescueGoals(state, team) {
    const map = E.mapOf(state);
    const goals = [];
    map.jails.forEach(j => {
      const held = state.pieces.some(p => p.location === 'jail' && p.jailId === j.id && p.team === team);
      if (!held) return;
      const lv = j.level || 'over';
      j.squares.forEach(([jc, jr]) => {
        E.NEIGHBOR_ORDER.forEach(([dc, dr]) => {
          const col = jc + dc;
          const row = jr + dr;
          if (E.wallBetween(map, col, row, jc, jr)) return;
          goals.push({ col, row, level: lv });
        });
      });
    });
    return goals;
  }

  function buildFields(state, piece) {
    const team = piece.team;
    const vips = enemyVips(state, team);
    const enemies = enemiesOf(state, team);
    return {
      vipDist: distToGoals(state, piece, vips),
      enemyDist: distToGoals(state, piece, enemies),
      flagDist: distToGoals(state, piece, flagGoals(state, team)),
      areaDist: distToGoals(state, piece, areaGoals(state, team)),
      rescueDist: distToGoals(state, piece, rescueGoals(state, team)),
      flags: E.enemyFlags(state, team),
      areas: E.mapOf(state).sneakerAreas.filter(a => E.sneakerAllowed(a, team, 'sneaker')),
    };
  }

  function loopPenalty(piece, col, row, level) {
    const trail = piece.trail || [];
    if (!trail.length) return 0;
    const lv = level || 'over';
    const here = t => t && t.col === col && t.row === row && (t.level || 'over') === lv;
    let prior = trail;
    const last = trail[trail.length - 1];
    if (last && last.col === piece.col && last.row === piece.row && (last.level || 'over') === (piece.level || 'over')) {
      prior = trail.slice(0, -1);
    }
    if (!prior.length) return 0;
    let pen = 0;
    if (here(prior[prior.length - 1])) pen += 36;
    const hits = prior.slice(-5).filter(here).length;
    if (hits) pen += 14 * hits;
    if (prior.length >= 3) {
      const a = prior[prior.length - 1];
      const b = prior[prior.length - 2];
      const c = prior[prior.length - 3];
      if (samePos(a, c) && !samePos(a, b) && here(b)) pen += 18;
    }
    return pen;
  }

  function fightValue(piece, enemies, state, viewer) {
    if (!enemies.length) return 0;
    const vip = enemies.some(e => e.type === 'vip');
    const doctor = enemies.some(e => e.type === 'doctor');
    const sneaker = enemies.some(e => e.type === 'sneaker');
    if (piece.type === 'vip') {
      if (enemies.length > 1) return -60;
      if (vip) {
        const mine = E.attackModifier(viewer, state);
        const theirs = E.attackModifier(enemies[0], state);
        return mine > theirs ? 16 : -24;
      }
      if (enemies[0].type === 'doctor') return -10;
      return -48;
    }
    let s = 24;
    if (vip) s = 90;
    else if (doctor) s = 44;
    else if (sneaker) s = 32;
    if (piece.type === 'doctor') {
      if (vip) s = 30;
      else if (doctor) s = 18;
      else s = -10;
    }
    if (enemies.length >= 2) s -= 9 * (enemies.length - 1);
    if (enemies.length >= 4) s -= 12;
    return s;
  }

  function enemiesAt(state, piece, sq) {
    const viewer = {
      type: piece.type, team: piece.team, col: sq.col, row: sq.row,
      level: sq.level || piece.level || 'over', location: 'board',
    };
    if (sq.assault) {
      const foe = state.pieces.find(p => p.id === sq.assault.enemyId);
      return { list: foe ? [foe] : [], viewer };
    }
    return {
      list: E.adjacentEnemies(state, sq.col, sq.row, piece.team, viewer.level, viewer),
      viewer,
    };
  }

  function scoreDestination(state, piece, sq, team, fields, low) {
    const map = E.mapOf(state);
    const here = { col: sq.col, row: sq.row, level: sq.level || piece.level || 'over' };
    const from = { col: piece.col, row: piece.row, level: piece.level || 'over' };
    let score = 0;

    if (sq.lava || E.isLava(map, sq.col, sq.row)) score -= piece.type === 'vip' ? 900 : 450;
    // hazard is the fewest orange squares on any path that fits the roll.
    // A destination with a clean route scores as hazard 0.
    if (piece.type === 'vip' && (sq.volcano || sq.hazard)) score -= 80 * Math.max(1, sq.hazard || (sq.volcano ? 1 : 0));
    else if (sq.hazard) score -= 8 * sq.hazard;

    const packed = enemiesAt(state, piece, sq);
    const enemies = packed.list;
    const viewer = packed.viewer;
    const attack = fightValue(piece, enemies, state, viewer);

    if (enemies.length) {
      score += attack;
    } else if (piece.type === 'vip') {
      if (low) score += approach(fields.vipDist, from, here) * 3.2;
      else score -= (sq.cost || 0) * 0.7;
      score += approach(fields.enemyDist, here, from) * 1.4;
    } else {
      score += approach(fields.vipDist, from, here) * 5.5;
      score += approach(fields.enemyDist, from, here) * 2.4;
      if (map.id === 'four') {
        const fromD = wingDepth(map, team, piece);
        const toD = wingDepth(map, team, here);
        score += (fromD - toD) * 6;
        if (inCentral(map, here) && !inCentral(map, piece)) score += 10;
        if (toD >= 5) score -= 7;
      }
      if (onHome(map, team, here)) score -= 12;
      const terr = E.territoryOf(state, sq.col, sq.row);
      if (terr && terr !== team) score += 8;
      else if (!terr) score += 3;

      if (piece.type === 'sneaker' && fields.areas.length && !E.isProtectedSneaker(state, piece)) {
        const inside = fields.areas.some(a =>
          (a.level || 'over') === here.level && a.squares.some(s => s[0] === sq.col && s[1] === sq.row));
        if (inside) score += 18;
        else score += approach(fields.areaDist, from, here) * 2;
        if (map.ladders && (piece.level || 'over') === 'over' && here.level === 'under') score += 8;
      }
      if (piece.type === 'doctor' && lookup(fields.rescueDist, from) !== Infinity) {
        score += approach(fields.rescueDist, from, here) * 4;
        if (lookup(fields.rescueDist, here) === 0) score += 30;
      }
    }

    if (fields.flags.length) {
      const fd = lookup(fields.flagDist, here);
      if (fd === 0) score += piece.type === 'vip' ? 80 : 110;
      else if (piece.type !== 'vip' || low) score += approach(fields.flagDist, from, here) * 4.5;
    }

    let pen = loopPenalty(piece, sq.col, sq.row, here.level);
    if (attack >= 70 || lookup(fields.flagDist, here) === 0) pen = 0;
    else if (attack >= 24) pen = Math.min(pen, 10);
    else if (piece.type === 'doctor' && lookup(fields.rescueDist, here) === 0) pen = Math.min(pen, 8);
    score -= pen;
    score -= (sq.cost || 0) * 0.04;
    return score;
  }

  function pickBest(scored, opts) {
    const floor = opts.floor == null ? OBVIOUS_FLOOR : opts.floor;
    const gap = opts.gap == null ? OBVIOUS_GAP : opts.gap;
    const band = opts.band == null ? VARIETY_BAND : opts.band;
    const list = opts.allowNonPositive ? scored.slice() : scored.filter(s => s.score > 0);
    if (!list.length) return null;
    list.sort((a, b) => b.score - a.score);
    const best = list[0];
    const second = list[1];
    if (!second || (best.score >= floor && best.score >= second.score + gap)) return best;
    const noisy = list.map(s => ({ item: s.item, score: s.score, noisy: s.score + Math.random() * NOISE }));
    noisy.sort((a, b) => b.noisy - a.noisy || b.score - a.score);
    const top = noisy[0].noisy;
    const pool = noisy.filter(s => s.noisy >= top - band);
    if (pool.length === 1) return pool[0];
    const base = pool[pool.length - 1].noisy - 0.05;
    let total = 0;
    const weights = pool.map(s => {
      const w = Math.max(0.05, s.noisy - base);
      const ww = w * w;
      total += ww;
      return ww;
    });
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) return pool[i];
    }
    return pool[0];
  }

  function planAllowance(piece) {
    return Math.max(1, 4 + E.movementModifier(piece.type, piece));
  }

  // Crossing a ladder ends the turn on that ladder square. Any other square
  // on the far level is a continuation and is not a legal destination.
  function isLegalTurnDestination(state, piece, sq) {
    const start = piece.level || 'over';
    const lv = sq.level || start;
    if (lv === start) return true;
    const ladders = E.mapOf(state).ladders || [];
    return ladders.some(([c, r]) => c === sq.col && r === sq.row);
  }

  function bestDestinationScore(state, piece, team, fields, low) {
    const reach = E.computeReachableSquares(state, piece, planAllowance(piece))
      .filter(sq => isLegalTurnDestination(state, piece, sq));
    let best = -Infinity;
    for (let i = 0; i < reach.length; i++) {
      const s = scoreDestination(state, piece, reach[i], team, fields, low);
      if (s > best) best = s;
    }
    return best;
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

  function distToAnyArea(from, areas) {
    if (!areas.length) return Infinity;
    return Math.min(...areas.map(a => distToSquares(from, a.squares)));
  }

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
    const ext = state.pieces.find(p =>
      p.team === team && p.location === 'unplaced' &&
      p.type !== 'vip' && p.type !== 'doctor' && p.type !== 'sneaker' && p.type !== 'normal');
    const extension = ext ? take(ext.type, () => rand(1)) : null;
    return { sneaker, vip, doctor, normals, extension, extensionType: ext ? ext.type : null };
  }

  function choosePieceToMove(state, team) {
    const pieces = boardPieces(state, team);
    if (!pieces.length) return null;
    const low = isRunningLow(state, team);
    const cache = new Map();
    const scored = pieces.map(p => {
      let fields = cache.get(p.type);
      if (!fields) {
        fields = buildFields(state, p);
        cache.set(p.type, fields);
      }
      let score = bestDestinationScore(state, p, team, fields, low);
      if (score === -Infinity) score = -20;
      if (score < OBVIOUS_FLOOR) {
        const ago = movesAgo(p.id);
        if (ago === 0) score -= 7;
        else if (ago === 1) score -= 3;
      }
      return { item: p, score };
    });
    const picked = pickBest(scored, { floor: OBVIOUS_FLOOR, gap: OBVIOUS_GAP, band: 8, allowNonPositive: true });
    const piece = picked ? picked.item : pieces[0];
    rememberMover(piece.id);
    return piece;
  }

  function chooseDestination(state, piece, reachable, team) {
    if (!piece || !reachable || !reachable.length) return null;
    const legal = reachable.filter(sq => isLegalTurnDestination(state, piece, sq));
    if (!legal.length) return null;
    const low = isRunningLow(state, team);
    const fields = buildFields(state, piece);
    const scored = [];
    for (let i = 0; i < legal.length; i++) {
      const sq = legal[i];
      scored.push({ item: sq, score: scoreDestination(state, piece, sq, team, fields, low) });
    }
    let bestRaw = -Infinity;
    for (let i = 0; i < scored.length; i++) if (scored[i].score > bestRaw) bestRaw = scored[i].score;
    if (!(bestRaw >= STAY_FLOOR)) return null;
    const picked = pickBest(scored, { floor: OBVIOUS_FLOOR, gap: OBVIOUS_GAP, band: VARIETY_BAND, allowNonPositive: false });
    if (!picked) return null;
    const sq = picked.item;
    return {
      col: sq.col,
      row: sq.row,
      level: sq.level || piece.level || 'over',
      assault: sq.assault || null,
    };
  }

  // `targets` is the engine's movement-path set: orthogonal steps that may
  // turn, same blocking and terrain as movement, range 3 (2 while the Archer
  // stands in a trench). Listed nearest-first. No other squares.
  function chooseArcherShot(state, piece, targets) {
    if (!E.canArcherFire(piece) || !targets || !targets.length) return null;
    const X = global.VIPExtensions;
    const open = targets.filter(t => t.enemy && !(X && X.isUnattackable(state, t.enemy)));
    if (!open.length) return null;
    const vip = open.find(t => t.enemy.type === 'vip');
    if (vip) return vip;
    let best = open[0];
    for (let i = 1; i < open.length; i++) {
      const cost = open[i].cost == null ? Infinity : open[i].cost;
      const bestCost = best.cost == null ? Infinity : best.cost;
      if (cost < bestCost) best = open[i];
    }
    return best;
  }

  function chooseItemUse(state, team, random01) {
    const X = global.VIPExtensions;
    if (!X) return null;
    const finder = state.pieces.find(p =>
      p.team === team && p.type === 'item-finder' &&
      p.location !== 'dead' && p.location !== 'unplaced');
    if (!finder || finder.itemUsed) return null;
    const legal = X.legalItems(state, finder);
    if (!legal.length) return null;
    const r = typeof random01 === 'number' ? random01 : Math.random();
    const itemId = legal[Math.min(legal.length - 1, Math.floor(r * legal.length))];
    let targetId = null;
    if (itemId === 'shield') {
      const mates = state.pieces.filter(p => p.team === team && p.location !== 'dead');
      const pick = mates[Math.min(mates.length - 1, Math.floor(r * mates.length))] || finder;
      targetId = pick.id;
    }
    return { finderId: finder.id, itemId: itemId, targetId: targetId };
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

  function nearestEnemyDist(state, from, team, piece) {
    const enemies = enemiesOf(state, team);
    if (!enemies.length) return Infinity;
    const walker = piece || { team, type: 'normal', level: from.level || 'over' };
    let best = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const d = pathDistance(state, walker, from, enemies[i]);
      if (d < best) best = d;
    }
    return best;
  }

  function choosePlacement(state, team, legalSquares) {
    if (!legalSquares.length) return null;
    const map = E.mapOf(state);
    const home = E.homeSquares(map, team);
    const homeRow = home.length ? home[0].row : 1;
    const probe = { team, type: 'normal', level: 'over' };
    let best = null, bestScore = -Infinity;
    for (const sq of legalSquares) {
      if (E.isVolcano(map, sq.col, sq.row) || E.isLava(map, sq.col, sq.row)) continue;
      const d = nearestEnemyDist(state, sq, team, probe);
      let score = (d === Infinity ? 10 : Math.min(d, 8)) + rand(2);
      if (homeRow) score -= Math.abs(sq.row - homeRow) * 0.3;
      if (score > bestScore) { bestScore = score; best = sq; }
    }
    return best || legalSquares[0];
  }

  global.VIPBot = {
    chooseSetupPlacement, choosePieceToMove, chooseDestination,
    chooseArcherShot, chooseItemUse,
    shouldAttemptRescue, chooseRescueTarget, choosePlacement,
    pathDistance, noteVisited, resetMemory,
  };
})(window);
