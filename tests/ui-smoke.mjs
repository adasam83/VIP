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
  assert.match(cpuText, /CPU voted/);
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
      assert.equal(await page.$$eval('.square.ladder', els => els.length), 8);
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

  console.log('UI smoke passed (' + base + ')');
} finally {
  await browser.close();
}
