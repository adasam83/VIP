// VIP extensions — optional sixth pieces, agreed after map voting.
//
// A map allows extensions only when every team has at least 6 playable
// back-row squares (see VIPEngine.extensionAvailability). Both players must
// vote Yes. Each player then adds exactly one extension piece. The four
// pieces are unique: if several players choose the same one, a random
// tie-break keeps a single winner and everyone else chooses again from
// the pieces still unclaimed.
//
// Piece rules (gameplay):
//   Archer       — 2 arrows for the whole game, at most 1 per turn. May fire
//                  then move, or skip and move. A miss (aim 1–3) ends the turn.
//                  A hit (4–6) lets the target roll: 1–2 killed, 3–5 jailed,
//                  6 armor. The arrow travels like movement: orthogonal steps
//                  only, and the path may turn, up to 3 squares (2 only while
//                  the Archer stands in a trench). No diagonal steps. At 0
//                  arrows the Archer has no special ability.
//   Warrior      — movement −3 (allowance max(0, roll − 3); 0 ends the turn,
//                  same as a sneaker rolling 1 — no forced minimum step) and
//                  attack +3 on both attack and defense.
//   Item Finder  — three single-use items, but only ONE may be used for the
//                  entire game. The choice locks forever, including after
//                  Shield's 5 turns expire. If this piece is killed (not
//                  merely jailed), its effect ends immediately.
//   Magic Woman  — orthogonal teammates (not herself) get +2 move and +2
//                  attack while they are adjacent, and lose it the moment
//                  either piece steps away. She is immortal: no piece can
//                  attack, shoot, or capture her.
//
// Items:
//   War Horn — +1 movement to every piece on the finder's team, rest of game.
//   Shovel   — trench on the finder's current square. Non-VIPs may enter and
//              must leave after 3 turns. VIPs cannot enter. Occupants are
//              unattackable (no melee, no shot, no capture).
//   Shield   — given to a teammate for 5 of that team's turns. Foes get −1
//              attack against the bearer. If the bearer loses, a 6 saves them.
//
// Exposed as window.VIPExtensions. The engine calls these hooks at runtime.

