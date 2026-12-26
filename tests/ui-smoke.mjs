// Headless Chrome pass over map voting and every board.
// Usage: node tests/ui-smoke.mjs [baseUrl]
// Requires puppeteer-core (resolved from PUPPETEER_CORE or /tmp/vip-ui) and Google Chrome.

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const puppeteerPath = process.env.PUPPETEER_CORE || '/tmp/vip-ui/node_modules/puppeteer-core';
const puppeteer = require(puppeteerPath);

const base = process.argv[2] || 'http://127.0.0.1:8765/web/index.html';
const chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome';

const errors = [];

function track(page) {
  page.on('pageerror', err => errors.push('pageerror: ' + err.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push('console: ' + msg.text());
  });
}

async function boot(page) {
  errors.length = 0;
  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__VIP_DEBUG__ && window.VIPEngine);
}

async function armCpuPromptWatch(page) {
  await page.evaluate(() => {
    window.__cpuPrompt = null;
    if (window.__cpuPromptObs) window.__cpuPromptObs.disconnect();
    const ids = ['endTurnBtn', 'fightContinueBtn', 'rescueBtn', 'handoffOverlay'];
    const obs = new MutationObserver(() => {
      const st = window.__VIP_DEBUG__ && window.__VIP_DEBUG__.state;
      if (!st || !st.cpuTeams || !st.cpuTeams.includes(st.turn)) return;
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) window.__cpuPrompt = id + ':' + (el.textContent || '').trim();
      });
      const end = document.getElementById('endTurnBtn');
      if (end && /continue/i.test(end.textContent || '')) window.__cpuPrompt = 'end-turn-label:' + end.textContent;
      const hint = document.getElementById('turnHint');
      if (hint && /click continue|end cpu|end the cpu/i.test(hint.textContent || '')) {
        window.__cpuPrompt = 'hint:' + hint.textContent;
      }
    });
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) obs.observe(el, { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true });
    });
    const hint = document.getElementById('turnHint');
    if (hint) obs.observe(hint, { childList: true, characterData: true, subtree: true });
    window.__cpuPromptObs = obs;
  });
}

async function assertNoCpuPrompt(page) {
  const prompt = await page.evaluate(() => window.__cpuPrompt);
  assert.equal(prompt, null, prompt || '');
}

