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
  vm.runInContext(fs.readFileSync(path.join(root, 'web/js/bot.js'), 'utf8'), context);
  return { E: window.VIPEngine, Bot: window.VIPBot, Maps: window.VIPMaps };
}

const { E, Bot } = load();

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

  for (let i = 0; i < 20; i++) {
    const id = E.cpuMapVote(i / 20);
    assert.ok(E.MAP_IDS.includes(id));
  }
  assert.equal(E.cpuMapVote(0), 'classic');
  assert.equal(E.cpuMapVote(0.999), 'four');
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
  const climber = put(state, 'south-normal-3', 6, 8, 'over');
  const reach = E.computeReachableSquares(state, climber, 1);
  assert.ok(reachableHas(reach, 6, 9, 'under'));
  const path = E.findPath(state, climber, 6, 9, 'under');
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
