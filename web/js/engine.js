// VIP game rules engine — pure logic, no DOM access.
// Coordinates for 8×11 maps: (col, row), col 1–8 left→right, row 1–11 bottom→top.
// The four-player map uses row 1 at the top. See maps.js.
// Exposed as window.VIPEngine.

(function (global) {
  'use strict';

  const Maps = global.VIPMaps;
  const SOUTH = 'south', NORTH = 'north', WEST = 'west', EAST = 'east';
  const TYPES = ['vip', 'doctor', 'sneaker', 'normal'];
  const NEIGHBOR_ORDER = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // N, E, S, W (row+ is north on 8×11)
  // Archer arrows only. Movement stays on NEIGHBOR_ORDER.
  // N, NE, E, SE, S, SW, W, NW — straight lines, no bends.
  const ARCHER_DIRS = [
    [0, 1], [1, 1], [1, 0], [1, -1],
    [0, -1], [-1, -1], [-1, 0], [-1, 1],
  ];

  const CLASSIC = Maps.BY_ID.classic;
  const COLS = CLASSIC.cols;
  const ROWS = CLASSIC.rows;
  const RIVER_ROW = 6;

  function mapById(id) { return Maps.BY_ID[id] || CLASSIC; }
  function mapOf(state) { return mapById(state && state.mapId); }

  function k(c, r) { return c + ',' + r; }
  function wk(c1, r1, c2, r2) { return Maps.wk(c1, r1, c2, r2); }

  function otherTeam(team) {
    if (team === SOUTH) return NORTH;
    if (team === NORTH) return SOUTH;
    if (team === WEST) return EAST;
    if (team === EAST) return WEST;
    return null;
  }

  // A human still chooses when a quiet turn ends. A CPU turn passes on its
  // own once that side's action is finished — the other player is not asked.
  function requiresHumanTurnEnd(state) {
    if (!state || !state.turn) return true;
    return !(state.cpuTeams && state.cpuTeams.includes(state.turn));
  }

  function nextTeam(state, team) {
    const order = mapOf(state).turnOrder;
    const eliminated = state.eliminated || [];
    let i = order.indexOf(team);
    if (i < 0) i = 0;
    for (let n = 0; n < order.length; n++) {
      i = (i + 1) % order.length;
      if (!eliminated.includes(order[i])) return order[i];
    }
    return null;
  }

  function levelOf(pieceOrLevel) {
    if (!pieceOrLevel) return 'over';
    if (typeof pieceOrLevel === 'string') return pieceOrLevel;
    return pieceOrLevel.level || 'over';
  }

  function inBoard(map, col, row) {
    if (col < 1 || row < 1 || col > map.cols || row > map.rows) return false;
    if (map.void && map.void.has(k(col, row))) return false;
    return true;
  }

  function inBounds(col, row, state) {
    return inBoard(state ? mapOf(state) : CLASSIC, col, row);
  }

  function has(set, col, row) { return !!(set && set.has(k(col, row))); }

  function isHopRiver(map, col, row) { return has(map.hopRiver, col, row); }
  function isSolidRiver(map, col, row) { return has(map.solidRiver, col, row); }
  function isCenter(map, col, row) { return has(map.centerBlock, col, row); }
  function isLava(map, col, row) { return has(map.lava, col, row); }
  function isBridge(map, col, row) { return has(map.bridge, col, row); }
  function isVolcano(map, col, row) { return has(map.volcano, col, row); }
  function isRiverGraphic(map, col, row) {
    return isHopRiver(map, col, row) || isSolidRiver(map, col, row) || isCenter(map, col, row);
  }

  function onCombatLine(map, piece) {
    return !!(map.combatRow && piece && piece.row === map.combatRow && piece.location === 'board');
  }

  function territoryOf(stateOrRow, col, row) {
    // Back-compat: territoryOf(row) on the classic board.
    if (typeof stateOrRow === 'number') {
      const r = stateOrRow;
      if (r <= 5) return SOUTH;
      if (r >= 7) return NORTH;
      return null;
    }
    const map = mapOf(stateOrRow);
    if (typeof col === 'number' && row === undefined) {
      // territoryOf(state, row) — classic-style, column unused
      row = col;
      col = 1;
    }
    if (map.id === 'four') return fourTerritory(map, col, row);
    if (row <= 5) return SOUTH;
    if (row >= 7) return NORTH;
    return null;
  }

  function fourTerritory(map, col, row) {
    if (!inBoard(map, col, row)) return null;
    if (isRiverGraphic(map, col, row)) return null;
    if (row <= 4 && col >= 5 && col <= 12) return NORTH;
    if (row >= 13 && col >= 5 && col <= 12) return SOUTH;
    if (col <= 4 && row >= 5 && row <= 12) return WEST;
    if (col >= 13 && row >= 5 && row <= 12) return EAST;
    const dr = row - 8.5;
    const dc = col - 8.5;
    if (Math.abs(dr) >= Math.abs(dc)) return dr < 0 ? NORTH : SOUTH;
    return dc < 0 ? WEST : EAST;
  }

  function jailAt(state, col, row, level) {
    const map = mapOf(state);
    const lv = level || 'over';
    for (const j of map.jails) {
      if ((j.level || 'over') !== lv) continue;
      if (j.squares.some(sq => sq[0] === col && sq[1] === row)) return j;
    }
    return null;
  }

  function jailOwnedBy(state, team) {
    return mapOf(state).jails.find(j => j.owner === team) || null;
  }

  function jailFor(capturedTeam, state) {
    // Classic helper: the jail that holds `capturedTeam` is the opponent's jail.
    if (state) {
      const map = mapOf(state);
      if (map.teams.length === 2) return jailOwnedBy(state, otherTeam(capturedTeam));
    }
    if (capturedTeam === NORTH) return CLASSIC.jails[0];
    if (capturedTeam === SOUTH) return CLASSIC.jails[1];
    return null;
  }

  function sneakerAreaAt(state, col, row, level) {
    const map = mapOf(state);
    const lv = level || 'over';
    for (const a of map.sneakerAreas) {
      if ((a.level || 'over') !== lv) continue;
      if (a.squares.some(sq => sq[0] === col && sq[1] === row)) return a;
    }
    return null;
  }

  function sneakerAllowed(area, team, pieceType) {
    if (!area || pieceType !== 'sneaker') return false;
    if (area.public || area.eligible === 'any') return true;
    if (area.eligible === 'enemies') return team !== area.owner;
    return team === area.eligible;
  }

  function vipAreaAt(map, col, row) {
    for (const a of map.vipAreas || []) {
      if (a.squares.some(sq => sq[0] === col && sq[1] === row)) return a;
    }
    return null;
  }

  function isOwnFlag(map, col, row, team) {
    if (!map.flags || !map.flags[team]) return false;
    const [fc, fr] = map.flags[team];
    return fc === col && fr === row;
  }

  function isVipBanned(map, col, row, team) {
    if (!map.flagBan || !map.flagBan[team]) return false;
    return map.flagBan[team].some(sq => sq[0] === col && sq[1] === row);
  }

  function sameSquare(a, b) {
    return a && b && a[0] === b[0] && a[1] === b[1];
  }

  function linkAt(map, col, row, level) {
    const lv = level || 'over';
    if (map.portals) {
      const [a, b] = map.portals;
      if (a[0] === col && a[1] === row) return { kind: 'portal', dest: { col: b[0], row: b[1], level: lv } };
      if (b[0] === col && b[1] === row) return { kind: 'portal', dest: { col: a[0], row: a[1], level: lv } };
    }
    if (map.ladders) {
      for (const sq of map.ladders) {
        if (sq[0] === col && sq[1] === row) {
          const other = lv === 'under' ? 'over' : 'under';
          return { kind: 'ladder', dest: { col, row, level: other } };
        }
      }
    }
    return null;
  }

  function canUseLink(piece, link) {
    if (!link) return false;
    if (link.kind === 'ladder') return true;
    if (link.kind === 'portal') return piece.type === 'vip' || piece.type === 'doctor';
    return false;
  }

  function wallBetween(map, c1, r1, c2, r2) {
    if (!map.walls || map.walls.size === 0) return false;
    return map.walls.has(wk(c1, r1, c2, r2));
  }

  // Orthogonal steps stop on the wall between the two squares. A diagonal
  // step crosses the corner where four squares meet; a thick maze wall that
  // touches that corner blocks the arrow, so it cannot cut across the wall.
  function losBlocked(map, c1, r1, c2, r2) {
    const dc = c2 - c1;
    const dr = r2 - r1;
    if (dc !== 0 && dr !== 0) {
      return wallBetween(map, c1, r1, c2, r1)
        || wallBetween(map, c1, r1, c1, r2)
        || wallBetween(map, c2, r1, c2, r2)
        || wallBetween(map, c1, r2, c2, r2);
    }
    return wallBetween(map, c1, r1, c2, r2);
  }

  function wallsAround(map, col, row) {
    return {
      plus: wallBetween(map, col, row, col, row + 1),
      minus: wallBetween(map, col, row, col, row - 1),
      east: wallBetween(map, col, row, col + 1, row),
      west: wallBetween(map, col, row, col - 1, row),
    };
  }

  function movementModifier(type, piece, state) {
    // Warrior: −3. Allowance is max(0, roll − 3). Rolls of 1–3 yield 0 and
    // the turn ends with no step — the same path a sneaker uses on a roll of
    // 1. There is no forced minimum of 1, so a low roll cannot softlock.
    let mod;
    if (type === 'sneaker' && piece && piece.level === 'under') mod = 0;
    else if (type === 'doctor') mod = 1;
    else if (type === 'vip' || type === 'sneaker') mod = -1;
    else if (type === 'warrior') mod = -3;
    else mod = 0;
    if (state && piece && global.VIPExtensions) mod += global.VIPExtensions.movementBonus(state, piece);
    return mod;
  }

  function attackModifier(piece, state, opponent) {
    const map = state ? mapOf(state) : CLASSIC;
    let mod = 0;
    if (piece.type === 'doctor') mod = -1;
    else if (piece.type === 'vip') {
      if (onCombatLine(map, piece)) mod = 1;
      else {
        const home = state ? territoryOf(state, piece.col, piece.row) : territoryOf(piece.row);
        mod = home === piece.team ? 1 : 2;
      }
    } else if (piece.type === 'warrior') mod = 3;
    if (state && global.VIPExtensions) {
      mod += global.VIPExtensions.attackAura(state, piece);
      if (opponent && global.VIPExtensions.hasActiveShield(opponent)) mod -= 1;
    }
    return mod;
  }

  function computeAllowance(type, dieRoll, piece, state) {
    return Math.max(0, dieRoll + movementModifier(type, piece, state));
  }

  function createInitialState(mapId) {
    const map = mapById(mapId || 'classic');
    const reserve = {};
    map.teams.forEach(t => { reserve[t] = []; });
    return {
      phase: 'setup-' + map.teams[0],
      turn: null,
      mapId: map.id,
      pieces: [],
      reserve,
      pendingForcedFight: null,
      winner: null,
      winReason: null,
      eliminated: [],
      cpuTeams: [],
      mode: 'human',
      extensionsEnabled: false,
      extensionPicks: {},
      trenches: [],
      warHorns: [],
      log: [],
    };
  }

  function cpuTeamsFor(mapOrId, mode) {
    const map = typeof mapOrId === 'string' ? mapById(mapOrId) : mapOrId;
    if (map.teams.length === 4) {
      return mode === 'bot' ? ['north', 'west', 'east'] : ['west', 'east'];
    }
    return mode === 'bot' ? ['north'] : [];
  }

  function createMatch(mapId, mode, options) {
    const state = createInitialState(mapId);
    const map = mapOf(state);
    const opts = options || {};
    state.mode = mode || 'human';
    state.cpuTeams = cpuTeamsFor(map, state.mode);
    state.pieces = map.teams.flatMap(t => makeSquad(t));
    const availability = extensionAvailability(map.id);
    state.extensionsEnabled = !!(opts.extensionsEnabled && availability.allowed);
    if (state.extensionsEnabled && opts.picks && global.VIPExtensions) {
      map.teams.forEach(t => {
        const type = opts.picks[t];
        if (!type || !global.VIPExtensions.pieceById(type)) return;
        state.pieces.push(global.VIPExtensions.makePiece(t, type));
        state.extensionPicks[t] = type;
      });
    }
    return state;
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
          level: 'over',
          location: 'unplaced',
          captorTeam: null,
        });
      }
    };
    add('vip', 1);
    add('doctor', 1);
    add('sneaker', 1);
    add('normal', 2);
    return pieces;
  }

  function getPieceAt(state, col, row, level) {
    const lv = level || 'over';
    return state.pieces.find(p =>
      p.location === 'board' && p.col === col && p.row === row && (p.level || 'over') === lv
    ) || null;
  }

  function isProtectedSneaker(state, piece) {
    if (!piece || piece.type !== 'sneaker' || piece.location !== 'board') return false;
    const area = sneakerAreaAt(state, piece.col, piece.row, piece.level);
    if (!area || area.public) return false;
    return sneakerAllowed(area, piece.team, 'sneaker');
  }

  function fightBlocked(state, viewer, target) {
    if (!viewer || !target) return false;
    // Trench occupants and the Magic Woman cannot be attacked or captured.
    if (global.VIPExtensions && global.VIPExtensions.isUnattackable(state, target)) return true;
    if (isProtectedSneaker(state, target)) return true;
    const tArea = target.type === 'sneaker'
      ? sneakerAreaAt(state, target.col, target.row, target.level) : null;
    const vArea = viewer.type === 'sneaker'
      ? sneakerAreaAt(state, viewer.col, viewer.row, viewer.level) : null;
    const tIn = tArea && tArea.public && sneakerAllowed(tArea, target.team, 'sneaker');
    const vIn = vArea && vArea.public && sneakerAllowed(vArea, viewer.team, 'sneaker');
    if (tIn && vIn && tArea.id === vArea.id) return false;
    if (tIn && !(vIn && vArea.id === tArea.id)) return true;
    if (vIn && !(tIn && tArea.id === vArea.id)) return true;
    return false;
  }

  function adjacentEnemies(state, col, row, team, level, viewer) {
    const map = mapOf(state);
    const lv = level || (viewer && viewer.level) || 'over';
    // Never mutate `viewer` — callers pass live pieces.
    const look = {
      type: (viewer && viewer.type) || 'normal',
      team: team,
      col: col,
      row: row,
      level: lv,
      location: 'board',
    };
    const out = [];
    for (const [dc, dr] of NEIGHBOR_ORDER) {
      const nc = col + dc, nr = row + dr;
      if (!inBoard(map, nc, nr)) continue;
      if (wallBetween(map, col, row, nc, nr)) continue;
      const p = getPieceAt(state, nc, nr, lv);
      if (!p || p.team === team) continue;
      if (fightBlocked(state, look, p)) continue;
      out.push(p);
    }
    return out;
  }

  function terrainBlocks(state, piece, col, row, level) {
    const map = mapOf(state);
    const lv = level || 'over';
    if (!inBoard(map, col, row)) return true;
    if (jailAt(state, col, row, lv)) return true;
    if (isSolidRiver(map, col, row) || isHopRiver(map, col, row) || isCenter(map, col, row)) return true;
    if (isOwnFlag(map, col, row, piece.team)) return true;
    if (piece.type === 'vip' && isVipBanned(map, col, row, piece.team)) return true;
    const vip = vipAreaAt(map, col, row);
    if (vip && !(piece.type === 'vip' && piece.team === vip.owner)) return true;
    const area = sneakerAreaAt(state, col, row, lv);
    if (area && !sneakerAllowed(area, piece.team, piece.type)) return true;
    if (piece.type === 'vip' && global.VIPExtensions && global.VIPExtensions.isTrenchAt(state, col, row, lv)) return true;
    return false;
  }

  // One orthogonal step, including free river hops and portal/ladder redirects.
  // Returns null when the step is illegal. Assault steps land on the entrance
  // and carry an `assault` payload (the far square is occupied by an enemy).
  function stepFrom(state, piece, from, dc, dr) {
    const map = mapOf(state);
    const level = from.level || 'over';
    let nc = from.col + dc;
    let nr = from.row + dr;
    if (wallBetween(map, from.col, from.row, nc, nr)) return null;
    if (!inBoard(map, nc, nr) && !isCenter(map, nc, nr) && !isHopRiver(map, nc, nr)) return null;

    if (isCenter(map, nc, nr) || isHopRiver(map, nc, nr)) {
      let guard = 0;
      while ((isCenter(map, nc, nr) || isHopRiver(map, nc, nr)) && guard++ < 8) {
        nc += dc;
        nr += dr;
      }
    }

    if (!inBoard(map, nc, nr)) return null;
    if (isSolidRiver(map, nc, nr) || isHopRiver(map, nc, nr) || isCenter(map, nc, nr)) return null;

    const link = linkAt(map, nc, nr, level);
    if (link && canUseLink(piece, link)) {
      const dest = link.dest;
      const occ = getPieceAt(state, dest.col, dest.row, dest.level);
      if (occ && occ.team === piece.team) return null;
      if (occ && occ.team !== piece.team) {
        if (terrainBlocks(state, piece, nc, nr, level)) return null;
        if (global.VIPExtensions && global.VIPExtensions.isUnattackable(state, occ)) return null;
        return {
          col: nc, row: nr, level,
          assault: { enemyId: occ.id, destCol: dest.col, destRow: dest.row, destLevel: dest.level },
        };
      }
      if (terrainBlocks(state, piece, dest.col, dest.row, dest.level)) return null;
      if (getPieceAt(state, dest.col, dest.row, dest.level)) return null;
      return {
        col: dest.col, row: dest.row, level: dest.level, teleported: true,
        // A ladder spends the step and ends the turn. A portal does not.
        endsMove: link.kind === 'ladder',
        via: { col: nc, row: nr, level, transit: true },
      };
    }

    if (terrainBlocks(state, piece, nc, nr, level)) return null;
    if (getPieceAt(state, nc, nr, level)) return null;
    return { col: nc, row: nr, level };
  }

  function nodeKey(n) { return (n.level || 'over') + ':' + n.col + ',' + n.row; }

  function isOrangeSquare(map, col, row) {
    return isLava(map, col, row) || isVolcano(map, col, row);
  }

  // Lower orange count wins; equal orange count keeps the shorter path.
  function pathBetter(hazard, cost, prev) {
    if (hazard !== prev.hazard) return hazard < prev.hazard;
    return cost < prev.cost;
  }

  function popBestPath(pq) {
    let best = 0;
    for (let i = 1; i < pq.length; i++) {
      const a = pq[i];
      const b = pq[best];
      if (a.hazard < b.hazard || (a.hazard === b.hazard && a.cost < b.cost)) best = i;
    }
    return pq.splice(best, 1)[0];
  }

  // Squares a piece can reach in at most `allowance` steps.
  // When several paths fit, the one that steps on the fewest orange squares
  // (lava or volcano) is kept, and the shorter of those wins. An orange-free
  // path is therefore chosen whenever one exists inside the allowance.
  // Movement still stops on lava, an assault entrance, a ladder crossing,
  // or adjacency to an enemy.
  function exploreMoves(state, piece, allowance) {
    const map = mapOf(state);
    const start = { col: piece.col, row: piece.row, level: piece.level || 'over' };
    const startKey = nodeKey(start);
    const best = new Map();
    const startRec = {
      col: start.col, row: start.row, level: start.level,
      cost: 0, hazard: 0, lava: false, volcano: false,
      assault: null, via: null, parentKey: null,
    };
    best.set(startKey, startRec);
    const pq = [startRec];

    while (pq.length) {
      const node = popBestPath(pq);
      const key = nodeKey(node);
      if (best.get(key) !== node) continue;

      const isStart = key === startKey;
      if (!isStart) {
        const viewer = {
          type: piece.type, team: piece.team,
          col: node.col, row: node.row, level: node.level, location: 'board',
        };
        const enemies = node.assault ? [true] : adjacentEnemies(state, node.col, node.row, piece.team, node.level, viewer);
        if (node.lava || node.assault || node.endsMove || enemies.length > 0) continue;
      }

      for (const [dc, dr] of NEIGHBOR_ORDER) {
        const landed = stepFrom(state, piece, node, dc, dr);
        if (!landed) continue;
        const cost = node.cost + 1;
        if (cost > allowance) continue;
        let hazard = node.hazard;
        if (landed.via && isOrangeSquare(map, landed.via.col, landed.via.row)) hazard += 1;
        const lava = isLava(map, landed.col, landed.row);
        const volcano = isVolcano(map, landed.col, landed.row);
        if (lava || volcano) hazard += 1;
        const lkey = nodeKey(landed);
        const prev = best.get(lkey);
        if (prev && !pathBetter(hazard, cost, prev)) continue;
        const rec = {
          col: landed.col, row: landed.row, level: landed.level,
          cost, hazard, lava, volcano,
          assault: landed.assault || null,
          endsMove: !!landed.endsMove,
          via: landed.via || null,
          parentKey: key,
        };
        best.set(lkey, rec);
        pq.push(rec);
      }
    }
    return { map, best, startKey };
  }

  function computeReachableSquares(state, piece, allowance) {
    const { best, startKey } = exploreMoves(state, piece, allowance);
    const reachable = [];
    for (const [key, n] of best) {
      if (key === startKey) continue;
      reachable.push({
        col: n.col, row: n.row, level: n.level, cost: n.cost,
        hazard: n.hazard, lava: !!n.lava, volcano: !!n.volcano,
        assault: n.assault || null,
        endsMove: !!n.endsMove,
      });
    }
    return reachable;
  }

  // The first orange square of a move carries the single hazard roll.
  // Later orange squares in that same path are crossed under that one roll.
  function stampOrangeRoll(path) {
    let marked = false;
    for (const step of path) {
      if (step.volcano || step.lava) {
        step.hazardRoll = !marked;
        marked = true;
      }
    }
    return path;
  }

  function orangeHazardRolls(path) {
    if (!path) return 0;
    let rolls = 0;
    for (const step of path) if (step.hazardRoll) rolls += 1;
    return rolls;
  }

  function findPath(state, piece, destCol, destRow, destLevel, maxCost) {
    const start = { col: piece.col, row: piece.row, level: piece.level || 'over' };
    const destLv = destLevel || start.level;
    if (start.col === destCol && start.row === destRow && start.level === destLv) return [];
    const map = mapOf(state);
    const allowance = typeof maxCost === 'number' ? maxCost : map.cols * map.rows;
    const { best, startKey } = exploreMoves(state, piece, allowance);
    let key = nodeKey({ col: destCol, row: destRow, level: destLv });
    const found = best.get(key);
    if (!found) return null;
    const seq = [];
    const guard = new Set();
    while (key && key !== startKey) {
      if (guard.has(key)) return null;
      guard.add(key);
      const n = best.get(key);
      if (!n) return null;
      seq.push(n);
      key = n.parentKey;
    }
    seq.reverse();
    const path = [];
    seq.forEach(n => {
      if (n.via) {
        path.push({
          col: n.via.col, row: n.via.row, level: n.via.level, transit: true,
          lava: isLava(map, n.via.col, n.via.row),
          volcano: isVolcano(map, n.via.col, n.via.row),
        });
      }
      path.push({
        col: n.col, row: n.row, level: n.level,
        lava: !!n.lava, volcano: !!n.volcano, assault: n.assault || null,
      });
    });
    return stampOrangeRoll(path);
  }

  function isLegalTransitSquare(state, team, pieceType, col, row, level) {
    const piece = { team, type: pieceType, level: level || 'over' };
    if (terrainBlocks(state, piece, col, row, level || 'over')) return false;
    // Lava and volcano are not terrain-blocked; callers that only want
    // "could stand here" still get true for hazards.
    if (getPieceAt(state, col, row, level || 'over')) return false;
    return true;
  }

  function selectFightTarget(state, attackerCol, attackerRow, attackerTeam, die, level, viewer) {
    const enemies = adjacentEnemies(state, attackerCol, attackerRow, attackerTeam, level, viewer);
    if (enemies.length === 0) return null;
    if (enemies.length === 1) return enemies[0];
    const idx = Math.floor((die - 1) * enemies.length / 6);
    return enemies[idx];
  }

  function occupantsOf(state, jail) {
    return state.pieces.filter(p => p.location === 'jail' && p.jailId === jail.id);
  }

  function sendToJailOrReserve(state, piece, captorTeam) {
    const jail = jailOwnedBy(state, captorTeam);
    piece.captorTeam = captorTeam;
    if (!jail) {
      piece.location = 'reserve';
      piece.col = null; piece.row = null; piece.level = 'over';
      piece.jailId = null; piece.jailSlot = null;
      state.reserve[piece.team].push(piece.id);
      return { where: 'reserve' };
    }
    const occupied = occupantsOf(state, jail);
    if (occupied.length < 2) {
      const taken = new Set(occupied.map(p => p.jailSlot));
      const slot = taken.has(0) ? 1 : 0;
      piece.location = 'jail';
      piece.jailId = jail.id;
      piece.jailSlot = slot;
      piece.col = jail.squares[slot][0];
      piece.row = jail.squares[slot][1];
      piece.level = jail.level || 'over';
      return { where: 'jail', jail };
    }
    piece.location = 'reserve';
    piece.col = null; piece.row = null;
    piece.jailId = null; piece.jailSlot = null;
    piece.level = 'over';
    state.reserve[piece.team].push(piece.id);
    return { where: 'reserve', jail };
  }

  function promoteReserveIfWaiting(state, team, jail) {
    if (!jail) jail = jailFor(team, state);
    if (!jail) return null;
    const occupied = occupantsOf(state, jail);
    if (occupied.length >= 2) return null;
    const list = state.reserve[team] || [];
    const idx = list.findIndex(id => {
      const p = state.pieces.find(x => x.id === id);
      return p && p.captorTeam === jail.owner;
    });
    if (idx < 0) return null;
    const waitingId = list.splice(idx, 1)[0];
    const piece = state.pieces.find(p => p.id === waitingId);
    const taken = new Set(occupied.map(p => p.jailSlot));
    const slot = taken.has(0) ? 1 : 0;
    piece.location = 'jail';
    piece.jailId = jail.id;
    piece.jailSlot = slot;
    piece.col = jail.squares[slot][0];
    piece.row = jail.squares[slot][1];
    piece.level = jail.level || 'over';
    return piece;
  }

  function clearForcedIfStale(state) {
    const pf = state.pendingForcedFight;
    if (!pf) return;
    const a = state.pieces.find(p => p.id === pf.forcedPieceId);
    const b = state.pieces.find(p => p.id === pf.standingPieceId);
    if (!a || !b || a.location !== 'board' || b.location !== 'board' || a.team === b.team) {
      state.pendingForcedFight = null;
    }
  }

  function livingTeams(state) {
    const gone = state.eliminated || [];
    return mapOf(state).teams.filter(t => !gone.includes(t));
  }

  function noteDeath(state, piece) {
    if (piece && global.VIPExtensions) global.VIPExtensions.onPieceDied(state, piece);
  }

  function eliminatePlayer(state, loser, conqueror, reason) {
    if (!state.eliminated) state.eliminated = [];
    if (!state.eliminated.includes(loser)) state.eliminated.push(loser);
    const converted = [];
    for (const p of state.pieces) {
      if (p.team !== loser) continue;
      if (p.location === 'board' && p.type !== 'vip') {
        p.team = conqueror;
        p.convertedFrom = loser;
        converted.push(p.id);
      } else {
        p.location = 'dead';
        p.col = null; p.row = null;
        p.jailId = null; p.jailSlot = null;
        noteDeath(state, p);
      }
    }
    state.reserve[loser] = [];
    for (const t of Object.keys(state.reserve)) {
      state.reserve[t] = state.reserve[t].filter(id => {
        const p = state.pieces.find(x => x.id === id);
        return p && p.location === 'reserve';
      });
    }
    clearForcedIfStale(state);
    const left = livingTeams(state);
    if (left.length <= 1) {
      state.phase = 'gameover';
      state.winner = left[0] || conqueror;
      state.winReason = 'last-standing';
    }
    return { converted, gameOver: state.phase === 'gameover', reason };
  }

  function defeatVip(state, vip, conqueror, reason) {
    const multi = mapOf(state).teams.length > 2;
    if (multi) {
      const res = eliminatePlayer(state, vip.team, conqueror, reason);
      return { multi: true, gameOver: res.gameOver, converted: res.converted };
    }
    vip.location = 'dead';
    vip.col = null; vip.row = null;
    state.phase = 'gameover';
    state.winner = conqueror;
    state.winReason = reason || 'vip';
    return { multi: false, gameOver: true, converted: [] };
  }

  function computeFightScores(attacker, defender, attackerDie, defenderDie, state) {
    const map = state ? mapOf(state) : CLASSIC;
    const aMod = attackModifier(attacker, state, defender);
    const dMod = attackModifier(defender, state, attacker);
    const attackerScore = attackerDie + aMod;
    const defenderScore = defenderDie + dMod;
    const result = {
      attackerRoll: attackerDie, attackerScore,
      defenderRoll: defenderDie, defenderScore,
      attackerMod: aMod, defenderMod: dMod,
      winnerSide: null, tieBroken: false, needsReroll: false,
      needsDeathRoll: false,
    };
    if (attackerScore > defenderScore) {
      result.winnerSide = 'attacker';
    } else if (defenderScore > attackerScore) {
      result.winnerSide = 'defender';
    } else if (map.combatRow && onCombatLine(map, attacker) && onCombatLine(map, defender)) {
      result.needsReroll = true;
      return result;
    } else {
      result.tieBroken = true;
      result.winnerSide = tieWinner(state, map, attacker, defender);
    }
    result.needsDeathRoll = result.winnerSide === 'attacker' && defender.type !== 'vip';
    return result;
  }

  function tieWinner(state, map, attacker, defender) {
    const aLine = onCombatLine(map, attacker);
    const dLine = onCombatLine(map, defender);
    let fightTerritory;
    if (map.combatRow && aLine !== dLine) {
      const off = aLine ? defender : attacker;
      fightTerritory = state ? territoryOf(state, off.col, off.row) : territoryOf(off.row);
    } else {
      fightTerritory = state ? territoryOf(state, attacker.col, attacker.row) : territoryOf(attacker.row);
    }
    if (fightTerritory && fightTerritory === attacker.team && fightTerritory !== defender.team) return 'attacker';
    if (fightTerritory && fightTerritory === defender.team && fightTerritory !== attacker.team) return 'defender';
    // Neither (or both) is home. Defender holds the ground.
    if (fightTerritory === attacker.team) return 'attacker';
    return 'defender';
  }

  function applyFightOutcome(state, attacker, defender, winnerSide, deathDie) {
    const result = {
      attacker: attacker.id, defender: defender.id,
      winnerSide,
      loserOutcome: null,
      loserId: null,
      forcedFightSetup: null,
      gameOver: null,
      converted: null,
    };
    const loser = winnerSide === 'attacker' ? defender : attacker;
    const winner = winnerSide === 'attacker' ? attacker : defender;
    result.loserId = loser.id;

    if (global.VIPExtensions && global.VIPExtensions.isUnattackable(state, loser)) {
      result.loserOutcome = 'unattackable';
      return result;
    }

    if (loser.type === 'vip') {
      const defeated = defeatVip(state, loser, winner.team, 'vip');
      result.loserOutcome = defeated.gameOver ? 'vip-captured' : 'vip-eliminated';
      result.converted = defeated.converted;
      if (defeated.gameOver) result.gameOver = { winner: state.winner, reason: state.winReason };
      if (!defeated.gameOver) {
        const still = adjacentEnemies(state, winner.col, winner.row, winner.team, winner.level, winner);
        if (still.length > 0) {
          const nextForced = still[0];
          state.pendingForcedFight = {
            forcedPieceId: nextForced.id,
            standingPieceId: winner.id,
            forTeam: nextForced.team,
          };
          result.forcedFightSetup = { forcedPieceId: nextForced.id, standingPieceId: winner.id };
        }
      }
      return result;
    }

    if (winnerSide === 'attacker') {
      result.deathRoll = deathDie;
      if (deathDie <= 3) {
        loser.location = 'dead';
        loser.col = null; loser.row = null;
        result.loserOutcome = 'killed';
        noteDeath(state, loser);
      } else {
        const dest = sendToJailOrReserve(state, loser, winner.team);
        result.loserOutcome = dest.where;
      }
    } else {
      const dest = sendToJailOrReserve(state, loser, winner.team);
      result.loserOutcome = dest.where;
    }

    const stillAdjacent = adjacentEnemies(state, winner.col, winner.row, winner.team, winner.level, winner);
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

  function resolveFight(state, attacker, defender, attackerDie, defenderDie, deathDie, shieldDie) {
    if (global.VIPExtensions && global.VIPExtensions.isUnattackable(state, defender)) {
      return {
        blocked: true,
        reason: 'unattackable',
        winnerSide: null,
        loserOutcome: null,
        attacker: attacker && attacker.id,
        defender: defender && defender.id,
      };
    }
    const scores = computeFightScores(attacker, defender, attackerDie, defenderDie, state);
    if (scores.needsReroll) return scores;
    const loser = scores.winnerSide === 'attacker' ? defender : attacker;
    if (global.VIPExtensions && global.VIPExtensions.hasActiveShield(loser)) {
      if (shieldDie == null) {
        return Object.assign({}, scores, { needsShieldSave: true, loserId: loser.id });
      }
      if (shieldDie === 6) {
        return Object.assign({}, scores, {
          loserOutcome: 'shield-save',
          saved: true,
          shieldDie: shieldDie,
          loserId: loser.id,
        });
      }
    }
    const outcome = applyFightOutcome(state, attacker, defender, scores.winnerSide, deathDie);
    return Object.assign({}, scores, outcome, { shieldDie: shieldDie == null ? null : shieldDie });
  }

  function applyLava(state, piece) {
    const captor = otherTeam(piece.team);
    if (piece.type === 'vip') {
      const defeated = defeatVip(state, piece, captor, 'lava');
      return { outcome: 'vip-captured', gameOver: defeated.gameOver, where: null };
    }
    const dest = sendToJailOrReserve(state, piece, captor);
    return { outcome: dest.where, gameOver: false, where: dest.where };
  }

  function applyVolcano(state, piece, die) {
    const erupted = die >= 5;
    if (!erupted) return { erupted: false, died: false, gameOver: false };
    if (piece.type === 'vip') {
      const captor = otherTeam(piece.team);
      const defeated = defeatVip(state, piece, captor, 'volcano');
      noteDeath(state, piece);
      return { erupted: true, died: true, outcome: 'vip-captured', gameOver: defeated.gameOver };
    }
    piece.location = 'dead';
    piece.col = null; piece.row = null;
    noteDeath(state, piece);
    return { erupted: true, died: true, outcome: 'killed', gameOver: false };
  }

  function flagVictory(state, piece) {
    if (!piece || piece.location !== 'board') return null;
    const map = mapOf(state);
    if (!map.flags) return null;
    for (const team of map.teams) {
      if (team === piece.team) continue;
      const flag = map.flags[team];
      if (!flag) continue;
      const dist = Math.max(Math.abs(flag[0] - piece.col), Math.abs(flag[1] - piece.row));
      if (dist <= 1 && (piece.level || 'over') === 'over') return piece.team;
    }
    return null;
  }

  function applyFlagWin(state, team) {
    state.phase = 'gameover';
    state.winner = team;
    state.winReason = 'flag';
    return { winner: team, reason: 'flag' };
  }

  function rescueRollSucceeds(rescuerType, die) {
    if (rescuerType === 'doctor') return true;
    if (rescuerType === 'vip') return die >= 3;
    return die >= 5;
  }

  function jailEligibleForRescue(state, piece) {
    const map = mapOf(state);
    const lv = piece.level || 'over';
    for (const jail of map.jails) {
      if ((jail.level || 'over') !== lv) continue;
      const occupants = state.pieces.filter(p =>
        p.location === 'jail' && p.jailId === jail.id && p.team === piece.team);
      if (occupants.length === 0) continue;
      const adjacent = jail.squares.some(([jc, jr]) => {
        if (wallBetween(map, piece.col, piece.row, jc, jr)) return false;
        return Math.abs(jc - piece.col) + Math.abs(jr - piece.row) === 1;
      });
      if (adjacent) return { jail, occupants };
    }
    return null;
  }

  function isLegalPlacementSquare(state, team, pieceType, col, row, level) {
    const lv = level || 'over';
    const piece = { team, type: pieceType, level: lv };
    if (terrainBlocks(state, piece, col, row, lv)) return false;
    if (isLava(mapOf(state), col, row)) return false;
    if (territoryOf(state, col, row) !== team) return false;
    if (getPieceAt(state, col, row, lv)) return false;
    const viewer = { team, type: pieceType, col, row, level: lv, location: 'board' };
    if (adjacentEnemies(state, col, row, team, lv, viewer).length > 0) return false;
    return true;
  }

  function performRescue(state, freedPiece, rescuerPos, freedPos) {
    const jail = mapOf(state).jails.find(j => j.id === freedPiece.jailId) || null;
    freedPiece.location = 'board';
    freedPiece.jailId = null; freedPiece.jailSlot = null;
    freedPiece.captorTeam = null;
    freedPiece.col = freedPos.col; freedPiece.row = freedPos.row;
    freedPiece.level = freedPos.level || 'over';
    promoteReserveIfWaiting(state, freedPiece.team, jail);
  }

  function homeSquares(map, team) {
    const spec = map.home[team];
    const squares = [];
    if (!spec) return squares;
    if (spec.row) {
      for (let c = spec.cols[0]; c <= spec.cols[1]; c++) {
        if (inBoard(map, c, spec.row)) squares.push({ col: c, row: spec.row });
      }
    } else if (spec.col) {
      for (let r = spec.rows[0]; r <= spec.rows[1]; r++) {
        if (inBoard(map, spec.col, r)) squares.push({ col: spec.col, row: r });
      }
    }
    return squares;
  }

  function isSetupSquareLegal(col, row, team, state, pieceType) {
    const map = state ? mapOf(state) : CLASSIC;
    const onHome = homeSquares(map, team).some(s => s.col === col && s.row === row);
    if (!onHome) return false;
    if (state ? jailAt(state, col, row, 'over') : null) return false;
    if (!state) {
      // Classic direct call used by older callers: jail squares on the home row.
      if (CLASSIC.jails.some(j => j.squares.some(sq => sq[0] === col && sq[1] === row))) return false;
    }
    if (isOwnFlag(map, col, row, team)) return false;
    if (pieceType === 'vip' && isVipBanned(map, col, row, team)) return false;
    return true;
  }

  function legalSetupSquares(state, team, pieceType) {
    const map = mapOf(state);
    return homeSquares(map, team).filter(s =>
      isSetupSquareLegal(s.col, s.row, team, state, pieceType) &&
      !getPieceAt(state, s.col, s.row, 'over')
    );
  }

  function squareKind(map, col, row, level) {
    const lv = level || 'over';
    if (!inBoard(map, col, row)) return 'void';
    const jail = map.jails.find(j => (j.level || 'over') === lv && j.squares.some(sq => sq[0] === col && sq[1] === row));
    if (jail) return 'jail';
    if (map.flags) {
      for (const team of Object.keys(map.flags)) {
        const f = map.flags[team];
        if (f[0] === col && f[1] === row) return 'flag';
      }
    }
    if (isLava(map, col, row)) return 'lava';
    if (isBridge(map, col, row)) return 'bridge';
    if (isVolcano(map, col, row)) return 'volcano';
    if (map.portals && map.portals.some(p => p[0] === col && p[1] === row)) return 'portal';
    if (map.ladders && map.ladders.some(p => p[0] === col && p[1] === row)) return 'ladder';
    const vip = vipAreaAt(map, col, row);
    if (vip) return 'vip-area';
    const area = map.sneakerAreas.find(a => (a.level || 'over') === lv && a.squares.some(sq => sq[0] === col && sq[1] === row));
    if (area) return area.public ? 'sneaker-public' : 'sneaker';
    if (isRiverGraphic(map, col, row)) return isCenter(map, col, row) ? 'river-center' : 'river';
    const homeTeam = Object.keys(map.home).find(t => homeSquares(map, t).some(s => s.col === col && s.row === row));
    if (homeTeam) return 'home-' + homeTeam;
    return 'default';
  }

  function extensionAvailability(mapId) {
    const map = mapById(mapId);
    const scratch = { mapId: map.id, pieces: [] };
    const byTeam = {};
    let min = Infinity;
    map.teams.forEach(team => {
      const n = homeSquares(map, team).filter(s => {
        if (!isSetupSquareLegal(s.col, s.row, team, scratch, 'normal')) return false;
        const area = sneakerAreaAt(scratch, s.col, s.row, 'over');
        if (area && !sneakerAllowed(area, team, 'normal')) return false;
        return true;
      }).length;
      byTeam[team] = n;
      if (n < min) min = n;
    });
    if (!isFinite(min)) min = 0;
    return { mapId: map.id, allowed: min >= 6, min: min, byTeam: byTeam };
  }

  function backRowCapacity(mapId, team) {
    return extensionAvailability(mapId).byTeam[team] || 0;
  }

  // Steps along one straight line. 3, or 2 only while the shooter stands in a trench.
  function archerRange(state, piece) {
    if (global.VIPExtensions && global.VIPExtensions.shooterInTrench(state, piece)) return 2;
    return 3;
  }

  function canArcherFire(piece) {
    return !!(piece && piece.type === 'archer' && piece.location === 'board' &&
      (piece.bulletsRemaining || 0) > 0 && (piece.shotsThisTurn || 0) < 1);
  }

  function bulletAdvance(state, piece, from, dc, dr) {
    const map = mapOf(state);
    const level = from.level || 'over';
    let nc = from.col + dc;
    let nr = from.row + dr;
    if (losBlocked(map, from.col, from.row, nc, nr)) return null;
    if (!inBoard(map, nc, nr) && !isCenter(map, nc, nr) && !isHopRiver(map, nc, nr)) return null;
    if (isCenter(map, nc, nr) || isHopRiver(map, nc, nr)) {
      let guard = 0;
      while ((isCenter(map, nc, nr) || isHopRiver(map, nc, nr)) && guard++ < 8) {
        const pc = nc;
        const pr = nr;
        nc += dc;
        nr += dr;
        if (losBlocked(map, pc, pr, nc, nr)) return null;
      }
    }
    if (!inBoard(map, nc, nr)) return null;
    if (isSolidRiver(map, nc, nr) || isHopRiver(map, nc, nr) || isCenter(map, nc, nr)) return null;
    const occ = getPieceAt(state, nc, nr, level);
    if (occ) {
      if (global.VIPExtensions && global.VIPExtensions.isUnattackable(state, occ)) {
        return { blocked: true, unattackable: true };
      }
      if (occ.team === piece.team || occ.id === piece.id) return { blocked: true };
      return { col: nc, row: nr, level: level, enemy: occ };
    }
    if (terrainBlocks(state, piece, nc, nr, level)) return { blocked: true };
    return { col: nc, row: nr, level: level };
  }

  function archerTargets(state, piece) {
    const range = archerRange(state, piece);
    const origin = { col: piece.col, row: piece.row, level: piece.level || 'over' };
    const rays = [];
    const targets = [];
    if (!piece || piece.location !== 'board') return { range: range, rays: rays, targets: targets };
    for (const [dc, dr] of ARCHER_DIRS) {
      const squares = [];
      let cursor = origin;
      let enemy = null;
      for (let step = 0; step < range; step++) {
        const next = bulletAdvance(state, piece, cursor, dc, dr);
        if (!next || next.blocked) break;
        squares.push({
          col: next.col, row: next.row, level: next.level,
          enemyId: next.enemy ? next.enemy.id : null,
        });
        if (next.enemy) { enemy = next.enemy; break; }
        cursor = next;
      }
      if (!squares.length) continue;
      const ray = { dc: dc, dr: dr, squares: squares, enemy: enemy };
      rays.push(ray);
      if (enemy) {
        targets.push({
          enemy: enemy,
          col: enemy.col,
          row: enemy.row,
          level: enemy.level || 'over',
          squares: squares,
        });
      }
    }
    return { range: range, rays: rays, targets: targets };
  }

  function resolveArcherShot(state, archer, target, aimDie, armorDie) {
    if (!archer || archer.type !== 'archer') return { ok: false, reason: 'not-archer' };
    if ((archer.bulletsRemaining || 0) <= 0) return { ok: false, reason: 'empty' };
    if ((archer.shotsThisTurn || 0) >= 1) return { ok: false, reason: 'cap' };
    if (archer.location !== 'board') return { ok: false, reason: 'off-board' };

    let enemy = null;
    if (target) {
      const id = target.id || target;
      enemy = state.pieces.find(p => p.id === id) || null;
      if (!enemy || enemy.location !== 'board') return { ok: false, reason: 'missing-target' };
      if (global.VIPExtensions && global.VIPExtensions.isUnattackable(state, enemy)) {
        return { ok: false, reason: 'unattackable' };
      }
      const info = archerTargets(state, archer);
      if (!info.targets.some(t => t.enemy.id === enemy.id)) return { ok: false, reason: 'out-of-range' };
    }

    archer.bulletsRemaining -= 1;
    archer.shotsThisTurn = (archer.shotsThisTurn || 0) + 1;
    const left = archer.bulletsRemaining;

    if (!enemy) return { ok: true, result: 'spent', turnEnds: false, bulletsRemaining: left };

    const aim = aimDie;
    if (aim <= 3) {
      return { ok: true, result: 'miss', aimDie: aim, turnEnds: true, bulletsRemaining: left };
    }
    const armor = armorDie;
    if (armor <= 2) {
      if (enemy.type === 'vip') {
        const defeated = defeatVip(state, enemy, archer.team, 'arrow');
        noteDeath(state, enemy);
        return {
          ok: true, result: 'killed',
          outcome: defeated.gameOver ? 'vip-captured' : 'vip-eliminated',
          aimDie: aim, armorDie: armor, turnEnds: false,
          gameOver: !!defeated.gameOver, bulletsRemaining: left,
        };
      }
      enemy.location = 'dead';
      enemy.col = null;
      enemy.row = null;
      noteDeath(state, enemy);
      return { ok: true, result: 'killed', outcome: 'killed', aimDie: aim, armorDie: armor, turnEnds: false, bulletsRemaining: left };
    }
    if (armor <= 5) {
      const dest = sendToJailOrReserve(state, enemy, archer.team);
      return { ok: true, result: 'jail', outcome: dest.where, aimDie: aim, armorDie: armor, turnEnds: false, bulletsRemaining: left };
    }
    return { ok: true, result: 'armor', aimDie: aim, armorDie: armor, turnEnds: false, bulletsRemaining: left };
  }

  function resolveMapVote(vote1, vote2, random01) {
    const r = typeof random01 === 'number' ? random01 : 0;
    if (vote1 === vote2) {
      return { mapId: vote1, decidedBy: 'agreement', votes: [vote1, vote2] };
    }
    const mapId = r < 0.5 ? vote1 : vote2;
    return { mapId, decidedBy: 'random', votes: [vote1, vote2] };
  }

  // Last map the CPU voted for. A fresh page starts with no memory, then each
  // vote is a uniform draw across every map that is not the previous vote.
  let lastCpuMapVote = null;

  function cpuMapVote(random01) {
    const maps = Maps.ORDER;
    const n = maps.length;
    const r1 = typeof random01 === 'number' ? random01 : Math.random();
    let i = Math.floor(r1 * n);
    if (i < 0) i = 0;
    if (i >= n) i = n - 1;
    if (n > 1 && maps[i].id === lastCpuMapVote) {
      // A passed-in roll stays deterministic: shift it, then bump if it collides.
      const r2 = typeof random01 === 'number' ? (r1 + 0.37) % 1 : Math.random();
      let j = Math.floor(r2 * n);
      if (j < 0) j = 0;
      if (j >= n) j = n - 1;
      if (maps[j].id === lastCpuMapVote) j = (i + 1) % n;
      i = j;
    }
    lastCpuMapVote = maps[i].id;
    return lastCpuMapVote;
  }

  function resetCpuMapVote() { lastCpuMapVote = null; }

  function enemyFlags(state, team) {
    const map = mapOf(state);
    if (!map.flags) return [];
    return map.teams
      .filter(t => t !== team && map.flags[t])
      .map(t => ({ team: t, col: map.flags[t][0], row: map.flags[t][1] }));
  }

  // Classic exports kept for the renderer and any caller that still expects them.
  const JAILS = {
    southSide: { id: 'southJail', squares: [[7, 1], [8, 1]], holds: NORTH, owner: SOUTH },
    northSide: { id: 'northJail', squares: [[1, 11], [2, 11]], holds: SOUTH, owner: NORTH },
  };
  const SNEAKER_AREAS = CLASSIC.sneakerAreas.map(a => ({
    id: a.id, squares: a.squares, eligible: a.eligible,
  }));

  global.VIPEngine = {
    COLS, ROWS, RIVER_ROW, SOUTH, NORTH, WEST, EAST, TYPES,
    JAILS, SNEAKER_AREAS, NEIGHBOR_ORDER,
    mapById, mapOf, otherTeam, nextTeam, requiresHumanTurnEnd, inBounds, inBoard, territoryOf,
    jailAt, jailFor, jailOwnedBy, sneakerAreaAt, sneakerAllowed,
    movementModifier, attackModifier, computeAllowance,
    createInitialState, createMatch, cpuTeamsFor, makeSquad,
    getPieceAt, isProtectedSneaker, fightBlocked, adjacentEnemies,
    isLegalTransitSquare, computeReachableSquares, findPath, orangeHazardRolls, stepFrom,
    selectFightTarget, resolveFight, computeFightScores, applyFightOutcome,
    applyLava, applyVolcano, flagVictory, applyFlagWin, eliminatePlayer,
    rescueRollSucceeds, jailEligibleForRescue,
    isLegalPlacementSquare, performRescue, sendToJailOrReserve,
    promoteReserveIfWaiting, isSetupSquareLegal, legalSetupSquares, homeSquares,
    squareKind, wallsAround, wallBetween, isLava, isVolcano, isBridge, onCombatLine,
    resolveMapVote, cpuMapVote, resetCpuMapVote, enemyFlags, linkAt, canUseLink,
    extensionAvailability, backRowCapacity,
    archerRange, canArcherFire, archerTargets, resolveArcherShot, noteDeath,
    MAP_IDS: Maps.ORDER.map(m => m.id),
    MAPS: Maps.ORDER,
  };
})(window);