(function (global) {
  'use strict';

  const PIECES = [
    {
      id: 'archer',
      name: 'Archer',
      blurb: 'Two arrows for the game. Fire at most one per turn, then move — or skip and just move.',
      bullets: [
        'Orthogonal steps only, like movement: the path may turn, up to 3 squares (2 while standing in a trench). No diagonal steps. A miss ends the turn.',
        'Hit: target rolls 1–2 killed, 3–5 jailed, 6 armor.',
        'After both arrows, the Archer fights and moves as a normal piece.',
      ],
    },
    {
      id: 'warrior',
      name: 'Warrior',
      blurb: 'Heavy armor. Very strong in a fight, and slow.',
      bullets: [
        'Movement −3. A roll of 1–3 cannot move; the turn simply ends.',
        'Attack +3 when attacking or defending.',
      ],
    },
    {
      id: 'item-finder',
      name: 'Item Finder',
      blurb: 'Carries three items and may use exactly one of them, ever.',
      bullets: [
        'War Horn, Shovel, or Shield. The choice locks for the rest of the game.',
        'If the Item Finder is killed, that item’s effect ends at once.',
      ],
    },
    {
      id: 'magic-woman',
      name: 'Magic Woman',
      blurb: 'Immortal. Adjacent teammates hit harder and move farther.',
      bullets: [
        'Teammates orthogonally beside her get +2 attack and +2 movement.',
        'The bonus ends the moment either of them steps away.',
        'No piece can attack, shoot, or capture her.',
      ],
    },
  ];

  const ITEMS = [
    {
      id: 'war-horn',
      name: 'War Horn',
      summary: '+1 movement to every piece on your team for the rest of the game.',
    },
    {
      id: 'shovel',
      name: 'Shovel',
      summary: 'Dig a trench on your square. Occupants are unattackable. Non-VIPs may stay at most 3 turns.',
    },
    {
      id: 'shield',
      name: 'Shield',
      summary: 'Shield a teammate for 5 turns. Foes get −1 attack. A 6 on a loss saves the bearer.',
    },
  ];

  const BY_PIECE = {};
  PIECES.forEach(p => { BY_PIECE[p.id] = p; });
  const BY_ITEM = {};
  ITEMS.forEach(it => { BY_ITEM[it.id] = it; });

  function pieceById(id) { return BY_PIECE[id] || null; }
  function itemById(id) { return BY_ITEM[id] || null; }

  function makePiece(team, type) {
    const piece = {
      id: team + '-' + type + '-ext',
      type: type,
      team: team,
      col: null,
      row: null,
      level: 'over',
      location: 'unplaced',
      captorTeam: null,
      trenchTurns: 0,
      shield: null,
    };
    if (type === 'archer') {
      piece.bulletsRemaining = 2;
      piece.shotsThisTurn = 0;
    }
    if (type === 'item-finder') {
      piece.itemUsed = null;
      piece.items = ITEMS.map(it => it.id);
    }
    return piece;
  }

  function resolveExtensionsVote(vote1, vote2) {
    const yes = v => v === true || v === 'yes' || v === 'Yes';
    const a = yes(vote1);
    const b = yes(vote2);
    return { votes: [a, b], extensionsEnabled: a && b };
  }

  // Uniform coin flip. Pass a unit interval from the game RNG, or omit it
  // to draw from Math.random(). true = Yes.
  function cpuExtensionsVote(random01) {
    const r = typeof random01 === 'number' ? random01 : Math.random();
    return r < 0.5;
  }

  function extensionIds() {
    return PIECES.map(p => p.id);
  }

  function unclaimedExtensionIds(claimed) {
    const taken = claimed || {};
    return extensionIds().filter(id => !taken[id]);
  }

  function unitRandom(random01) {
    if (typeof random01 === 'function') return random01();
    if (typeof random01 === 'number') return random01;
    return Math.random();
  }

  function cpuExtensionPickFrom(available, random01) {
    const pool = (available && available.length) ? available : extensionIds();
    const r = unitRandom(random01);
    const i = Math.min(pool.length - 1, Math.max(0, Math.floor(r * pool.length)));
    return pool[i];
  }

  function cpuExtensionPick(random01) {
    return cpuExtensionPickFrom(extensionIds(), random01);
  }

  function joinNames(names) {
    if (names.length <= 1) return names[0] || '';
    if (names.length === 2) return names[0] + ' and ' + names[1];
    return names.slice(0, -1).join(', ') + ', and ' + names[names.length - 1];
  }

  // One simultaneous round. `random01` is a unit interval or a function
  // that returns one; each contested piece consumes a single draw, in
  // catalog order. Contenders are ordered by `options.teams`.
  // Already-claimed pieces (options.priorClaimed, piece id -> team) are
  // illegal to take and stay with their owner.
  function resolveExtensionRound(picks, random01, options) {
    const opts = options || {};
    const source = picks || {};
    const teams = opts.teams || Object.keys(source);
    const prior = Object.assign({}, opts.priorClaimed || {});
    const seated = {};
    Object.keys(prior).forEach(piece => { seated[prior[piece]] = piece; });

    const illegal = [];
    const groups = {};
    teams.forEach(team => {
      if (seated[team]) return;
      if (!Object.prototype.hasOwnProperty.call(source, team)) return;
      const piece = source[team];
      if (!pieceById(piece)) {
        illegal.push({ team: team, piece: piece, reason: 'unknown' });
        return;
      }
      if (prior[piece]) {
        illegal.push({ team: team, piece: piece, reason: 'claimed', owner: prior[piece] });
        return;
      }
      if (!groups[piece]) groups[piece] = [];
      groups[piece].push(team);
    });

    const claimed = Object.assign({}, prior);
    const kept = {};
    const collisions = [];
    const losers = [];

    extensionIds().forEach(piece => {
      const contenders = groups[piece];
      if (!contenders || !contenders.length) return;
      if (contenders.length === 1) {
        claimed[piece] = contenders[0];
        kept[contenders[0]] = piece;
        return;
      }
      const idx = Math.min(
        contenders.length - 1,
        Math.max(0, Math.floor(unitRandom(random01) * contenders.length))
      );
      const winner = contenders[idx];
      claimed[piece] = winner;
      kept[winner] = piece;
      const lost = contenders.filter(t => t !== winner);
      collisions.push({
        piece: piece,
        contenders: contenders.slice(),
        winner: winner,
        losers: lost,
      });
      lost.forEach(t => losers.push(t));
    });

    illegal.forEach(item => {
      if (losers.indexOf(item.team) < 0 && !kept[item.team]) losers.push(item.team);
    });

    const needsRepick = teams.filter(t => losers.indexOf(t) >= 0);
    const available = unclaimedExtensionIds(claimed);
    return {
      kept: kept,
      claimed: claimed,
      collisions: collisions,
      illegal: illegal,
      needsRepick: needsRepick,
      available: available,
      done: needsRepick.length === 0,
    };
  }

  function describeExtensionTieBreak(round, nameOf) {
    const name = nameOf || function (team) { return team; };
    if (!round || !round.collisions || !round.collisions.length) return '';
    const parts = round.collisions.map(c => {
      const piece = pieceById(c.piece);
      return name(c.winner) + ' keeps ' + (piece ? piece.name : c.piece);
    });
    let msg = 'Tie-break: ' + parts.join('. ') + '.';
    const who = (round.needsRepick || []).map(name);
    if (who.length === 1) msg += ' ' + who[0] + ' must choose a different piece.';
    else if (who.length > 1) msg += ' ' + joinNames(who) + ' must each choose a different piece.';
    const open = (round.available || []).map(id => {
      const piece = pieceById(id);
      return piece ? piece.name : id;
    });
    if (open.length) msg += ' Still open: ' + open.join(', ') + '.';
    return msg;
  }

  // Repeat tie-breaks until every team holds a distinct piece.
  // options.rng: function returning a unit interval (or Math.random).
  // options.isCpu(team): CPU losers draw from the pieces still open.
  // options.repick(team, available, round): human losers. Returning a
  // claimed or unknown id stops the resolution and reports `blocked`.
  function resolveExtensionSelection(options) {
    const opts = options || {};
    const teams = (opts.teams || []).slice();
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const isCpu = opts.isCpu || function () { return false; };
    const repick = opts.repick;
    let priorClaimed = {};
    const assignments = {};
    const rounds = [];
    let current = {};
    teams.forEach(team => { current[team] = opts.picks[team]; });

    const maxRounds = teams.length + 3;
    for (let n = 0; n < maxRounds; n++) {
      const round = resolveExtensionRound(current, rng, { teams: teams, priorClaimed: priorClaimed });
      rounds.push({
        picks: Object.assign({}, current),
        kept: round.kept,
        claimed: round.claimed,
        collisions: round.collisions,
        illegal: round.illegal,
        needsRepick: round.needsRepick,
        available: round.available,
      });
      Object.keys(round.kept).forEach(team => { assignments[team] = round.kept[team]; });
      priorClaimed = round.claimed;
      if (!round.needsRepick.length) {
        return { assignments: assignments, rounds: rounds, claimed: priorClaimed, done: true };
      }
      const available = round.available.slice();
      const next = {};
      for (let i = 0; i < round.needsRepick.length; i++) {
        const team = round.needsRepick[i];
        let choice = null;
        if (isCpu(team)) choice = cpuExtensionPickFrom(available, rng);
        else if (typeof repick === 'function') choice = repick(team, available.slice(), round);
        if (!choice || available.indexOf(choice) < 0) {
          return {
            assignments: assignments,
            rounds: rounds,
            claimed: priorClaimed,
            done: false,
            blocked: {
              team: team,
              choice: choice,
              available: available.slice(),
              reason: choice ? 'claimed-or-invalid' : 'needs-human',
            },
          };
        }
        next[team] = choice;
      }
      current = next;
    }
    return { assignments: assignments, rounds: rounds, claimed: priorClaimed, done: false };
  }

  function isTrenchAt(state, col, row, level) {
    const lv = level || 'over';
    return (state && state.trenches || []).some(t =>
      t.col === col && t.row === row && (t.level || 'over') === lv);
  }

  // Magic Woman is always immortal. Anyone standing in a trench is
  // unattackable while they remain on that square. Nothing else is.
  function isUnattackable(state, piece) {
    if (!piece || piece.location !== 'board') return false;
    if (piece.type === 'magic-woman') return true;
    return isTrenchAt(state, piece.col, piece.row, piece.level);
  }

  // Archer range is 2 only when the Archer itself occupies a trench.
  // A trench nearby, under the arrow, or under the target does not count.
  function shooterInTrench(state, piece) {
    if (!piece || piece.location !== 'board') return false;
    return isTrenchAt(state, piece.col, piece.row, piece.level);
  }

  function friendlyMagicWomanAdjacent(state, piece) {
    if (!piece || piece.location !== 'board' || piece.type === 'magic-woman') return false;
    const lv = piece.level || 'over';
    return state.pieces.some(mw =>
      mw.type === 'magic-woman' &&
      mw.team === piece.team &&
      mw.location === 'board' &&
      (mw.level || 'over') === lv &&
      Math.abs(mw.col - piece.col) + Math.abs(mw.row - piece.row) === 1);
  }

  function movementBonus(state, piece) {
    if (!state || !piece) return 0;
    let bonus = 0;
    if ((state.warHorns || []).some(w => w.team === piece.team)) bonus += 1;
    if (friendlyMagicWomanAdjacent(state, piece)) bonus += 2;
    return bonus;
  }

  function attackAura(state, piece) {
    if (!state || !piece) return 0;
    return friendlyMagicWomanAdjacent(state, piece) ? 2 : 0;
  }

  function receivesAura(state, piece) {
    return friendlyMagicWomanAdjacent(state, piece);
  }

  function hasActiveShield(piece) {
    return !!(piece && piece.shield && piece.shield.turnsRemaining > 0);
  }

  function finderAlive(piece) {
    return piece && piece.type === 'item-finder' && piece.location !== 'dead' && piece.location !== 'unplaced';
  }

  function legalItems(state, finder) {
    if (!finderAlive(finder) || finder.itemUsed) return [];
    return ITEMS.filter(it => {
      if (it.id === 'shovel') return finder.location === 'board';
      return true;
    }).map(it => it.id);
  }

  function useItem(state, finderId, itemId, opts) {
    const finder = state.pieces.find(p => p.id === finderId);
    const options = opts || {};
    if (!finder || finder.type !== 'item-finder') return { ok: false, reason: 'not-finder' };
    if (finder.location === 'dead' || finder.location === 'unplaced') return { ok: false, reason: 'unavailable' };
    if (finder.itemUsed) return { ok: false, reason: 'locked' };
    if (!BY_ITEM[itemId]) return { ok: false, reason: 'bad-item' };
    if (legalItems(state, finder).indexOf(itemId) < 0) return { ok: false, reason: 'illegal' };

    if (itemId === 'shovel') {
      if (finder.location !== 'board') return { ok: false, reason: 'not-on-board' };
      const lv = finder.level || 'over';
      if (isTrenchAt(state, finder.col, finder.row, lv)) return { ok: false, reason: 'already-trench' };
      state.trenches = state.trenches || [];
      state.trenches.push({
        sourceId: finder.id,
        team: finder.team,
        col: finder.col,
        row: finder.row,
        level: lv,
      });
    } else if (itemId === 'war-horn') {
      state.warHorns = state.warHorns || [];
      state.warHorns.push({ sourceId: finder.id, team: finder.team });
    } else if (itemId === 'shield') {
      const target = state.pieces.find(p => p.id === options.targetId);
      if (!target || target.team !== finder.team || target.location === 'dead') {
        return { ok: false, reason: 'bad-target' };
      }
      target.shield = { sourceId: finder.id, turnsRemaining: 5 };
    }

    finder.itemUsed = itemId;
    return { ok: true, itemId: itemId, sourceId: finder.id };
  }

  function mustLeaveTrench(state, piece) {
    if (!piece || piece.location !== 'board') return false;
    if (!isTrenchAt(state, piece.col, piece.row, piece.level)) return false;
    return (piece.trenchTurns || 0) >= 3;
  }

  function tickEndOfTurn(state, team) {
    state.pieces.forEach(p => {
      if (p.team !== team) return;
      if (p.location === 'board' && isTrenchAt(state, p.col, p.row, p.level)) {
        p.trenchTurns = (p.trenchTurns || 0) + 1;
      } else if (p.location === 'board') {
        p.trenchTurns = 0;
      }
      if (p.shield && p.shield.turnsRemaining > 0) {
        p.shield.turnsRemaining -= 1;
        if (p.shield.turnsRemaining <= 0) p.shield = null;
      }
    });
  }

  function prepareTurn(state, team) {
    state.pieces.forEach(p => {
      if (p.team === team && p.type === 'archer') p.shotsThisTurn = 0;
    });
  }

  function onPieceDied(state, piece) {
    if (!piece || piece.type !== 'item-finder') return;
    const id = piece.id;
    const removed = (state.trenches || []).filter(t => t.sourceId === id);
    state.trenches = (state.trenches || []).filter(t => t.sourceId !== id);
    state.warHorns = (state.warHorns || []).filter(w => w.sourceId !== id);
    const squares = new Set(removed.map(t => (t.level || 'over') + ':' + t.col + ',' + t.row));
    state.pieces.forEach(p => {
      if (p.shield && p.shield.sourceId === id) p.shield = null;
      if (p.location === 'board') {
        const key = (p.level || 'over') + ':' + p.col + ',' + p.row;
        if (squares.has(key)) p.trenchTurns = 0;
      }
    });
  }

  const api = {
    PIECES, ITEMS,
    pieceById, itemById, makePiece,
    resolveExtensionsVote, cpuExtensionsVote, cpuExtensionPick,
    cpuExtensionPickFrom, unclaimedExtensionIds,
    resolveExtensionRound, resolveExtensionSelection, describeExtensionTieBreak,
    isTrenchAt, isUnattackable, shooterInTrench,
    movementBonus, attackAura, receivesAura, hasActiveShield,
    legalItems, useItem, mustLeaveTrench,
    tickEndOfTurn, prepareTurn, onPieceDied,
    friendlyMagicWomanAdjacent,
  };

  global.VIPExtensions = api;
  if (global.VIPEngine) {
    global.VIPEngine.resolveExtensionsVote = resolveExtensionsVote;
    global.VIPEngine.cpuExtensionsVote = cpuExtensionsVote;
    global.VIPEngine.cpuExtensionPick = cpuExtensionPick;
    global.VIPEngine.cpuExtensionPickFrom = cpuExtensionPickFrom;
    global.VIPEngine.unclaimedExtensionIds = unclaimedExtensionIds;
    global.VIPEngine.resolveExtensionRound = resolveExtensionRound;
    global.VIPEngine.resolveExtensionSelection = resolveExtensionSelection;
    global.VIPEngine.describeExtensionTieBreak = describeExtensionTieBreak;
    global.VIPEngine.EXTENSIONS = PIECES;
    global.VIPEngine.extensionById = pieceById;
    global.VIPEngine.ITEMS = ITEMS;
    global.VIPEngine.isUnattackable = isUnattackable;
  }
})(window);
