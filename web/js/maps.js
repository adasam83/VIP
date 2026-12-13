// Map catalog for VIP.
//
// Classic coordinates (every 8×11 map) match RULES.md: column 1–8 left to
// right, row 1 at the bottom (South / Player 1) up to row 11 at the top
// (North / Player 2), river on row 6. The layouts below are written in the
// top-to-bottom numbering used to specify the variant boards (row 1 at the
// top of the screen) and converted with engineRow = 12 − userRow.
//
// The four-player cross is stored with row 1 at the top, matching its spec.
//
// Exposed as window.VIPMaps.

(function (global) {
  'use strict';

  function k(c, r) { return c + ',' + r; }

  function wk(c1, r1, c2, r2) {
    const a = c1 + ',' + r1;
    const b = c2 + ',' + r2;
    return a < b ? a + '|' + b : b + '|' + a;
  }

  function addKeys(set, pairs) {
    pairs.forEach(([c, r]) => set.add(k(c, r)));
    return set;
  }

  function rect(c1, c2, r1, r2) {
    const out = [];
    for (let c = c1; c <= c2; c++) {
      for (let r = r1; r <= r2; r++) out.push([c, r]);
    }
    return out;
  }

  // User top-origin row -> engine bottom-origin row on an 8×11 board.
  function U(c, r) { return [c, 12 - r]; }

  function userRect(c1, c2, r1, r2) {
    return rect(c1, c2, r1, r2).map(([c, r]) => U(c, r));
  }

  function setOf(pairs) {
    return addKeys(new Set(), pairs);
  }

  const TEAMS_2 = ['south', 'north'];
  const HOME_2 = {
    south: { row: 1, cols: [1, 8] },
    north: { row: 11, cols: [1, 8] },
  };

  function classicRiver() {
    const s = new Set();
    for (let c = 1; c <= 8; c++) s.add(k(c, 6));
    return s;
  }

  function base8(extra) {
    return Object.assign({
      cols: 8,
      rows: 11,
      rowOrigin: 'bottom',
      teams: TEAMS_2.slice(),
      turnOrder: TEAMS_2.slice(),
      levels: ['over'],
      levelNames: { over: '' },
      home: HOME_2,
      jails: [],
      sneakerAreas: [],
      walls: new Set(),
      hopRiver: classicRiver(),
      solidRiver: new Set(),
      centerBlock: new Set(),
      lava: new Set(),
      bridge: new Set(),
      volcano: new Set(),
      combatRow: null,
      flags: null,
      flagBan: null,
      portals: null,
      ladders: null,
      vipAreas: [],
      void: new Set(),
    }, extra);
  }

  // --- Classic (the original board, unchanged) ---
  const classic = base8({
    id: 'classic',
    name: 'Classic',
    blurb: 'The standard river board. Capture the enemy VIP.',
    bullets: [
      'Grey river on row 6 — free to cross, nowhere to stand.',
      'Each side has a 2-cell jail and a 2×2 sneaker area.',
      'Win by capturing the enemy VIP.',
    ],
    jails: [
      { id: 'southJail', owner: 'south', level: 'over', squares: [[7, 1], [8, 1]] },
      { id: 'northJail', owner: 'north', level: 'over', squares: [[1, 11], [2, 11]] },
    ],
    sneakerAreas: [
      { id: 'southArea', owner: 'south', eligible: 'north', public: false, level: 'over', squares: [[1, 3], [1, 4], [2, 3], [2, 4]] },
      { id: 'northArea', owner: 'north', eligible: 'south', public: false, level: 'over', squares: [[7, 8], [7, 9], [8, 8], [8, 9]] },
    ],
  });

  // --- Flag ---
  // User (top-origin): top flag (8,1), bottom flag (1,11).
  const flag = base8({
    id: 'flag',
    name: 'Flag',
    blurb: 'Touch the enemy flag, or capture their VIP.',
    bullets: [
      'Stand next to the enemy flag — diagonals count — or take their VIP.',
      'You can never stand on your own flag.',
      'Your VIP must stay off the three squares touching your flag.',
    ],
    jails: [
      { id: 'northJail', owner: 'north', level: 'over', squares: userRect(7, 8, 2, 2) },
      { id: 'southJail', owner: 'south', level: 'over', squares: userRect(1, 2, 10, 10) },
    ],
    sneakerAreas: [
      { id: 'northArea', owner: 'north', eligible: 'south', public: false, level: 'over', squares: userRect(2, 3, 1, 2) },
      { id: 'southArea', owner: 'south', eligible: 'north', public: false, level: 'over', squares: userRect(6, 7, 10, 11) },
    ],
    flags: { north: U(8, 1), south: U(1, 11) },
    flagBan: {
      north: [U(7, 1), U(7, 2), U(8, 2)],
      south: [U(1, 10), U(2, 10), U(2, 11)],
    },
  });

  // --- Maze ---
  function mazeWalls() {
    const set = new Set();
    const horizontal = [
      [1, [1, 2, 3, 5]],
      [2, [3, 7]],
      [3, [3, 4]],
      [4, [2, 5, 6]],
    ];
    const vertical = [
      [1, [5]],
      [3, [4]],
      [4, [3, 5]],
      [5, [2, 3, 4]],
      [6, [3]],
      [7, [2]],
    ];
    function addEdge(c1, r1, c2, r2) {
      const edges = [
        [c1, r1, c2, r2],
        [9 - c1, 12 - r1, 9 - c2, 12 - r2],
      ];
      edges.forEach(([a, b, c, d]) => {
        const p = U(a, b);
        const q = U(c, d);
        set.add(wk(p[0], p[1], q[0], q[1]));
      });
    }
    horizontal.forEach(([r, cols]) => {
      cols.forEach(c => addEdge(c, r, c, r + 1));
    });
    vertical.forEach(([c, rows]) => {
      rows.forEach(r => addEdge(c, r, c + 1, r));
    });
    return set;
  }

  const maze = base8({
    id: 'maze',
    name: 'Maze',
    blurb: 'Walled corridors. Walls block movement and fights.',
    bullets: [
      'Thick walls seal edges — nobody crosses them, not even on a corner.',
      'Barred jails and sneaker alcoves sit beside the river.',
      'Sneaker-area borders are open, not walls.',
    ],
    jails: [
      { id: 'northJail', owner: 'north', level: 'over', squares: userRect(1, 2, 3, 3) },
      { id: 'southJail', owner: 'south', level: 'over', squares: userRect(7, 8, 9, 9) },
    ],
    sneakerAreas: [
      { id: 'northArea', owner: 'north', eligible: 'south', public: false, level: 'over', squares: userRect(8, 8, 4, 5) },
      { id: 'southArea', owner: 'south', eligible: 'north', public: false, level: 'over', squares: userRect(1, 1, 7, 8) },
    ],
    walls: mazeWalls(),
  });

  // --- Lava Bridge ---
  const lavaPairs = [];
  [1, 2, 3, 6, 7, 8].forEach(c => lavaPairs.push([c, 6]));
  const lava = base8({
    id: 'lava',
    name: 'Lava Bridge',
    blurb: 'The only safe crossing is the two-square bridge.',
    bullets: [
      'Stepping in lava sends that piece straight to the enemy jail.',
      'A VIP who touches lava loses immediately.',
      'Draws on the bridge are re-rolled. A VIP on the bridge gets +1 attack, not +2.',
    ],
    hopRiver: new Set(),
    lava: setOf(lavaPairs),
    bridge: setOf([[4, 6], [5, 6]]),
    combatRow: 6,
    jails: [
      { id: 'northJail', owner: 'north', level: 'over', squares: userRect(1, 1, 3, 4) },
      { id: 'southJail', owner: 'south', level: 'over', squares: userRect(8, 8, 8, 9) },
    ],
    sneakerAreas: [
      { id: 'northArea', owner: 'north', eligible: 'south', public: false, level: 'over', squares: userRect(6, 7, 5, 5) },
      { id: 'southArea', owner: 'south', eligible: 'north', public: false, level: 'over', squares: userRect(2, 3, 7, 7) },
    ],
  });

  // --- Volcano ---
  function volcanoSquares() {
    const pairs = [U(3, 1), U(5, 3), U(4, 9), U(6, 11)];
    [1, 4, 5, 6, 8].forEach(c => pairs.push(U(c, 5)));
    for (let c = 1; c <= 8; c++) pairs.push([c, 6]);
    [1, 2, 3, 5, 6, 7].forEach(c => pairs.push(U(c, 7)));
    return setOf(pairs);
  }

  const volcano = base8({
    id: 'volcano',
    name: 'Volcano',
    blurb: 'Orange ground can erupt under your feet.',
    bullets: [
      'Stepping on orange rolls a die: 5–6 and the piece is destroyed.',
      'A VIP caught in an eruption loses the game.',
      'Fights on the middle line follow the lava-bridge combat rules.',
    ],
    hopRiver: new Set(),
    volcano: volcanoSquares(),
    combatRow: 6,
    jails: [
      { id: 'northJail', owner: 'north', level: 'over', squares: userRect(1, 1, 1, 2) },
      { id: 'southJail', owner: 'south', level: 'over', squares: userRect(8, 8, 10, 11) },
    ],
    sneakerAreas: [
      { id: 'northArea', owner: 'north', eligible: 'south', public: false, level: 'over', squares: userRect(7, 8, 2, 3) },
      { id: 'southArea', owner: 'south', eligible: 'north', public: false, level: 'over', squares: userRect(1, 2, 9, 10) },
    ],
  });

  // --- Portal ---
  const portalSolid = setOf([U(1, 5), U(1, 7), U(8, 5), U(8, 7)]);
  const portal = base8({
    id: 'portal',
    name: 'Portal',
    blurb: 'Only the VIP and the Doctor can cross, by portal.',
    bullets: [
      'Stepping on a portal swaps the VIP or Doctor to the other one.',
      'Each VIP has a private 2×2 sanctuary.',
      'Any sneaker may enter either public sneaker box, and two sneakers can fight inside it.',
    ],
    solidRiver: portalSolid,
    portals: [U(1, 4), U(8, 8)],
    vipAreas: [
      { id: 'northVip', owner: 'north', squares: userRect(4, 5, 3, 4) },
      { id: 'southVip', owner: 'south', squares: userRect(4, 5, 8, 9) },
    ],
    jails: [
      { id: 'northJail', owner: 'north', level: 'over', squares: userRect(8, 8, 1, 2) },
      { id: 'southJail', owner: 'south', level: 'over', squares: userRect(1, 1, 10, 11) },
    ],
    sneakerAreas: [
      { id: 'northPublic', owner: null, eligible: 'any', public: true, level: 'over', squares: userRect(4, 5, 5, 5) },
      { id: 'southPublic', owner: null, eligible: 'any', public: true, level: 'over', squares: userRect(4, 5, 7, 7) },
    ],
  });

  // --- Underground / Overground ---
  const underground = base8({
    id: 'underground',
    name: 'Underground',
    blurb: 'Two boards, linked by ladders on both sides. Jails stay overground.',
    bullets: [
      'Matching ladders sit on the left and the right of both levels.',
      'Climbing a ladder ends the move, even if steps remain.',
      'Underground, the sneaker moves like a normal piece.',
      'A capture underground still goes to the captor’s overground jail.',
    ],
    levels: ['over', 'under'],
    levelNames: { over: 'Overground', under: 'Underground' },
    // User rows 3 and 9, columns 3 and 6. Engine squares: (3,9), (6,9), (3,3), (6,3).
    // The same four squares exist on both levels and connect straight across.
    ladders: [U(3, 3), U(6, 3), U(3, 9), U(6, 9)],
    jails: [
      { id: 'northJail', owner: 'north', level: 'over', squares: userRect(4, 5, 1, 1) },
      { id: 'southJail', owner: 'south', level: 'over', squares: userRect(4, 5, 11, 11) },
    ],
    sneakerAreas: [
      { id: 'northWest', owner: 'north', eligible: 'south', public: false, level: 'over', squares: userRect(1, 1, 4, 5) },
      { id: 'northEast', owner: 'north', eligible: 'south', public: false, level: 'over', squares: userRect(8, 8, 4, 5) },
      { id: 'southWest', owner: 'south', eligible: 'north', public: false, level: 'over', squares: userRect(1, 1, 7, 8) },
      { id: 'southEast', owner: 'south', eligible: 'north', public: false, level: 'over', squares: userRect(8, 8, 7, 8) },
    ],
  });

  // --- Four-player cross. Coordinates are top-origin (row 1 at the top). ---
  function fourVoid() {
    const s = new Set();
    rect(1, 4, 1, 4).forEach(([c, r]) => s.add(k(c, r)));
    rect(13, 16, 1, 4).forEach(([c, r]) => s.add(k(c, r)));
    rect(1, 4, 13, 16).forEach(([c, r]) => s.add(k(c, r)));
    rect(13, 16, 13, 16).forEach(([c, r]) => s.add(k(c, r)));
    return s;
  }

  function fourRivers() {
    const hop = new Set();
    [[5, 5], [6, 6], [7, 7], [12, 5], [11, 6], [10, 7], [5, 12], [6, 11], [7, 10], [12, 12], [11, 11], [10, 10]]
      .forEach(([c, r]) => hop.add(k(c, r)));
    const center = new Set();
    rect(8, 9, 8, 9).forEach(([c, r]) => center.add(k(c, r)));
    return { hop, center };
  }

  const fourR = fourRivers();
  const four = {
    id: 'four',
    name: 'Four-Player',
    blurb: 'A cross-shaped board. Two CPUs join. Last VIP standing wins.',
    bullets: [
      'Four wings around a shared center. Corners are cut away.',
      'Capture a VIP and their surviving army joins you.',
      'Jailing sends the captive to your own jail.',
    ],
    cols: 16,
    rows: 16,
    rowOrigin: 'top',
    teams: ['south', 'north', 'west', 'east'],
    turnOrder: ['south', 'east', 'north', 'west'],
    levels: ['over'],
    levelNames: { over: '' },
    home: {
      south: { row: 16, cols: [5, 12] },
      north: { row: 1, cols: [5, 12] },
      west: { col: 1, rows: [5, 12] },
      east: { col: 16, rows: [5, 12] },
    },
    jails: [
      { id: 'northJail', owner: 'north', level: 'over', squares: rect(5, 6, 1, 1) },
      { id: 'southJail', owner: 'south', level: 'over', squares: rect(11, 12, 16, 16) },
      { id: 'westJail', owner: 'west', level: 'over', squares: rect(1, 1, 11, 12) },
      { id: 'eastJail', owner: 'east', level: 'over', squares: rect(16, 16, 5, 6) },
    ],
    sneakerAreas: [
      { id: 'northArea', owner: 'north', eligible: 'enemies', public: false, level: 'over', squares: rect(11, 12, 3, 4) },
      { id: 'southArea', owner: 'south', eligible: 'enemies', public: false, level: 'over', squares: rect(5, 6, 13, 14) },
      { id: 'westArea', owner: 'west', eligible: 'enemies', public: false, level: 'over', squares: rect(3, 4, 5, 6) },
      { id: 'eastArea', owner: 'east', eligible: 'enemies', public: false, level: 'over', squares: rect(13, 14, 11, 12) },
    ],
    walls: new Set(),
    hopRiver: fourR.hop,
    solidRiver: new Set(),
    centerBlock: fourR.center,
    lava: new Set(),
    bridge: new Set(),
    volcano: new Set(),
    combatRow: null,
    flags: null,
    flagBan: null,
    portals: null,
    ladders: null,
    vipAreas: [],
    void: fourVoid(),
  };

  const ORDER = [classic, flag, maze, lava, volcano, portal, underground, four];
  const BY_ID = {};
  ORDER.forEach(m => { BY_ID[m.id] = m; });

  global.VIPMaps = {
    ORDER, BY_ID,
    k, wk,
  };
})(window);
