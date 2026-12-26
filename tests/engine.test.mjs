// Engine tests for classic rules, map voting, and the seven variant maps.
// Run: node --test tests/engine.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function load() {
  const window = {};
  const context = vm.createContext({ window, console, Math });
  vm.runInContext(fs.readFileSync(path.join(root, 'web/js/maps.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(root, 'web/js/engine.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(root, 'web/js/extensions.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(root, 'web/js/bot.js'), 'utf8'), context);
  return { E: window.VIPEngine, Bot: window.VIPBot, Maps: window.VIPMaps, X: window.VIPExtensions };
}

const { E, Bot, X } = load();

function j(v) { return JSON.stringify(v); }

function piece(state, id) { return state.pieces.find(p => p.id === id); }

function put(state, id, col, row, level) {
  const p = piece(state, id);
  p.location = 'board';
  p.col = col;
  p.row = row;
  p.level = level || 'over';
  return p;
}

function reachableHas(list, col, row, level) {
  const lv = level || 'over';
  return list.some(s => s.col === col && s.row === row && (s.level || 'over') === lv);
}

test('eight maps are registered and classic geometry is unchanged', () => {
  assert.equal(j(E.MAP_IDS), j(['classic', 'flag', 'maze', 'lava', 'volcano', 'portal', 'underground', 'four']));
  const classic = E.mapById('classic');
  assert.equal(classic.cols, 8);
  assert.equal(classic.rows, 11);
  assert.equal(j(classic.jails[0].squares), j([[7, 1], [8, 1]]));
  assert.equal(j(classic.jails[1].squares), j([[1, 11], [2, 11]]));
  assert.equal(classic.sneakerAreas[0].eligible, 'north');
  assert.equal(classic.sneakerAreas[1].eligible, 'south');
});

test('map vote agrees, otherwise picks one of the two votes', () => {
  const same = E.resolveMapVote('maze', 'maze', 0.9);
  assert.equal(same.mapId, 'maze');
  assert.equal(same.decidedBy, 'agreement');

  const low = E.resolveMapVote('flag', 'volcano', 0.0);
  const high = E.resolveMapVote('flag', 'volcano', 0.5);
  const mid = E.resolveMapVote('flag', 'volcano', 0.49);
  assert.equal(low.mapId, 'flag');
  assert.equal(mid.mapId, 'flag');
  assert.equal(high.mapId, 'volcano');
  assert.equal(low.decidedBy, 'random');
  [low, high, mid].forEach(r => {
    assert.ok(r.votes.includes(r.mapId));
    assert.equal(r.votes.length, 2);
  });

  E.resetCpuMapVote();
  assert.equal(E.cpuMapVote(0), 'classic');
  assert.equal(E.cpuMapVote(0.999), 'four');
  // The same roll must not stick on Four again while that vote is the previous one.
  assert.notEqual(E.cpuMapVote(0.999), 'four');

  E.resetCpuMapVote();
  for (let i = 0; i < 20; i++) {
    const id = E.cpuMapVote(i / 20);
    assert.ok(E.MAP_IDS.includes(id));
  }
});

test('CPU map votes vary across games and never repeat back to back', () => {
  E.resetCpuMapVote();
  const votes = [];
  for (let i = 0; i < 80; i++) votes.push(E.cpuMapVote());
  const uniq = new Set(votes);
  assert.equal(uniq.size, E.MAP_IDS.length, 'expected every map, got ' + [...uniq].join(','));
  votes.forEach(id => assert.ok(E.MAP_IDS.includes(id)));
  for (let i = 1; i < votes.length; i++) {
    assert.notEqual(votes[i], votes[i - 1]);
  }
  E.resetCpuMapVote();
  assert.equal(E.cpuMapVote(0), 'classic');
  assert.notEqual(E.cpuMapVote(0), 'classic');
});

test('four-player selection adds two CPUs, or three when the human is alone', () => {
  assert.equal(j(E.cpuTeamsFor('classic', 'human')), j([]));
  assert.equal(j(E.cpuTeamsFor('classic', 'bot')), j(['north']));
  assert.equal(j(E.cpuTeamsFor('four', 'human')), j(['west', 'east']));
  assert.equal(j(E.cpuTeamsFor('four', 'bot')), j(['north', 'west', 'east']));
  const match = E.createMatch('four', 'human');
  assert.equal(match.pieces.length, 20);
  assert.equal(j(match.cpuTeams), j(['west', 'east']));
});

test('classic movement, river hop, jails, and sneaker protection', () => {
  const state = E.createMatch('classic', 'human');
  const sneaker = put(state, 'north-sneaker-2', 1, 5);
  const reach = E.computeReachableSquares(state, sneaker, 1);
  assert.ok(reachableHas(reach, 1, 7));
  assert.ok(!reachableHas(reach, 1, 6));

  const normal = put(state, 'south-normal-3', 3, 2);
  const blocked = E.computeReachableSquares(state, normal, 6);
  assert.ok(!blocked.some(s => s.col === 7 && s.row === 1));
  assert.ok(!blocked.some(s => s.row === 6));
  assert.ok(!blocked.some(s => s.col === 1 && (s.row === 3 || s.row === 4)));

  put(state, 'north-sneaker-2', 1, 3);
  const hunter = put(state, 'south-normal-4', 1, 2);
  assert.equal(E.adjacentEnemies(state, hunter.col, hunter.row, hunter.team, 'over', hunter).length, 0);
  assert.equal(E.isProtectedSneaker(state, piece(state, 'north-sneaker-2')), true);

  assert.equal(E.movementModifier('doctor'), 1);
  assert.equal(E.movementModifier('vip'), -1);
  assert.equal(E.movementModifier('sneaker'), -1);
  assert.equal(E.movementModifier('normal'), 0);
  assert.equal(E.computeAllowance('sneaker', 1), 0);
  assert.equal(E.computeAllowance('doctor', 4), 5);
});

test('classic combat modifiers, tie-break, jail capacity, VIP loss, forced fight', () => {
  const state = E.createMatch('classic', 'human');
  const southVip = put(state, 'south-vip-0', 4, 2);
  const northVip = put(state, 'north-vip-0', 4, 9);
  assert.equal(E.attackModifier(southVip, state), 1);
  assert.equal(E.attackModifier(northVip, state), 1);
  northVip.row = 3;
  assert.equal(E.attackModifier(northVip, state), 2);
  const doctor = put(state, 'south-doctor-1', 2, 2);
  assert.equal(E.attackModifier(doctor, state), -1);

  const atk = put(state, 'south-normal-3', 5, 4);
  const def = put(state, 'north-normal-3', 5, 5);
  const tied = E.computeFightScores(atk, def, 4, 4, state);
  assert.equal(tied.tieBroken, true);
  assert.equal(tied.winnerSide, 'attacker');

  const northA = put(state, 'north-normal-4', 6, 4);
  const southD = put(state, 'south-normal-4', 6, 3);
  const tied2 = E.computeFightScores(northA, southD, 3, 3, state);
  assert.equal(tied2.winnerSide, 'defender');

  const outcome = E.resolveFight(state, atk, def, 6, 1, 2);
  assert.equal(outcome.winnerSide, 'attacker');
  assert.equal(outcome.loserOutcome, 'killed');

  const a2 = put(state, 'south-doctor-1', 2, 4);
  const d2 = put(state, 'north-doctor-1', 2, 5);
  const jailed = E.resolveFight(state, a2, d2, 6, 1, 6);
  assert.equal(jailed.loserOutcome, 'jail');
  assert.equal(d2.location, 'jail');
  assert.equal(d2.col, 7);
  assert.equal(d2.row, 1);

  const a3 = put(state, 'south-sneaker-2', 3, 4);
  const d3 = put(state, 'north-sneaker-2', 3, 5);
  E.resolveFight(state, a3, d3, 6, 1, 6);
  const a4 = put(state, 'north-vip-0', 4, 8);
  // third north piece: both jail slots full -> reserve
  const extra = put(state, 'north-normal-3', 4, 5);
  extra.location = 'board';
  const res = E.resolveFight(state, a4.team ? put(state, 'south-vip-0', 4, 4) : null, extra, 6, 1, 6);
  assert.equal(res.loserOutcome, 'reserve');
  assert.ok(state.reserve.north.includes(extra.id));

  const vipFight = E.resolveFight(
    state,
    put(state, 'south-normal-4', 8, 4),
    put(state, 'north-vip-0', 8, 5),
    6, 1, 1,
  );
  assert.equal(vipFight.loserOutcome, 'vip-captured');
  assert.equal(state.phase, 'gameover');
  assert.equal(state.winner, 'south');
  assert.equal(state.winReason, 'vip');

  const state2 = E.createMatch('classic', 'human');
  const winner = put(state2, 'south-normal-3', 4, 5);
  const loser = put(state2, 'north-normal-3', 4, 4);
  const other = put(state2, 'north-doctor-1', 5, 5);
  const chained = E.resolveFight(state2, winner, loser, 6, 1, 2);
  assert.ok(chained.forcedFightSetup);
  assert.equal(state2.pendingForcedFight.forcedPieceId, other.id);
  assert.equal(state2.pendingForcedFight.standingPieceId, winner.id);

  const foes = [];
  const hunter = put(state2, 'south-doctor-1', 2, 2);
  foes.push(put(state2, 'north-sneaker-2', 2, 3));
  // rebuild a clean target-order check
  const state3 = E.createMatch('classic', 'human');
  const h = put(state3, 'south-normal-3', 4, 4);
  put(state3, 'north-normal-3', 4, 5); // north
  put(state3, 'north-normal-4', 5, 4); // east
  assert.equal(E.selectFightTarget(state3, 4, 4, 'south', 1, 'over', h).id, 'north-normal-3');
  assert.equal(E.selectFightTarget(state3, 4, 4, 'south', 4, 'over', h).id, 'north-normal-4');
  assert.equal(E.selectFightTarget(state3, 4, 4, 'south', 6, 'over', h).id, 'north-normal-4');
});

test('flag: own flag and VIP ban, diagonal and orthogonal wins', () => {
  const state = E.createMatch('flag', 'human');
  const map = E.mapOf(state);
  assert.equal(j(map.flags.south), j([1, 1]));
  assert.equal(j(map.flags.north), j([8, 11]));
  assert.equal(j(map.flagBan.south), j([[1, 2], [2, 2], [2, 1]]));
  assert.equal(j(map.flagBan.north), j([[7, 11], [7, 10], [8, 10]]));

  assert.equal(E.isSetupSquareLegal(1, 1, 'south', state, 'normal'), false);
  assert.equal(E.isSetupSquareLegal(2, 1, 'south', state, 'vip'), false);
  assert.equal(E.isSetupSquareLegal(2, 1, 'south', state, 'normal'), true);
  assert.equal(E.isSetupSquareLegal(3, 1, 'south', state, 'vip'), true);
  assert.equal(E.isSetupSquareLegal(8, 11, 'north', state, 'sneaker'), false);
  assert.equal(E.isSetupSquareLegal(7, 11, 'north', state, 'vip'), false);

  const mover = put(state, 'south-normal-3', 1, 2);
  const reach = E.computeReachableSquares(state, mover, 1);
  assert.ok(!reachableHas(reach, 1, 1), 'cannot step on own flag');

  const ban = put(state, 'south-vip-0', 3, 2);
  const vipReach = E.computeReachableSquares(state, ban, 2);
  assert.ok(!vipReach.some(s => s.col === 2 && s.row === 1));
  assert.ok(!vipReach.some(s => s.col === 2 && s.row === 2));
  assert.ok(!vipReach.some(s => s.col === 1 && s.row === 2));

  const diagonal = put(state, 'south-doctor-1', 7, 10);
  assert.equal(E.flagVictory(state, diagonal), 'south');
  const orthogonal = put(state, 'north-normal-3', 2, 1);
  assert.equal(E.flagVictory(state, orthogonal), 'north');
  const far = put(state, 'south-sneaker-2', 4, 4);
  assert.equal(E.flagVictory(state, far), null);

  E.applyFlagWin(state, 'south');
  assert.equal(state.phase, 'gameover');
  assert.equal(state.winReason, 'flag');
  assert.equal(state.winner, 'south');
});

test('maze walls block movement and fights and mirror across the board', () => {
  const state = E.createMatch('maze', 'human');
  const map = E.mapOf(state);
  assert.equal(map.walls.size, 40);
  assert.equal(E.wallBetween(map, 1, 11, 1, 10), true);
  assert.equal(E.wallBetween(map, 8, 2, 8, 1), true);
  // Sneaker alcove edge is not a wall (engine 8,8 beside 7,8).
  assert.equal(E.wallBetween(map, 8, 8, 7, 8), false);
  assert.equal(E.wallBetween(map, 8, 7, 7, 7), false);

  map.walls.forEach(edge => {
    const [a, b] = edge.split('|');
    const [c1, r1] = a.split(',').map(Number);
    const [c2, r2] = b.split(',').map(Number);
    const mc1 = 9 - c1, mr1 = 12 - r1, mc2 = 9 - c2, mr2 = 12 - r2;
    assert.equal(E.wallBetween(map, mc1, mr1, mc2, mr2), true, edge);
  });

  const walker = put(state, 'south-normal-3', 1, 11);
  const reach = E.computeReachableSquares(state, walker, 1);
  assert.ok(!reachableHas(reach, 1, 10));
  assert.ok(reachableHas(reach, 2, 11));

  put(state, 'north-normal-3', 1, 10);
  assert.equal(E.adjacentEnemies(state, 1, 11, 'south', 'over', walker).length, 0);

  assert.equal(j(map.jails.find(j => j.owner === 'north').squares.map(s => s.join(',')).sort()), j(['1,9', '2,9']));
  assert.equal(E.squareKind(map, 8, 8), 'sneaker');
  assert.equal(E.squareKind(map, 1, 9), 'jail');
});

test('lava bridge hazards and bridge combat', () => {
  const state = E.createMatch('lava', 'human');
  const map = E.mapOf(state);
  assert.equal(E.isLava(map, 3, 6), true);
  assert.equal(E.isLava(map, 4, 6), false);
  assert.equal(E.isBridge(map, 4, 6), true);
  assert.equal(E.isBridge(map, 5, 6), true);
  assert.equal(map.hopRiver.size, 0);

  const victim = put(state, 'south-normal-3', 3, 5);
  const reach = E.computeReachableSquares(state, victim, 1);
  assert.ok(reach.some(s => s.col === 3 && s.row === 6 && s.lava));
  const stepped = put(state, 'south-normal-4', 1, 6);
  const lava = E.applyLava(state, stepped);
  assert.equal(lava.outcome, 'jail');
  assert.equal(stepped.location, 'jail');
  assert.equal(stepped.level, 'over');
  const northJail = map.jails.find(j => j.owner === 'north');
  assert.ok(northJail.squares.some(s => s[0] === stepped.col && s[1] === stepped.row));

  const vip = put(state, 'south-vip-0', 2, 6);
  const doom = E.applyLava(state, vip);
  assert.equal(doom.outcome, 'vip-captured');
  assert.equal(state.winner, 'north');
  assert.equal(state.winReason, 'lava');

  const state2 = E.createMatch('lava', 'human');
  const bridgeVip = put(state2, 'north-vip-0', 4, 6);
  assert.equal(E.attackModifier(bridgeVip, state2), 1);
  const off = put(state2, 'south-normal-3', 4, 5);
  const tie = E.computeFightScores(bridgeVip, off, 3, 4, state2);
  assert.equal(tie.attackerScore, tie.defenderScore);
  assert.equal(tie.needsReroll, false);
  assert.equal(tie.winnerSide, 'defender');

  const bothA = put(state2, 'south-normal-4', 5, 6);
  const bothB = put(state2, 'north-normal-3', 5, 5);
  // move north normal onto the bridge too
  bothB.row = 6;
  bothB.col = 4;
  bridgeVip.location = 'dead';
  const draw = E.computeFightScores(bothA, bothB, 4, 4, state2);
  assert.equal(draw.needsReroll, true);
  assert.equal(draw.winnerSide, null);

  const homeVip = put(state2, 'south-vip-0', 2, 3);
  homeVip.location = 'board';
  assert.equal(E.attackModifier(homeVip, state2), 1);
});

test('volcano eruption and middle-line combat', () => {
  const state = E.createMatch('volcano', 'human');
  const map = E.mapOf(state);
  assert.equal(E.isVolcano(map, 3, 11), true);
  assert.equal(E.isVolcano(map, 5, 9), true);
  assert.equal(E.isVolcano(map, 4, 3), true);
  assert.equal(E.isVolcano(map, 6, 1), true);
  assert.equal(E.isVolcano(map, 1, 7), true);
  assert.equal(E.isVolcano(map, 2, 7), false);
  assert.equal(E.isVolcano(map, 4, 5), false);
  assert.equal(E.isVolcano(map, 8, 5), false);
  for (let c = 1; c <= 8; c++) assert.equal(E.isVolcano(map, c, 6), true);

  const pawn = put(state, 'south-normal-3', 4, 6);
  const calm = E.applyVolcano(state, pawn, 4);
  assert.equal(calm.erupted, false);
  assert.equal(calm.died, false);
  assert.equal(calm.gameOver, false);
  assert.equal(pawn.location, 'board');
  const dead = E.applyVolcano(state, pawn, 5);
  assert.equal(dead.died, true);
  assert.equal(pawn.location, 'dead');

  const state2 = E.createMatch('volcano', 'human');
  const vip = put(state2, 'north-vip-0', 6, 6);
  assert.equal(E.attackModifier(vip, state2), 1);
  const boom = E.applyVolcano(state2, vip, 6);
  assert.equal(boom.outcome, 'vip-captured');
  assert.equal(state2.winReason, 'volcano');
  assert.equal(state2.winner, 'south');

  const state3 = E.createMatch('volcano', 'human');
  const a = put(state3, 'south-normal-3', 3, 6);
  const b = put(state3, 'north-normal-3', 4, 6);
  assert.equal(E.computeFightScores(a, b, 2, 2, state3).needsReroll, true);
  const off = put(state3, 'north-doctor-1', 3, 7);
  const mixed = E.computeFightScores(a, off, 5, 4, state3);
  // doctor is -1, so this may not tie. Force a tie with known mods: both normal.
  const c = put(state3, 'north-normal-4', 2, 7);
  const mixedTie = E.computeFightScores(a, c, 3, 3, state3);
  assert.equal(mixedTie.needsReroll, false);
  assert.equal(mixedTie.tieBroken, true);
  assert.equal(mixedTie.winnerSide, 'defender');
});

function orangeSteps(path) {
  return path.filter(s => !s.transit && (s.volcano || s.lava));
}

test('volcano 3-space move takes the orange-free route for player and CPU', () => {
  // (4,2) → (5,4) is 3 steps. North-first search used to enter (4,3), which
  // is orange, even though (5,2) → (5,3) → (5,4) is the same length and clean.
  const state = E.createMatch('volcano', 'human');
  const map = E.mapOf(state);
  const piece = put(state, 'south-normal-3', 4, 2);
  const allowance = 3;
  const reach = E.computeReachableSquares(state, piece, allowance);
  const spot = reach.find(s => s.col === 5 && s.row === 4);
  assert.ok(spot);
  assert.equal(spot.hazard, 0);
  assert.equal(spot.volcano, false);

  const playerPath = E.findPath(state, piece, 5, 4, 'over', allowance);
  assert.equal(j(playerPath.map(s => [s.col, s.row])), j([[5, 2], [5, 3], [5, 4]]));
  assert.equal(orangeSteps(playerPath).length, 0);
  assert.equal(playerPath.some(s => s.col === 4 && s.row === 3), false);
  assert.equal(E.orangeHazardRolls(playerPath), 0);
  assert.equal(E.isVolcano(map, 4, 3), true);

  // A longer clean route still beats a shorter orange route when both fit.
  const detourState = E.createMatch('volcano', 'human');
  const detour = put(detourState, 'south-normal-4', 4, 4);
  const longClean = E.findPath(detourState, detour, 4, 2, 'over', 4);
  assert.equal(orangeSteps(longClean).length, 0);
  assert.equal(longClean.length, 4);
  assert.equal(E.orangeHazardRolls(longClean), 0);
  const mustTouch = E.findPath(detourState, detour, 4, 2, 'over', 2);
  assert.equal(j(mustTouch.map(s => [s.col, s.row])), j([[4, 3], [4, 2]]));
  assert.equal(mustTouch[0].volcano, true);
  assert.equal(E.orangeHazardRolls(mustTouch), 1);

  // CPU commits through the same reachability and path reconstruction.
  const cpu = E.createMatch('volcano', 'bot');
  assert.ok(cpu.cpuTeams.includes('north'));
  const cpuPiece = put(cpu, 'north-normal-3', 4, 2);
  const cpuReach = E.computeReachableSquares(cpu, cpuPiece, allowance);
  for (const sq of cpuReach) {
    const walked = E.findPath(cpu, cpuPiece, sq.col, sq.row, sq.level, allowance);
    assert.ok(walked, sq.col + ',' + sq.row);
    assert.equal(orangeSteps(walked).length, sq.hazard);
    assert.equal(E.orangeHazardRolls(walked), sq.hazard > 0 ? 1 : 0);
    assert.ok(walked.length <= allowance);
  }
  const cpuPath = E.findPath(cpu, cpuPiece, 5, 4, 'over', allowance);
  assert.equal(orangeSteps(cpuPath).length, 0);
  assert.equal(j(cpuPath.map(s => [s.col, s.row])), j([[5, 2], [5, 3], [5, 4]]));

  const saved = Math.random;
  Math.random = () => 0;
  let picked;
  try {
    picked = Bot.chooseDestination(cpu, cpuPiece, cpuReach, 'north');
  } finally {
    Math.random = saved;
  }
  if (picked) {
    const chosen = E.findPath(cpu, cpuPiece, picked.col, picked.row, picked.level, allowance);
    const entry = cpuReach.find(s => s.col === picked.col && s.row === picked.row);
    assert.equal(orangeSteps(chosen).length, entry.hazard);
    if (entry.hazard === 0) assert.equal(E.orangeHazardRolls(chosen), 0);
  }
});

test('volcano rolls once when one move crosses three orange squares', () => {
  const state = E.createMatch('volcano', 'human');
  const map = E.mapOf(state);
  const piece = put(state, 'south-normal-3', 1, 8);
  // Column 1: row 7, row 6, and row 5 are all orange. Row 4 is safe.
  const path = E.findPath(state, piece, 1, 5, 'over', 3);
  assert.equal(j(path.map(s => [s.col, s.row])), j([[1, 7], [1, 6], [1, 5]]));
  assert.equal(path.filter(s => s.volcano).length, 3);
  for (const step of path) assert.equal(E.isVolcano(map, step.col, step.row), true);
  assert.equal(path.filter(s => s.hazardRoll).length, 1);
  assert.equal(path[0].hazardRoll, true);
  assert.equal(path[1].hazardRoll, false);
  assert.equal(path[2].hazardRoll, false);
  assert.equal(E.orangeHazardRolls(path), 1);
});

test('volcano rolls again on the next turn after stopping on orange', () => {
  const state = E.createMatch('volcano', 'human');
  const piece = put(state, 'south-normal-3', 1, 8);

  const stop = E.findPath(state, piece, 1, 7, 'over', 1);
  assert.equal(j(stop.map(s => [s.col, s.row])), j([[1, 7]]));
  assert.equal(stop[0].volcano, true);
  assert.equal(E.orangeHazardRolls(stop), 1);

  piece.col = 1;
  piece.row = 7;
  // Next turn leaves that square and crosses two more orange squares.
  const next = E.findPath(state, piece, 1, 5, 'over', 2);
  assert.equal(j(next.map(s => [s.col, s.row])), j([[1, 6], [1, 5]]));
  assert.equal(next.filter(s => s.volcano).length, 2);
  assert.equal(next.filter(s => s.hazardRoll).length, 1);
  assert.equal(E.orangeHazardRolls(next), 1);
  assert.equal(E.orangeHazardRolls(stop) + E.orangeHazardRolls(next), 2);
});

test('portals, VIP sanctuaries, and public sneaker boxes', () => {
  const state = E.createMatch('portal', 'human');
  const map = E.mapOf(state);
  assert.equal(E.isLegalTransitSquare(state, 'south', 'normal', 1, 5), false);
  assert.equal(E.squareKind(map, 1, 5), 'river');
  assert.equal(E.squareKind(map, 1, 8), 'portal');
  assert.equal(E.squareKind(map, 8, 4), 'portal');

  const vip = put(state, 'south-vip-0', 2, 8);
  const reach = E.computeReachableSquares(state, vip, 1);
  assert.ok(reachableHas(reach, 8, 4), 'VIP teleports to the other portal');
  const path = E.findPath(state, vip, 8, 4, 'over');
  assert.ok(path.some(s => s.col === 8 && s.row === 4));
  assert.ok(path.some(s => s.transit && s.col === 1 && s.row === 8));

  const normal = put(state, 'south-normal-3', 1, 9);
  const nReach = E.computeReachableSquares(state, normal, 1);
  assert.ok(reachableHas(nReach, 1, 8));
  assert.ok(!reachableHas(nReach, 8, 4));

  const doctor = put(state, 'north-doctor-1', 7, 4);
  const dReach = E.computeReachableSquares(state, doctor, 1);
  assert.ok(reachableHas(dReach, 1, 8));

  const enemy = put(state, 'north-normal-3', 8, 4);
  const assault = E.computeReachableSquares(state, vip, 1);
  const hit = assault.find(s => s.assault);
  assert.ok(hit);
  assert.equal(hit.assault.enemyId, enemy.id);
  assert.equal(hit.col, 1);
  assert.equal(hit.row, 8);

  const southS = put(state, 'south-sneaker-2', 4, 7);
  const northS = put(state, 'north-sneaker-2', 5, 7);
  const between = E.adjacentEnemies(state, 4, 7, 'south', 'over', southS);
  assert.ok(between.some(p => p.id === northS.id));
  const outside = put(state, 'north-normal-4', 4, 8);
  const fromOut = E.adjacentEnemies(state, 4, 8, 'north', 'over', outside);
  assert.ok(!fromOut.some(p => p.id === southS.id));
  const fromIn = E.adjacentEnemies(state, 4, 7, 'south', 'over', southS);
  assert.ok(!fromIn.some(p => p.id === outside.id));

  const northVip = put(state, 'north-vip-0', 4, 10);
  const intoSanctuary = E.computeReachableSquares(state, northVip, 2);
  assert.ok(intoSanctuary.some(s => s.col === 4 && s.row === 9));
  const northDoc = put(state, 'north-doctor-1', 4, 10);
  doctor.location = 'dead';
  const docReach = E.computeReachableSquares(state, northDoc, 2);
  assert.ok(!docReach.some(s => s.col === 4 && s.row === 9));
  const southVip = put(state, 'south-vip-0', 4, 7);
  vip.location = 'dead';
  const southIntoNorth = E.computeReachableSquares(state, southVip, 4);
  assert.ok(!southIntoNorth.some(s => s.col === 4 && s.row === 9));

  // Middle of the river still hops; the edge blocks do not.
  const hopper = put(state, 'south-normal-4', 3, 5);
  const hop = E.computeReachableSquares(state, hopper, 1);
  assert.ok(reachableHas(hop, 3, 7));
  const edge = put(state, 'north-sneaker-2', 1, 8);
  northS.location = 'dead';
  const edgeReach = E.computeReachableSquares(state, edge, 2);
  assert.ok(!edgeReach.some(s => s.col === 1 && (s.row === 7 || s.row === 6 || s.row === 5)));
});

test('underground ladders, sneaker movement, and overground jails', () => {
  const state = E.createMatch('underground', 'human');
  const climber = put(state, 'south-normal-3', 3, 8, 'over');
  const reach = E.computeReachableSquares(state, climber, 1);
  assert.ok(reachableHas(reach, 3, 9, 'under'));
  const path = E.findPath(state, climber, 3, 9, 'under');
  assert.equal(path[path.length - 1].level, 'under');
  assert.ok(path.some(s => s.transit && s.level === 'over'));

  const sneaker = put(state, 'south-sneaker-2', 3, 3, 'under');
  assert.equal(E.movementModifier('sneaker', sneaker), 0);
  sneaker.level = 'over';
  assert.equal(E.movementModifier('sneaker', sneaker), -1);

  const atk = put(state, 'south-doctor-1', 4, 4, 'under');
  const def = put(state, 'north-normal-3', 4, 5, 'under');
  const outcome = E.resolveFight(state, atk, def, 6, 1, 6);
  assert.equal(outcome.loserOutcome, 'jail');
  assert.equal(def.location, 'jail');
  assert.equal(def.level, 'over');
  assert.equal(def.row, 1);
  assert.ok(def.col === 4 || def.col === 5);

  // No sneaker areas underground, so a sneaker is not protected there.
  const underS = put(state, 'north-sneaker-2', 2, 4, 'under');
  const hunter = put(state, 'south-normal-4', 2, 5, 'under');
  assert.equal(E.isProtectedSneaker(state, underS), false);
  assert.ok(E.adjacentEnemies(state, 2, 5, 'south', 'under', hunter).some(p => p.id === underS.id));

  // Overground still has two sneaker areas per side.
  const areas = E.mapOf(state).sneakerAreas.filter(a => a.eligible === 'south');
  assert.equal(areas.length, 2);
});

test('underground keeps two ladders per level and a climb ends the turn', () => {
  const state = E.createMatch('underground', 'human');
  const map = E.mapOf(state);
  const ladders = map.ladders.map(([c, r]) => [c, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.equal(j(ladders), j([[3, 9], [6, 3]]));
  let ladderSquares = 0;
  for (const level of ['over', 'under']) {
    let onLevel = 0;
    for (let c = 1; c <= map.cols; c++) {
      for (let r = 1; r <= map.rows; r++) {
        if (E.squareKind(map, c, r, level) === 'ladder') onLevel++;
      }
    }
    assert.equal(onLevel, 2, level);
    ladderSquares += onLevel;
  }
  assert.equal(ladderSquares, 4);
  for (const [c, r] of [[6, 9], [3, 3]]) {
    assert.notEqual(E.squareKind(map, c, r, 'over'), 'ladder');
    assert.notEqual(E.squareKind(map, c, r, 'under'), 'ladder');
    assert.equal(E.linkAt(map, c, r, 'over'), null);
    assert.equal(E.linkAt(map, c, r, 'under'), null);
  }
  for (const [c, r] of ladders) {
    for (const level of ['over', 'under']) {
      assert.equal(E.squareKind(map, c, r, level), 'ladder', level + ' ' + c + ',' + r);
      const link = E.linkAt(map, c, r, level);
      assert.equal(link.kind, 'ladder');
      assert.equal(link.dest.col, c);
      assert.equal(link.dest.row, r);
      assert.equal(link.dest.level, level === 'over' ? 'under' : 'over');
    }
  }

  state.pieces.forEach(p => { p.location = 'reserve'; });
  const climber = put(state, 'south-normal-3', 3, 8, 'over');
  const reach = E.computeReachableSquares(state, climber, 6);
  const landing = reach.find(s => s.col === 3 && s.row === 9 && s.level === 'under');
  assert.ok(landing, 'left ladder is reachable');
  assert.equal(landing.endsMove, true);
  assert.equal(landing.cost, 1);
  for (const sq of reach) {
    if (sq.level === 'under') {
      assert.ok(ladders.some(([c, r]) => c === sq.col && r === sq.row),
        'movement continued past a ladder to ' + sq.col + ',' + sq.row);
    }
  }
  assert.ok(!reachableHas(reach, 3, 10, 'under'));
  assert.ok(!reachableHas(reach, 2, 9, 'under'));
  assert.ok(!reachableHas(reach, 4, 9, 'under'));
  assert.ok(!reachableHas(reach, 6, 9, 'under'));
  assert.ok(!reachableHas(reach, 3, 3, 'under'));
  assert.ok(reachableHas(reach, 4, 8, 'over'), 'same-level steps still use the remaining allowance');

  const path = E.findPath(state, climber, 3, 9, 'under');
  assert.ok(path);
  const landed = path.filter(s => !s.transit);
  assert.equal(landed.length, 1);
  assert.equal(landed[0].col, 3);
  assert.equal(landed[0].row, 9);
  assert.equal(landed[0].level, 'under');
  assert.equal(E.findPath(state, climber, 3, 10, 'under'), null);
  assert.equal(E.findPath(state, climber, 6, 9, 'under'), null);

  const right = put(state, 'south-normal-4', 6, 4, 'under');
  const rightReach = E.computeReachableSquares(state, right, 4);
  assert.ok(reachableHas(rightReach, 6, 3, 'over'));
  assert.ok(!reachableHas(rightReach, 3, 3, 'over'));
  assert.ok(!reachableHas(rightReach, 6, 9, 'over'));
  for (const sq of rightReach) {
    if ((sq.level || 'over') === 'over') {
      assert.ok(ladders.some(([c, r]) => c === sq.col && r === sq.row),
        'climb continued onto ' + sq.col + ',' + sq.row);
      assert.equal(sq.endsMove, true);
    }
  }
  assert.ok(!reachableHas(rightReach, 6, 2, 'over'));
  assert.ok(!reachableHas(rightReach, 5, 3, 'over'));

  const past = [{ col: 3, row: 10, level: 'under', cost: 2 }];
  assert.equal(Bot.chooseDestination(state, climber, past, 'south'), null);
  const offered = reach.concat(past);
  const dest = Bot.chooseDestination(state, climber, offered, 'south');
  if (dest && dest.level === 'under') {
    assert.ok(ladders.some(([c, r]) => c === dest.col && r === dest.row));
    const chosen = E.findPath(state, climber, dest.col, dest.row, dest.level);
    assert.equal(chosen.filter(s => !s.transit && s.level === 'under').length, 1);
  }
});

test('four-player rivers, voids, jails, conquest, and turn order', () => {
  const state = E.createMatch('four', 'human');
  const map = E.mapOf(state);
  assert.equal(E.inBoard(map, 1, 1), false);
  assert.equal(E.inBoard(map, 16, 16), false);
  assert.equal(E.inBoard(map, 8, 8), true);
  assert.equal(E.squareKind(map, 8, 8), 'river-center');
  assert.equal(E.squareKind(map, 5, 5), 'river');
  assert.equal(E.squareKind(map, 6, 1), 'jail');

  const hopper = put(state, 'north-normal-3', 8, 7);
  const reach = E.computeReachableSquares(state, hopper, 1);
  assert.ok(reachableHas(reach, 8, 10));
  assert.ok(!reachableHas(reach, 8, 8));
  assert.ok(!reachableHas(reach, 8, 9));

  const diag = put(state, 'west-normal-3', 4, 5);
  const dReach = E.computeReachableSquares(state, diag, 1);
  assert.ok(reachableHas(dReach, 6, 5));

  assert.equal(E.territoryOf(state, 8, 2), 'north');
  assert.equal(E.territoryOf(state, 8, 15), 'south');
  assert.equal(E.territoryOf(state, 2, 8), 'west');
  assert.equal(E.territoryOf(state, 15, 8), 'east');

  const captured = put(state, 'north-sneaker-2', 8, 14);
  const captor = put(state, 'south-normal-3', 8, 15);
  const jailed = E.resolveFight(state, captor, captured, 6, 1, 6);
  assert.equal(jailed.loserOutcome, 'jail');
  assert.equal(captured.row, 16);
  assert.ok(captured.col === 11 || captured.col === 12);

  const ally = put(state, 'north-doctor-1', 9, 3);
  const northVip = put(state, 'north-vip-0', 9, 4);
  const slayer = put(state, 'south-doctor-1', 9, 5);
  state.phase = 'playing';
  const elim = E.resolveFight(state, slayer, northVip, 6, 1, 1);
  assert.equal(elim.loserOutcome, 'vip-eliminated');
  assert.equal(state.phase, 'playing');
  assert.equal(ally.team, 'south');
  assert.equal(northVip.location, 'dead');
  assert.ok(state.eliminated.includes('north'));
  assert.equal(E.nextTeam(state, 'south'), 'east');
  assert.equal(E.nextTeam(state, 'west'), 'south');

  put(state, 'west-vip-0', 2, 8);
  put(state, 'east-normal-3', 14, 8);
  E.eliminatePlayer(state, 'west', 'south', 'vip');
  E.eliminatePlayer(state, 'east', 'south', 'vip');
  assert.equal(state.phase, 'gameover');
  assert.equal(state.winner, 'south');
  assert.equal(state.winReason, 'last-standing');
  assert.equal(piece(state, 'east-normal-3').team, 'south');
});

test('CPU plans a legal move on every map', () => {
  for (const id of E.MAP_IDS) {
    const state = E.createMatch(id, 'bot');
    for (const team of E.mapOf(state).teams) {
      const plan = Bot.chooseSetupPlacement(state, team);
      for (const sq of [plan.sneaker, plan.vip, plan.doctor, ...plan.normals]) {
        assert.ok(sq, id + ' ' + team);
        const type = sq === plan.vip ? 'vip' : (sq === plan.sneaker ? 'sneaker' : 'normal');
        assert.equal(E.isSetupSquareLegal(sq.col, sq.row, team, state, type), true, id + ' ' + team);
        put(state, state.pieces.find(p => p.team === team && p.location === 'unplaced').id, sq.col, sq.row);
      }
    }
    const cpu = state.cpuTeams[0] || 'north';
    const mover = Bot.choosePieceToMove(state, cpu);
    assert.ok(mover, id);
    const reach = E.computeReachableSquares(state, mover, 4);
    const dest = Bot.chooseDestination(state, mover, reach, cpu);
    if (dest) {
      assert.ok(reachableHas(reach, dest.col, dest.row, dest.level), id + ' dest not reachable');
      assert.equal(dest.lava, undefined);
      const spot = reach.find(s => s.col === dest.col && s.row === dest.row && (s.level || 'over') === dest.level);
      assert.equal(spot.lava, false);
    }
  }
});

test('path distance follows walls, bridge, portals, ladders, and river hops', () => {
  const maze = E.createMatch('maze', 'human');
  const blocked = put(maze, 'south-normal-3', 1, 11);
  const around = Bot.pathDistance(maze, blocked, blocked, { col: 1, row: 10, level: 'over' });
  assert.ok(around > 1, 'wall between (1,11) and (1,10) is not a one-step Manhattan hop');

  const lava = E.createMatch('lava', 'human');
  const crosser = put(lava, 'south-normal-3', 4, 5);
  assert.equal(Bot.pathDistance(lava, crosser, { col: 4, row: 5, level: 'over' }, { col: 4, row: 7, level: 'over' }), 2);
  const flank = Bot.pathDistance(lava, crosser, { col: 1, row: 5, level: 'over' }, { col: 1, row: 7, level: 'over' });
  assert.ok(flank > 2, 'lava is not a corridor');

  const portal = E.createMatch('portal', 'human');
  const vip = put(portal, 'south-vip-0', 2, 8);
  const normal = portal.pieces.find(p => p.id === 'south-normal-3');
  const portalHop = Bot.pathDistance(portal, vip, { col: 2, row: 8, level: 'over' }, { col: 8, row: 4, level: 'over' });
  const walked = Bot.pathDistance(portal, normal, { col: 2, row: 8, level: 'over' }, { col: 8, row: 4, level: 'over' });
  assert.equal(portalHop, 1);
  assert.ok(walked > portalHop, 'a normal piece walks the river instead of taking the portal, got ' + walked);

  const under = E.createMatch('underground', 'human');
  const digger = put(under, 'south-normal-3', 1, 1, 'over');
  const levels = Bot.pathDistance(under, digger, { col: 1, row: 1, level: 'over' }, { col: 1, row: 1, level: 'under' });
  assert.ok(levels > 1 && levels < 20, 'ladders connect the levels, got ' + levels);

  const four = E.createMatch('four', 'human');
  const hopper = put(four, 'north-normal-3', 8, 7);
  assert.equal(Bot.pathDistance(four, hopper, { col: 8, row: 7, level: 'over' }, { col: 8, row: 10, level: 'over' }), 1);
});

test('CPU takes a real path around lava instead of the Manhattan step into it', () => {
  const state = E.createMatch('lava', 'human');
  state.pieces.forEach(p => { p.location = 'reserve'; });
  const mover = put(state, 'south-normal-3', 1, 5);
  // (1,8) is the north jail, so the VIP stands just beyond it.
  const vip = put(state, 'north-vip-0', 1, 10);
  const reach = E.computeReachableSquares(state, mover, 1);
  assert.ok(reach.some(s => s.lava), 'lava is physically reachable');
  const dest = Bot.chooseDestination(state, mover, reach, 'south');
  assert.ok(dest);
  assert.equal(E.isLava(E.mapOf(state), dest.col, dest.row), false);
  const before = Bot.pathDistance(state, mover, mover, vip);
  const after = Bot.pathDistance(state, mover, dest, vip);
  assert.ok(after < before, 'before ' + before + ' after ' + after);
});

test('CPU will not walk the VIP onto lava or a volcano', () => {
  const lava = E.createMatch('lava', 'human');
  lava.pieces.forEach(p => { p.location = 'reserve'; });
  const vip = put(lava, 'south-vip-0', 4, 5);
  put(lava, 'north-vip-0', 4, 9);
  const reach = E.computeReachableSquares(lava, vip, 2);
  assert.ok(reach.some(s => s.lava));
  const dest = Bot.chooseDestination(lava, vip, reach, 'south');
  if (dest) {
    const spot = reach.find(s => s.col === dest.col && s.row === dest.row);
    assert.equal(spot.lava, false);
  }

  const volcano = E.createMatch('volcano', 'human');
  volcano.pieces.forEach(p => { p.location = 'reserve'; });
  const careful = put(volcano, 'south-vip-0', 4, 4);
  put(volcano, 'north-normal-3', 4, 9);
  const vReach = E.computeReachableSquares(volcano, careful, 2);
  assert.ok(vReach.some(s => s.volcano || s.hazard));
  const vDest = Bot.chooseDestination(volcano, careful, vReach, 'south');
  if (vDest) {
    const spot = vReach.find(s => s.col === vDest.col && s.row === vDest.row && (s.level || 'over') === vDest.level);
    assert.equal(spot.volcano, false);
    assert.equal(spot.hazard, 0);
  }
});

test('CPU steps onto an enemy flag when that wins immediately', () => {
  const state = E.createMatch('flag', 'human');
  state.pieces.forEach(p => { p.location = 'reserve'; });
  const mover = put(state, 'south-normal-3', 6, 11);
  const reach = E.computeReachableSquares(state, mover, 2);
  const dest = Bot.chooseDestination(state, mover, reach, 'south');
  assert.ok(dest);
  const flag = E.mapOf(state).flags.north;
  const cheb = Math.max(Math.abs(dest.col - flag[0]), Math.abs(dest.row - flag[1]));
  assert.ok(cheb <= 1, 'dest ' + dest.col + ',' + dest.row + ' flag ' + flag.join(','));
});

test('CPU attacks an enemy VIP even if that square was just visited', () => {
  const state = E.createMatch('classic', 'human');
  state.pieces.forEach(p => { p.location = 'reserve'; });
  const mover = put(state, 'south-normal-3', 4, 5);
  put(state, 'north-vip-0', 4, 8);
  mover.trail = [
    { col: 4, row: 7, level: 'over' },
    { col: 4, row: 5, level: 'over' },
  ];
  const reach = E.computeReachableSquares(state, mover, 1);
  assert.ok(reachableHas(reach, 4, 7));
  const dest = Bot.chooseDestination(state, mover, reach, 'south');
  assert.ok(dest);
  assert.equal(dest.col, 4);
  assert.equal(dest.row, 7);
  const foes = E.adjacentEnemies(state, dest.col, dest.row, 'south', 'over', mover);
  assert.ok(foes.some(f => f.type === 'vip'));
});

test('CPU does not reverse into a square it is oscillating over when a forward step exists', () => {
  const state = E.createMatch('classic', 'human');
  state.pieces.forEach(p => { p.location = 'reserve'; });
  const mover = put(state, 'south-normal-3', 4, 3);
  put(state, 'north-vip-0', 4, 10);
  mover.trail = [
    { col: 4, row: 2, level: 'over' },
    { col: 4, row: 3, level: 'over' },
    { col: 4, row: 2, level: 'over' },
    { col: 4, row: 3, level: 'over' },
  ];
  const reach = E.computeReachableSquares(state, mover, 3);
  const dest = Bot.chooseDestination(state, mover, reach, 'south');
  assert.ok(dest);
  assert.ok(dest.row > mover.row, 'advanced to row ' + (dest && dest.row));
  assert.ok(!(dest.col === 4 && dest.row === 2));
});

test('CPU varies which piece it moves when two attackers are equally placed', () => {
  Bot.resetMemory();
  const state = E.createMatch('classic', 'human');
  state.pieces.forEach(p => { p.location = 'reserve'; });
  const left = put(state, 'south-normal-3', 3, 4);
  const right = put(state, 'south-normal-4', 5, 4);
  put(state, 'north-vip-0', 4, 8);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(Bot.choosePieceToMove(state, 'south').id);
  assert.ok(seen.has(left.id), [...seen].join(','));
  assert.ok(seen.has(right.id), [...seen].join(','));
});

function wingDepthOf(team, sq) {
  if (team === 'north') return Math.max(0, 9 - sq.row);
  if (team === 'south') return Math.max(0, sq.row - 8);
  if (team === 'west') return Math.max(0, 9 - sq.col);
  if (team === 'east') return Math.max(0, sq.col - 8);
  return 0;
}

function placeTeam(state, team) {
  const plan = Bot.chooseSetupPlacement(state, team);
  const next = () => state.pieces.find(p => p.team === team && p.location === 'unplaced');
  put(state, next().id, plan.sneaker.col, plan.sneaker.row);
  put(state, next().id, plan.vip.col, plan.vip.row);
  put(state, next().id, plan.doctor.col, plan.doctor.row);
  plan.normals.forEach(sq => put(state, next().id, sq.col, sq.row));
}

function twoCycle(seq) {
  if (seq.length < 4) return false;
  for (let i = 0; i <= seq.length - 4; i++) {
    const w = seq.slice(i, i + 4);
    const same = (a, b) => a.col === b.col && a.row === b.row && a.level === b.level;
    if (same(w[0], w[2]) && same(w[1], w[3]) && !same(w[0], w[1]) && w.every(p => !p.attack)) return true;
  }
  return false;
}

function simulateTeam(state, team, turns, allowance, trails) {
  if (!trails) trails = new Map();
  let reversals = 0;
  for (let t = 0; t < turns; t++) {
    const piece = Bot.choosePieceToMove(state, team);
    assert.ok(piece, team);
    Bot.noteVisited(piece);
    const reach = E.computeReachableSquares(state, piece, allowance);
    const dest = Bot.chooseDestination(state, piece, reach, team);
    if (!dest) continue;
    const prev = (piece.trail || [])[piece.trail.length - 2];
    const viewer = {
      type: piece.type, team, col: dest.col, row: dest.row,
      level: dest.level || 'over', location: 'board',
    };
    const enemies = dest.assault ? [true] : E.adjacentEnemies(state, dest.col, dest.row, team, dest.level || 'over', viewer);
    const attack = enemies.length > 0;
    if (prev && prev.col === dest.col && prev.row === dest.row && (prev.level || 'over') === (dest.level || 'over') && !attack) {
      reversals++;
    }
    piece.col = dest.col;
    piece.row = dest.row;
    piece.level = dest.level || piece.level || 'over';
    Bot.noteVisited(piece);
    const seq = trails.get(piece.id) || [];
    seq.push({ col: piece.col, row: piece.row, level: piece.level, attack });
    trails.set(piece.id, seq);
  }
  let cycled = false;
  trails.forEach(seq => { if (twoCycle(seq)) cycled = true; });
  return { reversals, cycled };
}

test('CPU armies advance on Classic and do not oscillate in place', () => {
  Bot.resetMemory();
  const state = E.createMatch('classic', 'bot');
  E.mapOf(state).teams.forEach(team => placeTeam(state, team));
  const before = Math.min(...boardRows(state, 'north'));
  const result = simulateTeam(state, 'north', 6, 4);
  const after = Math.min(...boardRows(state, 'north'));
  assert.ok(after < before, 'north min row ' + before + ' -> ' + after);
  assert.ok(after <= 7, 'expected a piece to reach the river, min row ' + after);
  assert.equal(result.reversals, 0);
  assert.equal(result.cycled, false);
});

test('CPU armies push out of their wing on the Four-Player map', () => {
  Bot.resetMemory();
  const state = E.createMatch('four', 'bot');
  E.mapOf(state).teams.forEach(team => placeTeam(state, team));
  const start = {};
  ['north', 'west', 'east'].forEach(team => {
    start[team] = Math.min(...state.pieces.filter(p => p.team === team && p.location === 'board' && p.type !== 'vip')
      .map(p => wingDepthOf(team, p)));
  });
  let reversals = 0;
  let cycled = false;
  const trails = new Map();
  for (let round = 0; round < 12; round++) {
    ['north', 'west', 'east'].forEach(team => {
      const step = simulateTeam(state, team, 1, 4, trails);
      reversals += step.reversals;
      if (step.cycled) cycled = true;
    });
  }
  ['north', 'west', 'east'].forEach(team => {
    const depth = Math.min(...state.pieces.filter(p => p.team === team && p.location === 'board' && p.type !== 'vip')
      .map(p => wingDepthOf(team, p)));
    assert.ok(depth <= start[team] - 3, team + ' depth ' + start[team] + ' -> ' + depth);
    assert.ok(depth <= 4, team + ' should enter the central band, depth ' + depth);
  });
  assert.equal(reversals, 0);
  assert.equal(cycled, false);
});

function boardRows(state, team) {
  return state.pieces.filter(p => p.team === team && p.location === 'board' && p.type !== 'vip').map(p => p.row);
}

test('extensions need six back-row squares; only Flag is short', () => {
  const expect = {
    classic: { allowed: true, min: 6 },
    flag: { allowed: false, min: 5 },
    maze: { allowed: true, min: 8 },
    lava: { allowed: true, min: 8 },
    volcano: { allowed: true, min: 7 },
    portal: { allowed: true, min: 7 },
    underground: { allowed: true, min: 6 },
    four: { allowed: true, min: 6 },
  };
  for (const id of E.MAP_IDS) {
    const info = E.extensionAvailability(id);
    assert.equal(info.allowed, expect[id].allowed, id);
    assert.equal(info.min, expect[id].min, id);
    Object.values(info.byTeam).forEach(n => {
      if (info.allowed) assert.ok(n >= 6, id);
      else assert.ok(n < 6, id);
    });
  }
  const forced = E.createMatch('flag', 'human', {
    extensionsEnabled: true,
    picks: { south: 'archer', north: 'warrior' },
  });
  assert.equal(forced.extensionsEnabled, false);
  assert.equal(forced.pieces.length, 10);
});

test('extensions vote is on only when both say yes; CPU vote varies', () => {
  assert.equal(E.resolveExtensionsVote(true, true).extensionsEnabled, true);
  assert.equal(E.resolveExtensionsVote('yes', 'yes').extensionsEnabled, true);
  assert.equal(E.resolveExtensionsVote(true, false).extensionsEnabled, false);
  assert.equal(E.resolveExtensionsVote(false, true).extensionsEnabled, false);
  assert.equal(E.resolveExtensionsVote(false, false).extensionsEnabled, false);
  assert.equal(E.resolveExtensionsVote(true, false).votes[0], true);
  assert.equal(E.resolveExtensionsVote(true, false).votes[1], false);

  assert.equal(E.cpuExtensionsVote(0), true);
  assert.equal(E.cpuExtensionsVote(0.49), true);
  assert.equal(E.cpuExtensionsVote(0.5), false);
  assert.equal(E.cpuExtensionsVote(0.99), false);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(E.cpuExtensionsVote(Math.random()));
  assert.ok(seen.has(true));
  assert.ok(seen.has(false));
});

test('each player adds one extension; CPU picks vary; six pieces set up', () => {
  const grid = new Set();
  for (let i = 0; i < 4; i++) grid.add(E.cpuExtensionPick((i + 0.01) / 4));
  assert.equal(grid.size, 4);
  const randomPicks = new Set();
  for (let i = 0; i < 80; i++) randomPicks.add(E.cpuExtensionPick(Math.random()));
  assert.ok(randomPicks.size >= 2);

  const duo = E.createMatch('classic', 'human', {
    extensionsEnabled: true,
    picks: { south: 'archer', north: 'item-finder' },
  });
  assert.equal(duo.extensionsEnabled, true);
  assert.equal(duo.pieces.filter(p => p.team === 'south').length, 6);
  assert.equal(duo.pieces.filter(p => p.team === 'north').length, 6);
  assert.equal(piece(duo, 'south-archer-ext').bulletsRemaining, 2);
  assert.equal(piece(duo, 'north-item-finder-ext').itemUsed, null);
  for (const team of ['south', 'north']) {
    const used = new Set();
    for (const p of duo.pieces.filter(x => x.team === team)) {
      const opts = E.legalSetupSquares(duo, team, p.type).filter(s => !used.has(s.col + ',' + s.row));
      assert.ok(opts.length > 0, team + ' ' + p.type);
      put(duo, p.id, opts[0].col, opts[0].row);
      used.add(opts[0].col + ',' + opts[0].row);
    }
    assert.equal(duo.pieces.filter(p => p.team === team && p.location === 'board').length, 6);
  }

  const four = E.createMatch('four', 'bot', {
    extensionsEnabled: true,
    picks: { south: 'archer', north: 'warrior', west: 'item-finder', east: 'magic-woman' },
  });
  assert.equal(four.pieces.length, 24);
  assert.equal(j(four.extensionPicks), j({
    south: 'archer', north: 'warrior', west: 'item-finder', east: 'magic-woman',
  }));
  assert.equal(j(four.cpuTeams), j(['north', 'west', 'east']));
});

function scriptedRng(values) {
  let i = 0;
  return () => {
    const v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
}

test('2-player extension collision awards one piece; the loser cannot take it', () => {
  const southWins = E.resolveExtensionRound(
    { south: 'archer', north: 'archer' },
    () => 0,
    { teams: ['south', 'north'] }
  );
  assert.equal(southWins.collisions.length, 1);
  assert.equal(southWins.collisions[0].winner, 'south');
  assert.equal(j(southWins.collisions[0].losers), j(['north']));
  assert.equal(southWins.kept.south, 'archer');
  assert.equal(southWins.kept.north, undefined);
  assert.equal(j(southWins.needsRepick), j(['north']));
  assert.equal(j(southWins.available), j(['warrior', 'item-finder', 'magic-woman']));
  assert.equal(southWins.available.includes('archer'), false);

  const blocked = E.resolveExtensionRound(
    { north: 'archer' },
    () => 0,
    { teams: ['south', 'north'], priorClaimed: southWins.claimed }
  );
  assert.equal(blocked.illegal.length, 1);
  assert.equal(blocked.illegal[0].team, 'north');
  assert.equal(blocked.illegal[0].reason, 'claimed');
  assert.equal(blocked.illegal[0].owner, 'south');
  assert.equal(blocked.kept.north, undefined);
  assert.equal(j(blocked.needsRepick), j(['north']));
  assert.equal(blocked.available.includes('archer'), false);

  const finished = E.resolveExtensionSelection({
    teams: ['south', 'north'],
    picks: { south: 'archer', north: 'archer' },
    rng: scriptedRng([0]),
    repick(team, available) {
      assert.equal(team, 'north');
      assert.equal(available.includes('archer'), false);
      assert.equal(j(available), j(['warrior', 'item-finder', 'magic-woman']));
      return 'warrior';
    },
  });
  assert.equal(finished.done, true);
  assert.equal(j(finished.assignments), j({ south: 'archer', north: 'warrior' }));

  const cpuKeeps = E.resolveExtensionSelection({
    teams: ['south', 'north'],
    picks: { south: 'magic-woman', north: 'magic-woman' },
    isCpu: t => t === 'north',
    rng: scriptedRng([0.9]),
    repick(team, available) {
      assert.equal(team, 'south');
      assert.equal(available.includes('magic-woman'), false);
      return 'magic-woman';
    },
  });
  assert.equal(cpuKeeps.done, false);
  assert.equal(cpuKeeps.assignments.north, 'magic-woman');
  assert.equal(cpuKeeps.assignments.south, undefined);
  assert.equal(cpuKeeps.blocked.team, 'south');
  assert.equal(cpuKeeps.blocked.reason, 'claimed-or-invalid');
  assert.equal(cpuKeeps.blocked.available.includes('magic-woman'), false);

  const humanKeeps = E.resolveExtensionSelection({
    teams: ['south', 'north'],
    picks: { south: 'magic-woman', north: 'magic-woman' },
    isCpu: t => t === 'north',
    rng: scriptedRng([0.9]),
    repick(team, available) {
      assert.equal(available.includes('magic-woman'), false);
      return available[0];
    },
  });
  assert.equal(humanKeeps.done, true);
  assert.equal(humanKeeps.assignments.north, 'magic-woman');
  assert.equal(humanKeeps.assignments.south, 'archer');
  assert.notEqual(humanKeeps.assignments.south, humanKeeps.assignments.north);

  const cpuLoses = E.resolveExtensionSelection({
    teams: ['south', 'north'],
    picks: { south: 'item-finder', north: 'item-finder' },
    isCpu: t => t === 'north',
    rng: scriptedRng([0, 0]),
  });
  assert.equal(cpuLoses.done, true);
  assert.equal(cpuLoses.assignments.south, 'item-finder');
  assert.equal(cpuLoses.assignments.north, 'archer');
  assert.notEqual(cpuLoses.assignments.north, 'item-finder');

  const banner = E.describeExtensionTieBreak(southWins, t => (t === 'south' ? 'Player 1' : 'CPU'));
  assert.match(banner, /Tie-break: Player 1 keeps Archer\./);
  assert.match(banner, /CPU must choose a different piece\./);
  assert.match(banner, /Still open: Warrior, Item Finder, Magic Woman\./);
});

test('4-player extension collisions end with four distinct pieces', () => {
  const teams = ['south', 'east', 'north', 'west'];
  const ids = ['archer', 'warrior', 'item-finder', 'magic-woman'];

  const cascade = E.resolveExtensionSelection({
    teams,
    picks: { south: 'archer', east: 'archer', north: 'archer', west: 'archer' },
    rng: () => 0,
    repick: (team, available) => available[0],
  });
  assert.equal(cascade.done, true);
  assert.equal(j(cascade.assignments), j({
    south: 'archer',
    east: 'warrior',
    north: 'item-finder',
    west: 'magic-woman',
  }));
  assert.equal(new Set(teams.map(t => cascade.assignments[t])).size, 4);

  const split = E.resolveExtensionSelection({
    teams,
    picks: { south: 'archer', east: 'archer', north: 'warrior', west: 'warrior' },
    rng: () => 0.99,
    repick: (team, available) => available[0],
  });
  assert.equal(split.done, true);
  assert.equal(j(split.assignments), j({
    east: 'archer',
    west: 'warrior',
    north: 'item-finder',
    south: 'magic-woman',
  }));
  assert.equal(new Set(Object.values(split.assignments)).size, 4);
  split.rounds.forEach(round => {
    const owners = new Set(Object.values(round.claimed));
    round.needsRepick.forEach(team => assert.equal(owners.has(team), false, team));
    round.available.forEach(id => assert.equal(round.claimed[id], undefined, id));
  });

  const cpus = E.resolveExtensionSelection({
    teams,
    picks: { south: 'warrior', east: 'warrior', north: 'warrior', west: 'magic-woman' },
    isCpu: () => true,
    rng: () => 0,
  });
  assert.equal(cpus.done, true);
  assert.equal(j(teams.map(t => cpus.assignments[t])), j([
    'warrior', 'archer', 'item-finder', 'magic-woman',
  ]));
  assert.equal(new Set(teams.map(t => cpus.assignments[t])).size, 4);

  for (let n = 0; n < 40; n++) {
    const roll = E.resolveExtensionSelection({
      teams,
      picks: {
        south: ids[n % 4],
        east: ids[n % 4],
        north: ids[(n + 1) % 4],
        west: ids[(n + 2) % 4],
      },
      isCpu: t => t !== 'south',
      rng: Math.random,
      repick: (team, available) => available[Math.floor(Math.random() * available.length)],
    });
    assert.equal(roll.done, true, 'round ' + n);
    const got = teams.map(t => roll.assignments[t]);
    assert.equal(new Set(got).size, 4, got.join(','));
    got.forEach(id => assert.ok(ids.includes(id), id));
  }
});

function extMatch(picks) {
  return E.createMatch('classic', 'human', { extensionsEnabled: true, picks: picks });
}

test('warrior is −3 move and +3 attack; war horn stacks on teammates only', () => {
  assert.equal(E.movementModifier('warrior'), -3);
  assert.equal(E.computeAllowance('warrior', 1), 0);
  assert.equal(E.computeAllowance('warrior', 3), 0);
  assert.equal(E.computeAllowance('warrior', 4), 1);
  assert.equal(E.computeAllowance('warrior', 6), 3);

  const state = extMatch({ south: 'warrior', north: 'warrior' });
  const south = put(state, 'south-warrior-ext', 4, 2);
  const north = put(state, 'north-warrior-ext', 4, 9);
  assert.equal(E.attackModifier(south, state), 3);
  assert.equal(E.attackModifier(north, state), 3);
  const scores = E.computeFightScores(south, north, 2, 2, state);
  assert.equal(scores.attackerMod, 3);
  assert.equal(scores.defenderMod, 3);
  assert.equal(scores.attackerScore, 5);
  assert.equal(scores.defenderScore, 5);

  state.warHorns.push({ sourceId: 'south-item', team: 'south' });
  assert.equal(E.computeAllowance('warrior', 4, south, state), 2);
  assert.equal(E.computeAllowance('warrior', 3, south, state), 1);
  assert.equal(E.movementModifier('warrior', north, state), -3);
  assert.equal(E.computeAllowance('warrior', 4, north, state), 1);
});

test('archer fires at most one of two arrows, then moves like a normal piece', () => {
  const state = extMatch({ south: 'archer', north: 'normal' });
  const archer = put(state, 'south-archer-ext', 4, 2);
  const foe = put(state, 'north-normal-3', 4, 5);
  const open = E.archerTargets(state, archer);
  assert.equal(open.range, 3);
  assert.ok(open.targets.some(t => t.enemy.id === foe.id));

  const tooFar = put(state, 'north-normal-4', 4, 6);
  const far = E.archerTargets(state, archer);
  assert.ok(!far.targets.some(t => t.enemy.id === tooFar.id));
  tooFar.location = 'unplaced';

  const first = E.resolveArcherShot(state, archer, foe, 1, null);
  assert.equal(first.result, 'miss');
  assert.equal(first.turnEnds, true);
  assert.equal(archer.bulletsRemaining, 1);
  assert.equal(foe.location, 'board');
  assert.equal(archer.col, 4);
  const capped = E.resolveArcherShot(state, archer, foe, 6, 6);
  assert.equal(capped.ok, false);
  assert.equal(capped.reason, 'cap');
  assert.equal(archer.bulletsRemaining, 1);

  X.prepareTurn(state, 'south');
  const second = E.resolveArcherShot(state, archer, foe, 2, null);
  assert.equal(second.result, 'miss');
  assert.equal(archer.bulletsRemaining, 0);
  assert.equal(E.canArcherFire(archer), false);
  const third = E.resolveArcherShot(state, archer, foe, 6, 6);
  assert.equal(third.reason, 'empty');
  assert.equal(E.movementModifier('archer', archer, state), 0);
  assert.equal(E.attackModifier(archer, state), 0);
  assert.equal(E.computeAllowance('archer', 4, archer, state), 4);
});

test('archer hit table: miss ends the turn, hit kills, jails, or saves', () => {
  function shot(aim, armor, vip) {
    const state = extMatch({ south: 'archer', north: 'warrior' });
    const archer = put(state, 'south-archer-ext', 3, 2);
    const id = vip ? 'north-vip-0' : 'north-normal-3';
    const foe = put(state, id, 3, 5);
    const res = E.resolveArcherShot(state, archer, foe, aim, armor);
    return { state, archer, foe, res };
  }
  [1, 2, 3].forEach(aim => {
    const { res, foe, archer } = shot(aim, 1, false);
    assert.equal(res.result, 'miss', 'aim ' + aim);
    assert.equal(res.turnEnds, true);
    assert.equal(foe.location, 'board');
    assert.equal(archer.bulletsRemaining, 1);
  });
  [4, 5, 6].forEach(aim => {
    [1, 2].forEach(armor => {
      const { res, foe, state } = shot(aim, armor, false);
      assert.equal(res.result, 'killed', aim + '/' + armor);
      assert.equal(res.turnEnds, false);
      assert.equal(foe.location, 'dead');
      assert.notEqual(state.phase, 'gameover');
    });
    [3, 4, 5].forEach(armor => {
      const { res, foe } = shot(aim, armor, false);
      assert.equal(res.result, 'jail', aim + '/' + armor);
      assert.equal(foe.location, 'jail');
      assert.equal(res.turnEnds, false);
    });
    const saved = shot(aim, 6, false);
    assert.equal(saved.res.result, 'armor');
    assert.equal(saved.res.turnEnds, false);
    assert.equal(saved.foe.location, 'board');
    assert.equal(saved.foe.col, 3);
  });
  const vip = shot(6, 1, true);
  assert.equal(vip.res.outcome, 'vip-captured');
  assert.equal(vip.state.phase, 'gameover');
  assert.equal(vip.state.winner, 'south');
  assert.equal(vip.foe.location, 'dead');
});

test('archer range is 2 only while the archer stands in a trench', () => {
  const state = extMatch({ south: 'archer', north: 'warrior' });
  const archer = put(state, 'south-archer-ext', 4, 2);
  const foe = put(state, 'north-normal-3', 4, 5);
  const beside = put(state, 'north-normal-4', 8, 2);

  state.trenches.push({ sourceId: 'other', team: 'north', col: 5, row: 2, level: 'over' });
  assert.equal(E.archerRange(state, archer), 3);
  assert.ok(E.archerTargets(state, archer).targets.some(t => t.enemy.id === foe.id));

  state.trenches.push({ sourceId: 'path', team: 'north', col: 4, row: 3, level: 'over' });
  assert.equal(E.archerRange(state, archer), 3);
  assert.ok(E.archerTargets(state, archer).targets.some(t => t.enemy.id === foe.id));

  state.trenches.push({ sourceId: 'under-target', team: 'north', col: 4, row: 5, level: 'over' });
  assert.equal(E.archerRange(state, archer), 3);
  assert.equal(X.isUnattackable(state, foe), true);
  assert.ok(!E.archerTargets(state, archer).targets.some(t => t.enemy.id === foe.id));
  const rejected = E.resolveArcherShot(state, archer, foe, 6, 1);
  assert.equal(rejected.reason, 'unattackable');
  assert.equal(archer.bulletsRemaining, 2);
  assert.equal(foe.location, 'board');

  state.trenches = state.trenches.filter(t => t.sourceId !== 'under-target');
  state.trenches.push({ sourceId: 'archer-stands', team: 'south', col: 4, row: 2, level: 'over' });
  assert.equal(E.archerRange(state, archer), 2);
  assert.ok(!E.archerTargets(state, archer).targets.some(t => t.enemy.id === foe.id));
  const near = put(state, 'north-doctor-1', 4, 4);
  assert.ok(E.archerTargets(state, archer).targets.some(t => t.enemy.id === near.id));
  assert.equal(E.archerRange(state, beside), 3);
  beside.location = 'unplaced';
});

function raySquares(info) {
  return info.rays.flatMap(ray => ray.squares.map(s => s.col + ',' + s.row));
}

function onRay(info, col, row) {
  return raySquares(info).includes(col + ',' + row);
}

function raySquare(info, col, row) {
  for (const ray of info.rays) {
    const sq = ray.squares.find(s => s.col === col && s.row === row);
    if (sq) return sq;
  }
  return null;
}

test('archer arrows follow orthogonal movement paths and may turn', () => {
  const state = extMatch({ south: 'archer', north: 'warrior' });
  const archer = put(state, 'south-archer-ext', 4, 2);
  const empty = E.archerTargets(state, archer);
  assert.equal(empty.range, 3);
  assert.equal(empty.targets.length, 0);
  const step1 = empty.rays.flatMap(r => r.squares).filter(s => s.cost === 1);
  assert.equal(j(step1.map(s => [s.col, s.row]).sort()), j([[3, 2], [4, 1], [4, 3], [5, 2]].sort()));
  step1.forEach(sq => {
    assert.ok(sq.col === archer.col || sq.row === archer.row, 'a single step is orthogonal');
  });
  assert.equal(raySquare(empty, 5, 3).cost, 2, 'a diagonal neighbor takes two orthogonal steps');
  assert.equal(raySquare(empty, 6, 3).cost, 3, 'a bent path of three steps is in range');
  assert.equal(raySquare(empty, 4, 5).cost, 3);
  assert.equal(raySquare(empty, 7, 2).cost, 3);
  assert.ok(!onRay(empty, 6, 4), 'manhattan 4 is beyond 3 steps');
  assert.ok(!onRay(empty, 7, 5), 'a 3-step diagonal is six orthogonal steps');
  assert.ok(!onRay(empty, 8, 2), 'four squares east is out of range');
  assert.ok(!onRay(empty, 4, 6), 'the river is not a square an arrow can stop on');
  empty.rays.forEach(ray => {
    ray.squares.forEach(sq => {
      assert.ok(sq.cost >= 1 && sq.cost <= 3);
      assert.ok(sq.col >= 1 && sq.col <= 8 && sq.row >= 1 && sq.row <= 11);
    });
  });

  state.warHorns.push({ sourceId: 'horn', team: 'south' });
  assert.equal(E.movementModifier('archer', archer, state), 1, 'war horn still speeds walking');
  assert.equal(E.archerRange(state, archer), 3, 'movement bonuses do not lengthen an arrow');
  assert.ok(!onRay(E.archerTargets(state, archer), 8, 2));
  state.warHorns.length = 0;

  const vertical = put(state, 'north-normal-3', 4, 5);
  const horizontal = put(state, 'north-doctor-1', 7, 2);
  const bend = put(state, 'north-normal-4', 6, 3);
  const farDiag = put(state, 'north-sneaker-2', 7, 5);
  const tooFar = put(state, 'north-vip-0', 8, 2);
  const aimed = E.archerTargets(state, archer);
  const hitIds = aimed.targets.map(t => t.enemy.id).sort();
  assert.equal(j(hitIds), j([vertical.id, horizontal.id, bend.id].sort()));
  assert.ok(!aimed.targets.some(t => t.enemy.id === farDiag.id));
  assert.ok(!aimed.targets.some(t => t.enemy.id === tooFar.id));
  assert.equal(E.resolveArcherShot(state, archer, farDiag, 6, 1).reason, 'out-of-range');
  assert.equal(E.resolveArcherShot(state, archer, tooFar, 6, 1).reason, 'out-of-range');
  assert.equal(archer.bulletsRemaining, 2);
  assert.equal(farDiag.location, 'board');
  const killed = E.resolveArcherShot(state, archer, bend, 6, 1);
  assert.equal(killed.result, 'killed');
  assert.equal(bend.location, 'dead');
  assert.equal(archer.bulletsRemaining, 1);

  X.prepareTurn(state, 'south');
  state.trenches.push({ sourceId: 'stand', team: 'south', col: 4, row: 2, level: 'over' });
  const nearCorner = put(state, 'north-warrior-ext', 5, 3);
  const shortened = E.archerTargets(state, archer);
  assert.equal(shortened.range, 2);
  assert.equal(raySquare(shortened, 5, 3).cost, 2);
  assert.ok(shortened.targets.some(t => t.enemy.id === nearCorner.id));
  assert.ok(onRay(shortened, 4, 4));
  assert.ok(!shortened.targets.some(t => t.enemy.id === vertical.id));
  assert.ok(!shortened.targets.some(t => t.enemy.id === horizontal.id));
  assert.ok(!onRay(shortened, 6, 3));
  assert.ok(!onRay(shortened, 6, 4));
  assert.ok(!onRay(shortened, 4, 5));
  assert.ok(!onRay(shortened, 7, 2));
  assert.ok(!onRay(shortened, 7, 5));
  assert.equal(E.resolveArcherShot(state, archer, vertical, 6, 1).reason, 'out-of-range');
  assert.equal(E.resolveArcherShot(state, archer, farDiag, 6, 1).reason, 'out-of-range');
  assert.equal(archer.bulletsRemaining, 1);

  const blockedLine = extMatch({ south: 'archer', north: 'warrior' });
  const bow = put(blockedLine, 'south-archer-ext', 4, 2);
  put(blockedLine, 'south-normal-3', 4, 3);
  const behind = put(blockedLine, 'north-normal-3', 4, 5);
  const around = put(blockedLine, 'north-doctor-1', 5, 4);
  assert.ok(!E.archerTargets(blockedLine, bow).targets.some(t => t.enemy.id === behind.id), 'friend blocks the straight line and the detour is 4 steps');
  assert.ok(E.archerTargets(blockedLine, bow).targets.some(t => t.enemy.id === around.id), 'the arrow turns around the friend');
  assert.equal(E.resolveArcherShot(blockedLine, bow, behind, 6, 1).reason, 'out-of-range');
  assert.equal(bow.bulletsRemaining, 2);
  const turned = E.resolveArcherShot(blockedLine, bow, around, 6, 1);
  assert.equal(turned.result, 'killed');
  assert.equal(around.location, 'dead');

  const immortal = extMatch({ south: 'archer', north: 'magic-woman' });
  const bow2 = put(immortal, 'south-archer-ext', 4, 2);
  const witch = put(immortal, 'north-magic-woman-ext', 4, 4);
  const past = put(immortal, 'north-normal-3', 4, 5);
  assert.ok(!E.archerTargets(immortal, bow2).targets.some(t => t.enemy.id === witch.id));
  assert.ok(!E.archerTargets(immortal, bow2).targets.some(t => t.enemy.id === past.id));
  assert.equal(E.resolveArcherShot(immortal, bow2, witch, 6, 1).reason, 'unattackable');
  const side = put(immortal, 'north-normal-4', 6, 3);
  assert.ok(E.archerTargets(immortal, bow2).targets.some(t => t.enemy.id === side.id), 'a clear bent path still hits');
  const dug = put(immortal, 'north-doctor-1', 5, 2);
  immortal.trenches.push({ sourceId: 'dug', team: 'north', col: 5, row: 2, level: 'over' });
  const pastEast = put(immortal, 'north-sneaker-2', 7, 2);
  assert.ok(!E.archerTargets(immortal, bow2).targets.some(t => t.enemy.id === dug.id));
  assert.ok(!E.archerTargets(immortal, bow2).targets.some(t => t.enemy.id === pastEast.id));
  assert.equal(bow2.bulletsRemaining, 2);

  const edge = extMatch({ south: 'archer', north: 'normal' });
  const corner = put(edge, 'south-archer-ext', 1, 1);
  const fromCorner = E.archerTargets(edge, corner);
  const cornerSteps = fromCorner.rays.flatMap(r => r.squares);
  cornerSteps.forEach(sq => {
    assert.ok(sq.col >= 1 && sq.row >= 1);
    assert.ok(sq.cost <= 3);
  });
  assert.equal(j(cornerSteps.filter(s => s.cost === 1).map(s => [s.col, s.row]).sort()), j([[1, 2], [2, 1]]));
  assert.equal(raySquare(fromCorner, 2, 2).cost, 2);
  assert.ok(!onRay(fromCorner, 5, 1));
  assert.ok(!onRay(fromCorner, 3, 3));

  const river = extMatch({ south: 'archer', north: 'normal' });
  const ferry = put(river, 'south-archer-ext', 4, 5);
  const farBank = put(river, 'north-normal-3', 4, 7);
  const hopped = E.archerTargets(river, ferry);
  assert.equal(raySquare(hopped, 4, 7).cost, 1, 'crossing the river is free');
  assert.ok(!onRay(hopped, 4, 6));
  assert.ok(hopped.targets.some(t => t.enemy.id === farBank.id));
  farBank.col = 4;
  farBank.row = 10;
  assert.ok(!E.archerTargets(river, ferry).targets.some(t => t.enemy.id === farBank.id));

  const lava = E.createMatch('lava', 'human');
  const lavaBow = X.makePiece('south', 'archer');
  lava.pieces.push(lavaBow);
  lavaBow.location = 'board';
  lavaBow.col = 4;
  lavaBow.row = 5;
  const acrossBridge = put(lava, 'north-normal-3', 4, 7);
  assert.ok(E.archerTargets(lava, lavaBow).targets.some(t => t.enemy.id === acrossBridge.id));
  lavaBow.col = 1;
  acrossBridge.col = 1;
  assert.equal(E.isLava(E.mapOf(lava), 1, 6), true);
  assert.ok(onRay(E.archerTargets(lava, lavaBow), 1, 6), 'lava can be entered');
  assert.ok(!E.archerTargets(lava, lavaBow).targets.some(t => t.enemy.id === acrossBridge.id), 'lava ends the path');
  assert.equal(E.resolveArcherShot(lava, lavaBow, acrossBridge, 6, 1).reason, 'out-of-range');
  assert.equal(lavaBow.bulletsRemaining, 2);

  const volcano = E.createMatch('volcano', 'human');
  const volcBow = X.makePiece('south', 'archer');
  volcano.pieces.push(volcBow);
  volcBow.location = 'board';
  volcBow.col = 4;
  volcBow.row = 5;
  const overOrange = put(volcano, 'north-normal-3', 4, 7);
  assert.equal(E.isVolcano(E.mapOf(volcano), 4, 6), true);
  const crossed = E.archerTargets(volcano, volcBow);
  assert.ok(crossed.targets.some(t => t.enemy.id === overOrange.id), 'a volcano square does not stop an arrow');
  assert.equal(raySquare(crossed, 4, 7).cost, 2);

  const under = E.createMatch('underground', 'human');
  const climb = X.makePiece('south', 'archer');
  under.pieces.push(climb);
  climb.location = 'board';
  climb.col = 3;
  climb.row = 8;
  climb.level = 'over';
  const climbed = E.archerTargets(under, climb);
  const underSquares = climbed.rays.flatMap(r => r.squares).filter(s => s.level === 'under');
  assert.equal(underSquares.length, 1, 'a ladder spends the step and ends the path');
  assert.equal(j([underSquares[0].col, underSquares[0].row, underSquares[0].cost]), j([3, 9, 1]));

  const maze = E.createMatch('maze', 'human', {
    extensionsEnabled: true,
    picks: { south: 'archer', north: 'warrior' },
  });
  const map = E.mapOf(maze);
  const sniper = put(maze, 'south-archer-ext', 1, 11);
  const walled = put(maze, 'north-normal-3', 1, 10);
  assert.equal(E.wallBetween(map, 1, 11, 1, 10), true);
  assert.ok(!E.archerTargets(maze, sniper).targets.some(t => t.enemy.id === walled.id));
  assert.equal(E.resolveArcherShot(maze, sniper, walled, 6, 1).reason, 'out-of-range');
  assert.equal(sniper.bulletsRemaining, 2);
  sniper.col = 2;
  sniper.row = 11;
  assert.equal(E.wallBetween(map, 2, 11, 2, 10), true);
  assert.ok(!E.archerTargets(maze, sniper).targets.some(t => t.enemy.id === walled.id), 'both walks around the walled corner are blocked');
  sniper.col = 3;
  walled.col = 3;
  assert.equal(E.wallBetween(map, 3, 11, 3, 10), true);
  assert.ok(E.archerTargets(maze, sniper).targets.some(t => t.enemy.id === walled.id), 'the arrow walks around the wall in 3 steps');
  assert.equal(raySquare(E.archerTargets(maze, sniper), 3, 10).cost, 3);
});

test('CPU archer uses movement-path targets', () => {
  const state = extMatch({ south: 'archer', north: 'warrior' });
  const archer = put(state, 'south-archer-ext', 4, 2);
  const far = put(state, 'north-normal-3', 7, 5);
  assert.equal(Bot.chooseArcherShot(state, archer, E.archerTargets(state, archer).targets), null);

  const bend = put(state, 'north-normal-4', 6, 3);
  const shot = Bot.chooseArcherShot(state, archer, E.archerTargets(state, archer).targets);
  assert.equal(shot.enemy.id, bend.id);

  const nearer = put(state, 'north-doctor-1', 5, 3);
  const closest = Bot.chooseArcherShot(state, archer, E.archerTargets(state, archer).targets);
  assert.equal(closest.enemy.id, nearer.id);

  const vip = put(state, 'north-vip-0', 4, 5);
  const prefer = Bot.chooseArcherShot(state, archer, E.archerTargets(state, archer).targets);
  assert.equal(prefer.enemy.id, vip.id);
  assert.ok(E.archerTargets(state, archer).targets.some(t => t.enemy.id === nearer.id));
  assert.ok(!E.archerTargets(state, archer).targets.some(t => t.enemy.id === far.id));

  state.trenches.push({ sourceId: 'stand', team: 'south', col: 4, row: 2, level: 'over' });
  vip.location = 'unplaced';
  nearer.location = 'unplaced';
  assert.equal(Bot.chooseArcherShot(state, archer, E.archerTargets(state, archer).targets), null, 'trench range 2 cannot reach the bend');
  bend.col = 5;
  bend.row = 3;
  const fromTrench = Bot.chooseArcherShot(state, archer, E.archerTargets(state, archer).targets);
  assert.equal(fromTrench.enemy.id, bend.id);
});

test('trench occupants and the Magic Woman cannot be attacked, shot, or captured', () => {
  const state = extMatch({ south: 'warrior', north: 'magic-woman' });
  const warrior = put(state, 'south-warrior-ext', 4, 3);
  const normal = put(state, 'south-normal-3', 6, 3);
  const woman = put(state, 'north-magic-woman-ext', 4, 4);
  const dug = put(state, 'north-normal-3', 6, 4);
  state.trenches.push({ sourceId: 'finder', team: 'north', col: 6, row: 4, level: 'over' });

  assert.equal(X.isUnattackable(state, woman), true);
  assert.equal(X.isUnattackable(state, dug), true);
  assert.equal(X.isUnattackable(state, warrior), false);
  assert.equal(E.adjacentEnemies(state, warrior.col, warrior.row, 'south', 'over', warrior).length, 0);
  assert.equal(E.adjacentEnemies(state, normal.col, normal.row, 'south', 'over', normal).length, 0);

  const melee = E.resolveFight(state, warrior, woman, 6, 1, 1);
  assert.equal(melee.blocked, true);
  assert.equal(woman.location, 'board');
  assert.equal(woman.col, 4);
  const melee2 = E.resolveFight(state, normal, dug, 6, 1, 1);
  assert.equal(melee2.blocked, true);
  assert.equal(dug.location, 'board');
  assert.equal(dug.col, 6);

  const archer = X.makePiece('south', 'archer');
  state.pieces.push(archer);
  archer.location = 'board';
  archer.col = 2;
  archer.row = 4;
  const aimed = E.archerTargets(state, archer);
  assert.ok(!aimed.targets.some(t => t.enemy.id === woman.id));
  assert.equal(E.resolveArcherShot(state, archer, woman, 6, 1).reason, 'unattackable');
  assert.equal(archer.bulletsRemaining, 2);
  assert.equal(woman.location, 'board');
  archer.col = 6;
  archer.row = 2;
  assert.ok(!E.archerTargets(state, archer).targets.some(t => t.enemy.id === dug.id));
  assert.equal(E.resolveArcherShot(state, archer, dug, 6, 1).reason, 'unattackable');
  assert.equal(dug.location, 'board');
  assert.equal(archer.bulletsRemaining, 2);

  const behind = put(state, 'north-doctor-1', 4, 6);
  warrior.col = 8;
  warrior.row = 3;
  archer.col = 4;
  archer.row = 2;
  assert.ok(!E.archerTargets(state, archer).targets.some(t => t.enemy.id === behind.id));
  assert.ok(!E.archerTargets(state, archer).targets.some(t => t.enemy.id === woman.id));

  woman.col = 8;
  woman.row = 8;
  const loss = E.resolveFight(state, woman, normal, 1, 6, 6);
  assert.equal(loss.loserOutcome, 'unattackable');
  assert.equal(woman.location, 'board');
  assert.equal(normal.location, 'board');

});

test('magic woman aura is +2 only while a teammate is adjacent', () => {
  const state = extMatch({ south: 'magic-woman', north: 'warrior' });
  const woman = put(state, 'south-magic-woman-ext', 4, 2);
  const mate = put(state, 'south-normal-3', 5, 2);
  const enemy = put(state, 'north-normal-3', 5, 3);
  assert.equal(X.receivesAura(state, mate), true);
  assert.equal(X.receivesAura(state, woman), false);
  assert.equal(E.movementModifier('normal', mate, state), 2);
  assert.equal(E.computeAllowance('normal', 3, mate, state), 5);
  assert.equal(E.attackModifier(mate, state, enemy), 2);
  const near = E.computeFightScores(mate, enemy, 3, 3, state);
  assert.equal(near.attackerMod, 2);

  mate.col = 8;
  mate.row = 2;
  assert.equal(X.receivesAura(state, mate), false);
  assert.equal(E.attackModifier(mate, state, enemy), 0);
  assert.equal(E.computeAllowance('normal', 3, mate, state), 3);
  enemy.col = 4;
  enemy.row = 3;
  assert.equal(E.attackModifier(enemy, state, woman), 0);
  assert.equal(E.movementModifier('normal', enemy, state), 0);
});

test('item finder locks one item for the game; shield still blocks the other two after it expires', () => {
  const state = extMatch({ south: 'item-finder', north: 'item-finder' });
  const finder = put(state, 'south-item-finder-ext', 3, 1);
  const mate = put(state, 'south-normal-3', 4, 1);
  const foeFinder = put(state, 'north-item-finder-ext', 3, 11);
  assert.equal(j(X.legalItems(state, finder)), j(['war-horn', 'shovel', 'shield']));

  const wrong = X.useItem(state, finder.id, 'shield', { targetId: foeFinder.id });
  assert.equal(wrong.ok, false);
  assert.equal(finder.itemUsed, null);

  const horn = X.useItem(state, finder.id, 'war-horn');
  assert.equal(horn.ok, true);
  assert.equal(E.movementModifier('normal', mate, state), 1);
  assert.equal(E.movementModifier('normal', foeFinder, state), 0);
  assert.equal(X.useItem(state, finder.id, 'shovel').reason, 'locked');
  assert.equal(X.useItem(state, finder.id, 'shield', { targetId: mate.id }).reason, 'locked');
  assert.equal(state.trenches.length, 0);

  const again = extMatch({ south: 'item-finder', north: 'warrior' });
  const giver = put(again, 'south-item-finder-ext', 2, 2);
  const bearer = put(again, 'south-doctor-1', 3, 2);
  const foe = put(again, 'north-warrior-ext', 3, 3);
  assert.equal(X.useItem(again, giver.id, 'shield', { targetId: bearer.id }).ok, true);
  assert.equal(bearer.shield.turnsRemaining, 5);
  const penalised = E.computeFightScores(foe, bearer, 3, 3, again);
  assert.equal(penalised.attackerMod, 2);
  const saved = E.resolveFight(again, foe, bearer, 6, 1, 1, 6);
  assert.equal(saved.loserOutcome, 'shield-save');
  assert.equal(bearer.location, 'board');
  const lost = E.resolveFight(again, foe, bearer, 6, 1, 1, 2);
  assert.equal(lost.loserOutcome, 'killed');
  assert.equal(bearer.location, 'dead');

  const timed = extMatch({ south: 'item-finder', north: 'normal' });
  const giver2 = put(timed, 'south-item-finder-ext', 2, 2);
  const bearer2 = put(timed, 'south-normal-3', 4, 2);
  X.useItem(timed, giver2.id, 'shield', { targetId: bearer2.id });
  for (let i = 0; i < 4; i++) X.tickEndOfTurn(timed, 'south');
  assert.equal(bearer2.shield.turnsRemaining, 1);
  X.tickEndOfTurn(timed, 'south');
  assert.equal(bearer2.shield, null);
  assert.equal(X.useItem(timed, giver2.id, 'war-horn').reason, 'locked');
  assert.equal(X.useItem(timed, giver2.id, 'shovel').reason, 'locked');
  assert.equal(X.legalItems(timed, giver2).length, 0);
});

test('shovel digs the finder square; non-VIPs stay at most 3 turns; VIPs cannot enter', () => {
  const state = extMatch({ south: 'item-finder', north: 'warrior' });
  const finder = put(state, 'south-item-finder-ext', 4, 2);
  finder.location = 'unplaced';
  assert.equal(X.useItem(state, finder.id, 'shovel').ok, false);
  finder.location = 'board';
  assert.equal(X.useItem(state, finder.id, 'shovel').ok, true);
  assert.equal(state.trenches.length, 1);
  assert.equal(state.trenches[0].col, 4);
  assert.equal(state.trenches[0].row, 2);
  assert.equal(finder.itemUsed, 'shovel');

  const guest = put(state, 'north-normal-3', 4, 3);
  guest.col = 4;
  guest.row = 2;
  finder.col = 5;
  finder.row = 2;
  assert.equal(X.mustLeaveTrench(state, guest), false);
  X.tickEndOfTurn(state, 'north');
  X.tickEndOfTurn(state, 'north');
  assert.equal(guest.trenchTurns, 2);
  assert.equal(X.mustLeaveTrench(state, guest), false);
  X.tickEndOfTurn(state, 'north');
  assert.equal(guest.trenchTurns, 3);
  assert.equal(X.mustLeaveTrench(state, guest), true);

  guest.col = 6;
  guest.row = 2;
  const vip = put(state, 'south-vip-0', 4, 4);
  const reach = E.computeReachableSquares(state, vip, 2);
  assert.ok(!reachableHas(reach, 4, 2));
  const walker = put(state, 'south-normal-4', 2, 2);
  const walk = E.computeReachableSquares(state, walker, 3);
  assert.ok(reachableHas(walk, 4, 2));
});

test('killing an item finder ends only that finder\'s horn, trench, and shield', () => {
  const state = extMatch({ south: 'item-finder', north: 'item-finder' });
  const south = put(state, 'south-item-finder-ext', 3, 2);
  const north = put(state, 'north-item-finder-ext', 3, 10);
  const southMate = put(state, 'south-normal-3', 4, 2);
  const northMate = put(state, 'north-normal-3', 4, 10);
  X.useItem(state, south.id, 'shovel');
  south.col = 5;
  south.row = 2;
  X.useItem(state, north.id, 'war-horn');
  northMate.shield = null;
  const shieldState = extMatch({ south: 'item-finder', north: 'item-finder' });
  const south2 = put(shieldState, 'south-item-finder-ext', 2, 2);
  const north2 = put(shieldState, 'north-item-finder-ext', 2, 10);
  const bearer = put(shieldState, 'south-doctor-1', 3, 2);
  const northBearer = put(shieldState, 'north-doctor-1', 3, 10);
  X.useItem(shieldState, south2.id, 'shield', { targetId: bearer.id });
  X.useItem(shieldState, north2.id, 'shield', { targetId: northBearer.id });

  const slayer = put(state, 'north-normal-4', 5, 3);
  const killed = E.resolveFight(state, slayer, south, 6, 1, 1);
  assert.equal(killed.loserOutcome, 'killed');
  assert.equal(south.location, 'dead');
  assert.equal(state.trenches.length, 0);
  assert.equal(state.warHorns.length, 1);
  assert.equal(state.warHorns[0].team, 'north');
  assert.equal(E.movementModifier('normal', northMate, state), 1);
  assert.equal(E.movementModifier('normal', southMate, state), 0);

  const arrow = X.makePiece('north', 'archer');
  shieldState.pieces.push(arrow);
  arrow.location = 'board';
  arrow.col = 4;
  arrow.row = 5;
  south2.col = 4;
  south2.row = 2;
  const shot = E.resolveArcherShot(shieldState, arrow, south2, 6, 1);
  assert.equal(shot.result, 'killed');
  assert.equal(bearer.shield, null);
  assert.ok(northBearer.shield);
  assert.equal(northBearer.shield.turnsRemaining, 5);

  const buried = extMatch({ south: 'item-finder', north: 'archer' });
  const digger = put(buried, 'south-item-finder-ext', 4, 2);
  X.useItem(buried, digger.id, 'shovel');
  assert.equal(buried.trenches.length, 1);
  const erupted = E.applyVolcano(buried, digger, 6);
  assert.equal(erupted.died, true);
  assert.equal(buried.trenches.length, 0);

  const jailed = extMatch({ south: 'item-finder', north: 'archer' });
  const prisoner = put(jailed, 'south-item-finder-ext', 4, 4);
  X.useItem(jailed, prisoner.id, 'shovel');
  prisoner.col = 4;
  prisoner.row = 5;
  const bow = put(jailed, 'north-archer-ext', 4, 8);
  const sent = E.resolveArcherShot(jailed, bow, prisoner, 5, 4);
  assert.equal(sent.result, 'jail');
  assert.equal(jailed.trenches.length, 1);
});

test('CPU turns pass to the next player without a human confirmation', () => {
  const classicBot = E.createMatch('classic', 'bot');
  classicBot.phase = 'playing';
  classicBot.turn = 'north';
  assert.equal(E.requiresHumanTurnEnd(classicBot), false);
  classicBot.turn = E.nextTeam(classicBot, classicBot.turn);
  assert.equal(classicBot.turn, 'south');
  assert.equal(E.requiresHumanTurnEnd(classicBot), true);

  const classicHuman = E.createMatch('classic', 'human');
  classicHuman.phase = 'playing';
  classicHuman.turn = 'south';
  assert.equal(E.requiresHumanTurnEnd(classicHuman), true);
  classicHuman.turn = 'north';
  assert.equal(E.requiresHumanTurnEnd(classicHuman), true);

  const fourHuman = E.createMatch('four', 'human');
  fourHuman.phase = 'playing';
  ['west', 'east'].forEach(team => {
    fourHuman.turn = team;
    assert.equal(E.requiresHumanTurnEnd(fourHuman), false, team);
  });
  ['south', 'north'].forEach(team => {
    fourHuman.turn = team;
    assert.equal(E.requiresHumanTurnEnd(fourHuman), true, team);
  });

  const fourBot = E.createMatch('four', 'bot');
  fourBot.phase = 'playing';
  const seen = [];
  let team = 'east';
  while (team !== 'south') {
    fourBot.turn = team;
    assert.equal(E.requiresHumanTurnEnd(fourBot), false, team);
    seen.push(team);
    team = E.nextTeam(fourBot, team);
  }
  fourBot.turn = team;
  assert.equal(E.requiresHumanTurnEnd(fourBot), true);
  assert.deepEqual(seen.concat(team), ['east', 'north', 'west', 'south']);
});