async function waitForHumanTurn(page, team, timeout) {
  await page.waitForFunction(expected => {
    const d = window.__VIP_DEBUG__;
    return d.state.phase === 'playing'
      && d.state.turn === expected
      && d.ui.mode === 'select-piece'
      && !d.ui.busy;
  }, { timeout: timeout || 20000 }, team);
  await assertNoCpuPrompt(page);
  const end = await page.$eval('#endTurnBtn', el => ({
    hidden: el.classList.contains('hidden'),
    text: el.textContent,
  }));
  assert.equal(end.hidden, true);
  assert.equal(end.text, 'End Turn');
  const fight = await page.$eval('#fightContinueBtn', el => el.classList.contains('hidden'));
  assert.equal(fight, true);
}

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  track(page);
  await boot(page);

  const cssSource = await page.evaluate(async () => {
    const res = await fetch('style.css');
    return res.text();
  });
  assert.match(cssSource, /\.die\s*\{[^}]*color-scheme:\s*only light/s);
  const computedScheme = await page.evaluate(() => {
    for (const sheet of document.styleSheets) {
      for (const rule of sheet.cssRules) {
        if (rule.selectorText === '.die') return rule.style.colorScheme;
      }
    }
    return '';
  });
  assert.ok(computedScheme === 'only light' || computedScheme === 'light only');

  await page.click('#mode2pBtn');
  await page.waitForSelector('.vote-card');
  const cards = await page.$$eval('.vote-card', els => els.map(el => el.dataset.mapId));
  assert.deepEqual(cards, ['classic', 'flag', 'maze', 'lava', 'volcano', 'portal', 'underground', 'four']);
  const previews = await page.$$eval('.vote-card .mini-cell', els => els.length);
  assert.ok(previews > 80, 'map cards show board previews');

  await page.click('.vote-card[data-map-id="flag"]');
  await page.waitForSelector('#handoffOverlay:not(.hidden)');
  await page.click('#handoffBtn');
  await page.waitForFunction(() => document.getElementById('voteTitle').textContent.includes('Player 2'));
  await page.click('.vote-card[data-map-id="flag"]');
  await page.waitForSelector('#voteResultOverlay:not(.hidden)');
  const agreed = await page.$eval('#voteResultText', el => el.textContent);
  assert.match(agreed, /Both votes are Flag/);
  await page.click('#voteGoBtn');
  await page.waitForSelector('#extBlockedOverlay:not(.hidden)');
  const blocked = await page.$eval('#extBlockedText', el => el.textContent);
  assert.match(blocked, /Extensions unavailable on this map/);
  assert.match(blocked, /fits 5/);
  await page.click('#extBlockedBtn');
  await page.waitForSelector('.square.flag');
  const extChip = await page.$eval('#extChip', el => el.textContent);
  assert.match(extChip, /Extensions off/);
  const flags = await page.$$eval('.square.flag', els => els.length);
  assert.equal(flags, 2);
  assert.equal(errors.length, 0, errors.join('\n'));

  // Disagreeing votes name both maps and the winner.
  await page.evaluate(() => window.__VIP_DEBUG__.startOnMap('human', 'classic'));
  await page.evaluate(() => {
    document.getElementById('resetBtn').onclick = null;
  });
  // Drive the vote UI directly so the coin-flip copy is covered without a confirm dialog.
  await page.evaluate(() => {
    document.getElementById('mode2pBtn').click();
  });
  await page.waitForSelector('.vote-card');
  await page.click('.vote-card[data-map-id="lava"]');
  await page.waitForSelector('#handoffOverlay:not(.hidden)');
  await page.click('#handoffBtn');
  await page.click('.vote-card[data-map-id="maze"]');
  await page.waitForSelector('#voteResultOverlay:not(.hidden)');
  const flipped = await page.$eval('#voteResultText', el => el.textContent);
  assert.match(flipped, /Player 1 voted Lava Bridge/);
  assert.match(flipped, /Player 2 voted Maze/);
  assert.match(flipped, /coin flip chose (Lava Bridge|Maze)/);
  const winnerMarked = await page.$$eval('.vote-pill.winner .what', els => els.map(e => e.textContent));
  assert.equal(winnerMarked.length, 1);
  assert.ok(['Lava Bridge', 'Maze'].includes(winnerMarked[0]));

  // CPU casts the second vote with no handoff.
  await page.evaluate(() => document.getElementById('modeBotBtn').click());
  await page.waitForSelector('.vote-card');
  await page.click('.vote-card[data-map-id="volcano"]');
  await page.waitForSelector('#voteResultOverlay:not(.hidden)');
  const cpuText = await page.$eval('#voteResultText', el => el.textContent);
  const cpuVoters = await page.$$eval('.vote-pill .who', els => els.map(e => e.textContent));
  assert.deepEqual(cpuVoters, ['Player 1', 'CPU']);
  assert.match(cpuText, /CPU voted|Both votes are Volcano/);
  assert.equal(await page.$('#handoffOverlay:not(.hidden)'), null);

  const checks = {
    classic: async () => {
      assert.equal(await page.$$eval('.square', els => els.length), 88);
      assert.ok(await page.$$eval('.square.river', els => els.length) >= 8);
    },
    flag: async () => {
      assert.equal(await page.$$eval('.square.flag', els => els.length), 2);
    },
    maze: async () => {
      assert.ok(await page.$$eval('.wall-edge', els => els.length) >= 40);
      assert.equal(await page.$$eval('.square.jail', els => els.length), 4);
      assert.ok(await page.$$eval('.square.sneaker', els => els.length) >= 2);
    },
    lava: async () => {
      assert.equal(await page.$$eval('.square.lava', els => els.length), 6);
      assert.equal(await page.$$eval('.square.bridge', els => els.length), 2);
    },
    volcano: async () => {
      assert.equal(await page.$$eval('.square.volcano', els => els.length), 23);
      assert.equal(await page.$$eval('.emblem', els => els.length), 1);
    },
    portal: async () => {
      assert.equal(await page.$$eval('.square.portal', els => els.length), 2);
      assert.equal(await page.$$eval('.square.vip-area', els => els.length), 8);
      assert.equal(await page.$$eval('.square.sneaker-public', els => els.length), 4);
    },
    underground: async () => {
      assert.equal(await page.$$eval('.level-title', els => els.map(e => e.textContent).join(',')), 'Overground,Underground');
      assert.equal(await page.$$eval('.square.ladder', els => els.length), 4);
    },
    four: async () => {
      assert.equal(await page.$$eval('.square[data-col="1"][data-row="1"]', els => els.length), 0);
      assert.equal(await page.$$eval('.square.river-center', els => els.length), 4);
      assert.equal(await page.$eval('#mapChip', el => el.textContent), 'Four-Player');
      const cpus = await page.evaluate(() => window.__VIP_DEBUG__.state.cpuTeams.join(','));
      assert.equal(cpus, 'west,east');
    },
  };

  for (const id of Object.keys(checks)) {
    errors.length = 0;
    await page.evaluate(mapId => window.__VIP_DEBUG__.startOnMap('human', mapId), id);
    await page.waitForSelector('.square');
    await checks[id]();
    assert.equal(errors.length, 0, id + ' console:\n' + errors.join('\n'));
  }

  // Desktop: the two levels sit side by side. Mobile: they stack.
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluate(() => window.__VIP_DEBUG__.startOnMap('human', 'underground'));
  await page.waitForSelector('.level-frame');
  const desktop = await page.$$eval('.level-frame', els => els.map(el => el.getBoundingClientRect().toJSON()));
  assert.ok(desktop[1].left >= desktop[0].right - 2, 'desktop levels are side by side');

  await page.setViewport({ width: 390, height: 844 });
  await page.evaluate(() => window.__VIP_DEBUG__.startOnMap('human', 'underground'));
  await page.waitForSelector('.level-frame');
  const mobile = await page.$$eval('.level-frame', els => els.map(el => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, width: r.width };
  }));
  assert.ok(mobile[1].top >= mobile[0].bottom - 8, 'mobile levels stack');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  assert.equal(overflow, true, 'underground mobile does not overflow horizontally');

  await page.evaluate(() => window.__VIP_DEBUG__.startOnMap('human', 'four'));
  await page.waitForSelector('.square.river-center');
  const fourOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  assert.equal(fourOverflow, true, 'four-player mobile does not overflow horizontally');
  const fourWidth = await page.$eval('.board-wrap.four', el => el.getBoundingClientRect().width);
  assert.ok(fourWidth <= 390, 'four-player board fits a phone');

  await page.setViewport({ width: 1280, height: 900 });
  errors.length = 0;
  await page.evaluate(() => window.__VIP_DEBUG__.startOnMap('bot', 'four'));
  const botCpus = await page.evaluate(() => window.__VIP_DEBUG__.state.cpuTeams.join(','));
  assert.equal(botCpus, 'north,west,east');
  assert.equal(errors.length, 0, errors.join('\n'));

  page.setDefaultTimeout(25000);

  // A real CPU turn in a 2-player game advances to the human with no click.
  await armCpuPromptWatch(page);
  await page.evaluate(() => {
    window.__VIP_DEBUG__.setFast(true);
    window.__VIP_DEBUG__.startPlaying('bot', 'classic', 'north');
  });
  await waitForHumanTurn(page, 'south');
  const botLog = await page.$eval('#logPanel', el => el.textContent);
  assert.match(botLog, /can move up to/);

  // Four-player, two humans: the CPU (East) hands straight to the next human.
  await armCpuPromptWatch(page);
  await page.evaluate(() => {
    window.__VIP_DEBUG__.setFast(true);
    window.__VIP_DEBUG__.startPlaying('human', 'four', 'east');
  });
  await waitForHumanTurn(page, 'north');

  // Four-player, human vs three CPUs: East, North, and West all pass themselves.
  await armCpuPromptWatch(page);
  await page.evaluate(() => {
    window.__VIP_DEBUG__.setFast(true);
    window.__VIP_DEBUG__.startPlaying('bot', 'four', 'east');
  });
  await waitForHumanTurn(page, 'south', 25000);

  // Jail rescue on a CPU turn does not ask the human to end it.
  await armCpuPromptWatch(page);
  await page.evaluate(() => {
    const debug = window.__VIP_DEBUG__;
    debug.setFast(true);
    debug.startPlaying('bot', 'classic', 'north', { auto: false });
    const st = debug.state;
    Object.keys(st.reserve).forEach(t => { st.reserve[t] = []; });
    st.pieces.forEach(p => {
      p.location = 'unplaced';
      p.col = null;
      p.row = null;
      p.level = 'over';
      p.jailId = null;
      p.jailSlot = null;
      p.captorTeam = null;
    });
    const prisoner = st.pieces.find(p => p.id === 'north-sneaker-2');
    window.VIPEngine.sendToJailOrReserve(st, prisoner, 'south');
    const doctor = st.pieces.find(p => p.id === 'north-doctor-1');
    doctor.location = 'board';
    doctor.col = 6;
    doctor.row = 1;
    doctor.level = 'over';
  });
  await page.evaluate(() => window.__VIP_DEBUG__.arrive('north-doctor-1'));
  await waitForHumanTurn(page, 'south');

  // A ladder climb ends the CPU turn on its own.
  await armCpuPromptWatch(page);
  await page.evaluate(() => {
    const debug = window.__VIP_DEBUG__;
    debug.setFast(true);
    debug.startPlaying('bot', 'underground', 'north', { auto: false });
    const st = debug.state;
    st.pieces.forEach(p => {
      p.location = 'unplaced';
      p.col = null;
      p.row = null;
      p.level = 'over';
    });
    const climber = st.pieces.find(p => p.id === 'north-normal-3');
    climber.location = 'board';
    climber.col = 3;
    climber.row = 10;
    climber.level = 'over';
  });
  await page.evaluate(() => window.__VIP_DEBUG__.playMove('north-normal-3', 3, 9, 'under'));
  const climbed = await page.evaluate(() => {
    const p = window.__VIP_DEBUG__.state.pieces.find(x => x.id === 'north-normal-3');
    return { col: p.col, row: p.row, level: p.level, location: p.location };
  });
  assert.deepEqual(climbed, { col: 3, row: 9, level: 'under', location: 'board' });
  await waitForHumanTurn(page, 'south');

  // An extension shot does not leave a Continue button up.
  await armCpuPromptWatch(page);
  await page.evaluate(() => {
    const debug = window.__VIP_DEBUG__;
    debug.setFast(true);
    debug.startPlaying('bot', 'classic', 'north', { auto: false });
    const st = debug.state;
    st.pieces.forEach(p => {
      p.location = 'unplaced';
      p.col = null;
      p.row = null;
      p.level = 'over';
    });
    const archer = window.VIPExtensions.makePiece('north', 'archer');
    archer.location = 'board';
    archer.col = 4;
    archer.row = 9;
    archer.level = 'over';
    st.pieces.push(archer);
    const enemy = st.pieces.find(p => p.id === 'south-normal-3');
    enemy.location = 'board';
    enemy.col = 4;
    enemy.row = 7;
    enemy.level = 'over';
  });
  await page.evaluate(() => window.__VIP_DEBUG__.extensionShot('north-archer-ext', 'south-normal-3'));
  await waitForHumanTurn(page, 'south');

  // At normal speed a CPU fight still closes and passes the turn with no click.
  await armCpuPromptWatch(page);
  await page.evaluate(() => {
    const debug = window.__VIP_DEBUG__;
    debug.setFast(false);
    debug.startPlaying('bot', 'classic', 'north', { auto: false });
    const st = debug.state;
    st.pieces.forEach(p => {
      p.location = 'unplaced';
      p.col = null;
      p.row = null;
      p.level = 'over';
    });
    const attacker = st.pieces.find(p => p.id === 'north-normal-3');
    attacker.location = 'board';
    attacker.col = 4;
    attacker.row = 5;
    attacker.level = 'over';
    const defender = st.pieces.find(p => p.id === 'south-normal-3');
    defender.location = 'board';
    defender.col = 4;
    defender.row = 4;
    defender.level = 'over';
  });
  await page.evaluate(() => window.__VIP_DEBUG__.arrive('north-normal-3'));
  await waitForHumanTurn(page, 'south', 25000);
  const overlayHidden = await page.$eval('#fightOverlay', el => el.classList.contains('hidden'));
  assert.equal(overlayHidden, true);

  // A human quiet turn still waits on End Turn.
  await page.evaluate(() => {
    window.__VIP_DEBUG__.setFast(true);
    window.__VIP_DEBUG__.startPlaying('human', 'classic', 'south');
  });
  await page.waitForFunction(() => window.__VIP_DEBUG__.ui.mode === 'select-piece');
  await page.evaluate(() => {
    const p = window.__VIP_DEBUG__.state.pieces.find(x => x.team === 'south' && x.location === 'board' && x.type === 'normal');
    document.querySelector('.token[data-piece-id="' + p.id + '"]').click();
  });
  await page.waitForSelector('#rollMoveBtn:not(.hidden)');
  await page.click('#rollMoveBtn');
  await page.waitForSelector('#stayBtn:not(.hidden)');
  await page.click('#stayBtn');
  await page.waitForSelector('#endTurnBtn:not(.hidden)');
  const humanEnd = await page.$eval('#endTurnBtn', el => el.textContent);
  assert.equal(humanEnd, 'End Turn');
  await page.evaluate(() => new Promise(r => setTimeout(r, 400)));
  assert.equal(await page.evaluate(() => window.__VIP_DEBUG__.state.turn), 'south');
  await page.click('#endTurnBtn');
  await page.waitForFunction(() => window.__VIP_DEBUG__.state.turn === 'north' && window.__VIP_DEBUG__.ui.mode === 'select-piece');

  // Archer: gray straight-line range on select, cleared on deselect or another piece.
  errors.length = 0;
  await page.evaluate(() => window.__VIP_DEBUG__.startSkirmish({
    pieces: [
      { id: 'south-archer-ext', col: 4, row: 2 },
      { id: 'south-normal-3', col: 2, row: 1 },
      { id: 'north-normal-3', col: 4, row: 5 },
      { id: 'north-doctor-1', col: 7, row: 2 },
      { id: 'north-sneaker-2', col: 7, row: 5 },
      { id: 'north-normal-4', col: 6, row: 3 },
      { id: 'north-vip-0', col: 8, row: 2 },
    ],
  }));
  await page.waitForSelector('[data-piece-id="south-archer-ext"]');
  assert.equal(await page.$$eval('.square.attack-range', els => els.length), 0);

  const spread = await page.evaluate(() => {
    function paint(selector) {
      for (const sheet of document.styleSheets) {
        for (const rule of sheet.cssRules) {
          if (rule.selectorText === selector) return rule.style.backgroundColor;
        }
      }
      return '';
    }
    function chroma(color) {
      const m = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
      if (!m) return null;
      const rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
      const max = Math.max(...rgb);
      const min = Math.min(...rgb);
      return (max - min) / (max || 1);
    }
    return {
      move: paint('.square.reachable::after'),
      shot: paint('.square.attack-range::after'),
      moveChroma: chroma(paint('.square.reachable::after')),
      shotChroma: chroma(paint('.square.attack-range::after')),
    };
  });
  assert.ok(spread.moveChroma > spread.shotChroma, 'attack range is grayer than movement range: ' + JSON.stringify(spread));

  await page.click('[data-piece-id="south-archer-ext"]');
  await page.waitForSelector('.square.attack-range');
  const shown = await page.evaluate(() => {
    const cells = Array.from(document.querySelectorAll('.square.attack-range')).map(el => ({
      col: Number(el.dataset.col),
      row: Number(el.dataset.row),
      fight: el.classList.contains('fight-target'),
    }));
    const info = window.__VIP_DEBUG__.E.archerTargets(
      window.__VIP_DEBUG__.state,
      window.__VIP_DEBUG__.state.pieces.find(p => p.id === 'south-archer-ext'),
    );
    return {
      cells,
      rays: info.rays.map(r => r.squares.map(s => s.col + ',' + s.row)),
      targets: info.targets.map(t => t.col + ',' + t.row),
      reachable: document.querySelectorAll('.square.reachable').length,
      mode: window.__VIP_DEBUG__.ui.mode,
    };
  });
  assert.equal(shown.mode, 'archer-choice');
  assert.equal(shown.reachable, 0, 'shot range does not use the movement highlight');
  const marked = new Set(shown.cells.map(c => c.col + ',' + c.row));
  const expected = new Set(shown.rays.flat());
  assert.deepEqual(marked, expected);
  assert.ok(marked.has('4,5') && marked.has('7,2') && marked.has('6,3'));
  assert.ok(marked.has('5,4'), 'a square reached by turning is highlighted');
  assert.ok(!marked.has('7,5'), 'a long diagonal is outside the 3-step budget');
  assert.ok(!marked.has('8,2'), 'distance 4 is not highlighted');
  shown.cells.forEach(cell => {
    const dist = Math.abs(cell.col - 4) + Math.abs(cell.row - 2);
    assert.ok(dist >= 1 && dist <= 3, cell.col + ',' + cell.row + ' is outside 3 orthogonal steps');
  });
  for (const key of shown.targets) {
    const cell = shown.cells.find(c => c.col + ',' + c.row === key);
    assert.ok(cell && cell.fight, key + ' enemy square is clickable');
  }
  const cursor = await page.$eval('.square.attack-range.fight-target', el => getComputedStyle(el).cursor);
  assert.equal(cursor, 'pointer');
  assert.ok(await page.$$eval('.token.shot-target', els => els.length) >= 3);

  const bulletsBefore = await page.evaluate(() => (
    window.__VIP_DEBUG__.state.pieces.find(p => p.id === 'south-archer-ext').bulletsRemaining
  ));
  await page.click('[data-piece-id="north-sneaker-2"]');
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 80)));
  const bulletsAfterBend = await page.evaluate(() => (
    window.__VIP_DEBUG__.state.pieces.find(p => p.id === 'south-archer-ext').bulletsRemaining
  ));
  assert.equal(bulletsAfterBend, bulletsBefore);
  assert.ok(await page.$$eval('.square.attack-range', els => els.length) > 0);

  await page.click('[data-piece-id="south-archer-ext"]');
  await page.waitForFunction(() => document.querySelectorAll('.square.attack-range').length === 0);
  const deselected = await page.evaluate(() => ({
    mode: window.__VIP_DEBUG__.ui.mode,
    selected: window.__VIP_DEBUG__.ui.selectedPieceId,
  }));
  assert.equal(deselected.mode, 'select-piece');
  assert.equal(deselected.selected, null);

  await page.click('[data-piece-id="south-archer-ext"]');
  await page.waitForSelector('.square.attack-range');
  await page.click('[data-piece-id="south-normal-3"]');
  await page.waitForFunction(() => document.querySelectorAll('.square.attack-range').length === 0);
  assert.equal(await page.evaluate(() => window.__VIP_DEBUG__.ui.mode), 'await-roll');
  assert.equal(await page.evaluate(() => window.__VIP_DEBUG__.ui.selectedPieceId), 'south-normal-3');

  await page.click('[data-piece-id="south-archer-ext"]');
  await page.waitForSelector('.square.attack-range.fight-target');
  await page.click('[data-piece-id="north-normal-4"]');
  await page.waitForFunction(() => {
    const ui = window.__VIP_DEBUG__.ui;
    const archer = window.__VIP_DEBUG__.state.pieces.find(p => p.id === 'south-archer-ext');
    const overlay = document.getElementById('fightOverlay');
    return archer.bulletsRemaining === 1
      && overlay.classList.contains('hidden')
      && !ui.busy
      && ui.mode !== 'resolving'
      && document.querySelectorAll('.square.attack-range').length === 0;
  });

  await page.evaluate(() => window.__VIP_DEBUG__.startSkirmish({
    pieces: [
      { id: 'south-archer-ext', col: 4, row: 2 },
      { id: 'north-normal-3', col: 4, row: 5 },
      { id: 'north-doctor-1', col: 5, row: 3 },
      { id: 'north-normal-4', col: 7, row: 5 },
    ],
    trenches: [{ col: 4, row: 2, team: 'south' }],
  }));
  await page.waitForSelector('[data-piece-id="south-archer-ext"]');
  await page.click('[data-piece-id="south-archer-ext"]');
  await page.waitForSelector('.square.attack-range');
  const trenchRange = await page.evaluate(() => {
    const keys = Array.from(document.querySelectorAll('.square.attack-range')).map(el => el.dataset.col + ',' + el.dataset.row);
    const fights = Array.from(document.querySelectorAll('.square.attack-range.fight-target')).map(el => el.dataset.col + ',' + el.dataset.row);
    return { keys, fights, range: window.__VIP_DEBUG__.E.archerRange(
      window.__VIP_DEBUG__.state,
      window.__VIP_DEBUG__.state.pieces.find(p => p.id === 'south-archer-ext'),
    ) };
  });
  assert.equal(trenchRange.range, 2);
  assert.ok(trenchRange.keys.includes('4,4'));
  assert.ok(trenchRange.fights.includes('5,3'), 'a 2-step turn is in range from a trench');
  assert.ok(!trenchRange.keys.includes('4,5'));
  assert.ok(!trenchRange.keys.includes('6,4'), 'a diagonal two squares away is four orthogonal steps');
  assert.ok(!trenchRange.keys.includes('7,5'));
  trenchRange.keys.forEach(key => {
    const [c, r] = key.split(',').map(Number);
    const dist = Math.abs(c - 4) + Math.abs(r - 2);
    assert.ok(dist >= 1 && dist <= 2, key + ' is outside the trench budget');
  });
  assert.equal(errors.length, 0, errors.join('\n'));

  console.log('UI smoke passed (' + base + ')');
} finally {
  await browser.close();
}
