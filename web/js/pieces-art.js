// SVG artwork for the 4 character types, team-tinted red/blue.
// Exposed as window.VIPArt.pieceSVG(type, team [, opts]) -> svg markup string.

(function (global) {
  'use strict';

  const TEAM_COLORS = {
    south: { main: '#c0392b', dark: '#7b241c', light: '#e6a29a' },
    north: { main: '#2062c4', dark: '#123a75', light: '#9dbbe8' },
    west: { main: '#1e8a45', dark: '#0f4d26', light: '#9ed4b0' },
    east: { main: '#7a3eae', dark: '#4a2170', light: '#d2b3ea' },
  };

  function base(inner, team) {
    const c = TEAM_COLORS[team];
    return (
      '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="50" cy="50" r="47" fill="' + c.light + '" opacity="0.35"/>' +
      '<circle cx="50" cy="50" r="47" fill="none" stroke="' + c.main + '" stroke-width="4"/>' +
      inner +
      '</svg>'
    );
  }

  function vipSVG(team) {
    const c = TEAM_COLORS[team];
    const inner =
      // legs
      '<rect x="38" y="72" width="9" height="18" rx="2" fill="#111"/>' +
      '<rect x="53" y="72" width="9" height="18" rx="2" fill="#111"/>' +
      // suit body
      '<path d="M32 48 Q50 38 68 48 L72 82 Q50 90 28 82 Z" fill="#161616"/>' +
      // lapels
      '<path d="M43 50 L50 62 L46 50 Z" fill="#2b2b2b"/>' +
      '<path d="M57 50 L50 62 L54 50 Z" fill="#2b2b2b"/>' +
      // tie (team colored)
      '<rect x="47" y="52" width="6" height="20" fill="' + c.main + '"/>' +
      // gun bulge in pocket (sus)
      '<rect x="60" y="64" width="10" height="8" rx="2" fill="#333" stroke="#000" stroke-width="0.6"/>' +
      // arms
      '<rect x="24" y="52" width="10" height="28" rx="4" fill="#161616"/>' +
      '<rect x="66" y="52" width="10" height="28" rx="4" fill="#161616"/>' +
      // head
      '<circle cx="50" cy="34" r="15" fill="#e8b98a"/>' +
      // sunglasses
      '<rect x="36" y="31" width="28" height="7" rx="3" fill="#000"/>' +
      // fedora
      '<path d="M32 26 Q50 12 68 26 L66 22 Q50 16 34 22 Z" fill="#0d0d0d"/>' +
      '<ellipse cx="50" cy="26" rx="20" ry="5" fill="#0d0d0d"/>' +
      '<rect x="33" y="22" width="34" height="4" fill="' + c.main + '"/>';
    return base(inner, team);
  }

  function doctorSVG(team) {
    const c = TEAM_COLORS[team];
    const inner =
      '<rect x="38" y="74" width="9" height="16" rx="2" fill="#3b4b5c"/>' +
      '<rect x="53" y="74" width="9" height="16" rx="2" fill="#3b4b5c"/>' +
      // white coat
      '<path d="M32 50 Q50 40 68 50 L71 84 Q50 92 29 84 Z" fill="#f2f5f7" stroke="#c7ced3" stroke-width="1.5"/>' +
      // team-colored collar trim
      '<path d="M40 51 L50 63 L45 51 Z" fill="' + c.main + '" opacity="0.85"/>' +
      '<path d="M60 51 L50 63 L55 51 Z" fill="' + c.main + '" opacity="0.85"/>' +
      // cross on chest
      '<rect x="46" y="60" width="8" height="20" fill="' + c.main + '"/>' +
      '<rect x="38" y="68" width="24" height="8" fill="' + c.main + '"/>' +
      // arms
      '<rect x="23" y="53" width="10" height="26" rx="4" fill="#f2f5f7" stroke="#c7ced3" stroke-width="1"/>' +
      // medkit held in hand
      '<rect x="10" y="66" width="20" height="16" rx="2" fill="#e8e3d8" stroke="#8a8375" stroke-width="1.5"/>' +
      '<rect x="17" y="70" width="6" height="8" fill="' + c.main + '"/>' +
      '<rect x="14" y="73" width="12" height="2.5" fill="' + c.main + '"/>' +
      '<rect x="67" y="53" width="10" height="26" rx="4" fill="#f2f5f7" stroke="#c7ced3" stroke-width="1"/>' +
      // head
      '<circle cx="50" cy="34" r="15" fill="#e8b98a"/>' +
      // doctor cap w/ cross
      '<path d="M34 27 Q50 15 66 27 Q50 22 34 27" fill="#fff" stroke="#c7ced3" stroke-width="1"/>' +
      '<rect x="47" y="16" width="6" height="12" fill="' + c.main + '"/>' +
      '<rect x="42" y="19" width="16" height="5" fill="' + c.main + '"/>';
    return base(inner, team);
  }

  let sneakerClipCounter = 0;

  function sneakerSVG(team) {
    const c = TEAM_COLORS[team];
    const uid = 'sneakerClip' + (sneakerClipCounter++);
    const bodyPath = 'M31 50 Q50 40 69 50 L72 84 Q50 92 28 84 Z';
    // classic cat-burglar shirt: horizontal black/white stripes, clipped to the body silhouette
    const stripes = [];
    const stripeH = 6;
    for (let i = 0, y = 46; y < 90; i++, y += stripeH) {
      stripes.push('<rect x="20" y="' + y + '" width="60" height="' + stripeH + '" fill="' + (i % 2 === 0 ? '#111111' : '#f7f7f2') + '"/>');
    }
    const inner =
      '<defs><clipPath id="' + uid + '"><path d="' + bodyPath + '"/></clipPath></defs>' +
      // dark trousers
      '<rect x="38" y="76" width="9" height="14" rx="2" fill="#1a1a1a"/>' +
      '<rect x="53" y="76" width="9" height="14" rx="2" fill="#1a1a1a"/>' +
      // striped shirt, clipped to the torso silhouette
      '<path d="' + bodyPath + '" fill="#f7f7f2"/>' +
      '<g clip-path="url(#' + uid + ')">' + stripes.join('') + '</g>' +
      '<path d="' + bodyPath + '" fill="none" stroke="#111" stroke-width="1.5"/>' +
      // team-colored sash so the two sides stay distinguishable
      '<rect x="30" y="66" width="40" height="6" fill="' + c.main + '"/>' +
      // black sleeves + gloved hands (modern-thief look)
      '<rect x="22" y="52" width="10" height="26" rx="4" fill="#161616"/>' +
      '<rect x="68" y="52" width="10" height="26" rx="4" fill="#161616"/>' +
      '<circle cx="27" cy="79" r="6" fill="#0a0a0a"/>' +
      '<circle cx="73" cy="79" r="6" fill="#0a0a0a"/>' +
      // swag sack slung at the hip
      '<circle cx="21" cy="62" r="8" fill="#3a2a1a" stroke="#1e140c" stroke-width="1.5"/>' +
      '<rect x="17" y="52" width="4" height="12" fill="#3a2a1a"/>' +
      // balaclava head with eye slit — no visible face, modern thief silhouette
      '<circle cx="50" cy="33" r="16" fill="#101010"/>' +
      '<path d="M34 25 Q50 13 66 25 Q50 19 34 25" fill="#0a0a0a"/>' +
      '<rect x="35" y="30" width="30" height="7" rx="3" fill="#161616"/>' +
      '<rect x="38" y="31" width="9" height="5" rx="1.5" fill="#f7f7f2"/>' +
      '<rect x="53" y="31" width="9" height="5" rx="1.5" fill="#f7f7f2"/>';
    return base(inner, team);
  }

  function normalSVG(team) {
    const c = TEAM_COLORS[team];
    const inner =
      '<rect x="38" y="74" width="9" height="16" rx="2" fill="#4a5a34"/>' +
      '<rect x="53" y="74" width="9" height="16" rx="2" fill="#4a5a34"/>' +
      // fatigues
      '<path d="M31 50 Q50 40 69 50 L72 84 Q50 92 28 84 Z" fill="#5c6b3f" stroke="#39441f" stroke-width="1.5"/>' +
      // team-colored armband
      '<rect x="66" y="56" width="12" height="8" fill="' + c.main + '"/>' +
      // torso strap
      '<path d="M38 50 L60 82" stroke="#2f3a1a" stroke-width="4"/>' +
      // arm holding rifle diagonally
      '<rect x="60" y="30" width="9" height="55" rx="3" fill="#2b2b2b" transform="rotate(28 64 57)"/>' +
      '<rect x="20" y="52" width="10" height="27" rx="4" fill="#5c6b3f" stroke="#39441f" stroke-width="1"/>' +
      '<rect x="66" y="52" width="10" height="27" rx="4" fill="#5c6b3f" stroke="#39441f" stroke-width="1"/>' +
      // head + helmet
      '<circle cx="50" cy="34" r="15" fill="#c99a70"/>' +
      '<path d="M32 30 Q50 14 68 30 Q50 24 32 30" fill="#4a5a34" stroke="#2f3a1a" stroke-width="1"/>' +
      '<rect x="33" y="27" width="34" height="4" fill="' + c.main + '" opacity="0.85"/>';
    return base(inner, team);
  }

  function archerSVG(team) {
    const c = TEAM_COLORS[team];
    const inner =
      '<rect x="40" y="76" width="8" height="14" rx="2" fill="#3a2a1c"/>' +
      '<rect x="54" y="76" width="8" height="14" rx="2" fill="#3a2a1c"/>' +
      '<path d="M34 50 Q50 40 66 50 L68 84 Q50 92 32 84 Z" fill="' + c.main + '" stroke="#2a160c" stroke-width="1.2"/>' +
      '<path d="M36 48 Q50 58 64 48" fill="none" stroke="#6b3a22" stroke-width="3"/>' +
      '<path d="M30 34 Q18 52 30 74" fill="none" stroke="#c4a36a" stroke-width="3.2"/>' +
      '<path d="M30 34 L30 74" stroke="#5c4630" stroke-width="1"/>' +
      '<line x1="46" y1="36" x2="78" y2="28" stroke="#8d6a3a" stroke-width="2"/>' +
      '<polygon points="78,28 72,26 73,32" fill="#d9d3c5"/>' +
      '<rect x="62" y="46" width="8" height="16" rx="1" fill="#6b3a22" stroke="#2a160c" stroke-width="0.8"/>' +
      '<line x1="64" y1="48" x2="68" y2="48" stroke="#e6d7b0" stroke-width="1"/>' +
      '<line x1="64" y1="52" x2="68" y2="52" stroke="#e6d7b0" stroke-width="1"/>' +
      '<line x1="64" y1="56" x2="68" y2="56" stroke="#e6d7b0" stroke-width="1"/>' +
      '<circle cx="50" cy="32" r="12" fill="#e0b088"/>' +
      '<path d="M34 30 Q50 14 66 28 Q50 22 34 30" fill="#4a3424"/>' +
      '<path d="M36 28 Q32 40 40 46" fill="#4a3424"/>' +
      '<path d="M64 26 Q70 38 60 44" fill="#4a3424"/>' +
      '<rect x="40" y="30" width="20" height="3" fill="' + c.dark + '"/>';
    return base(inner, team);
  }

  function warriorSVG(team) {
    const c = TEAM_COLORS[team];
    const inner =
      '<rect x="36" y="78" width="12" height="14" rx="2" fill="#4a4e55"/>' +
      '<rect x="54" y="78" width="12" height="14" rx="2" fill="#4a4e55"/>' +
      '<path d="M28 52 Q50 40 72 52 L76 86 Q50 96 24 86 Z" fill="#8d939c" stroke="#2c3138" stroke-width="2"/>' +
      '<path d="M40 54 L50 78 L60 54" fill="none" stroke="#2c3138" stroke-width="2"/>' +
      '<circle cx="22" cy="58" r="11" fill="#b7bdc6" stroke="#2c3138" stroke-width="2"/>' +
      '<circle cx="78" cy="58" r="11" fill="#b7bdc6" stroke="#2c3138" stroke-width="2"/>' +
      '<rect x="46" y="62" width="8" height="14" fill="' + c.main + '"/>' +
      '<circle cx="50" cy="30" r="14" fill="#9aa1ab" stroke="#2c3138" stroke-width="2"/>' +
      '<rect x="38" y="28" width="24" height="7" rx="2" fill="#1a1c20"/>' +
      '<path d="M36 20 Q50 6 64 20 Q50 14 36 20" fill="' + c.main + '" stroke="#2c3138" stroke-width="1"/>' +
      '<rect x="47" y="8" width="6" height="12" fill="' + c.dark + '"/>';
    return base(inner, team);
  }

  function itemFinderSVG(team) {
    const c = TEAM_COLORS[team];
    const inner =
      '<ellipse cx="50" cy="70" rx="22" ry="18" fill="#6f8f45" stroke="#2d4018" stroke-width="1.5"/>' +
      '<path d="M32 66 Q50 52 68 66 L70 82 Q50 92 30 82 Z" fill="' + c.main + '"/>' +
      '<circle cx="50" cy="40" r="14" fill="#8fb356"/>' +
      '<path d="M30 38 L18 22 L34 32 Z" fill="#7aa348" stroke="#2d4018" stroke-width="1"/>' +
      '<path d="M70 38 L82 22 L66 32 Z" fill="#7aa348" stroke="#2d4018" stroke-width="1"/>' +
      '<ellipse cx="44" cy="40" rx="4" ry="5" fill="#f4f1c8"/>' +
      '<ellipse cx="56" cy="40" rx="4" ry="5" fill="#f4f1c8"/>' +
      '<circle cx="44" cy="41" r="2" fill="#1b140c"/>' +
      '<circle cx="56" cy="41" r="2" fill="#1b140c"/>' +
      '<path d="M44 48 Q50 54 56 48" fill="none" stroke="#2d4018" stroke-width="1.4"/>' +
      '<path d="M46 50 L44 54 M54 50 L56 54" stroke="#f4f1c8" stroke-width="1.2"/>' +
      '<rect x="64" y="58" width="14" height="16" rx="2" fill="#6b4a2a" stroke="#2a1a0c" stroke-width="1"/>' +
      '<path d="M66 58 Q71 50 78 58" fill="none" stroke="#2a1a0c" stroke-width="1.5"/>';
    return base(inner, team);
  }

  function magicWomanSVG(team) {
    const c = TEAM_COLORS[team];
    const inner =
      '<path d="M30 58 Q50 44 70 58 L74 90 Q50 98 26 90 Z" fill="' + c.main + '" stroke="#241428" stroke-width="1.2"/>' +
      '<path d="M38 56 Q50 70 62 56" fill="#1a1020" opacity="0.35"/>' +
      '<circle cx="46" cy="40" r="11" fill="#e6c2a0"/>' +
      '<path d="M32 40 Q40 22 52 28 Q58 18 64 36 Q52 32 34 48 Z" fill="#2a1a14"/>' +
      '<rect x="70" y="18" width="3" height="58" rx="1" fill="#6b5130"/>' +
      '<ellipse cx="78" cy="16" rx="8" ry="5" fill="#2f6a32" stroke="#163318" stroke-width="0.8"/>' +
      '<path d="M84 16 L92 14 L86 18 Z" fill="#1d4a22"/>' +
      '<path d="M72 10 L74 4 L78 12" fill="#8d2a2a"/>' +
      '<path d="M80 8 L86 2 L82 12" fill="#8d2a2a"/>' +
      '<circle cx="76" cy="15" r="1.3" fill="#f2e27a"/>' +
      '<circle cx="34" cy="72" r="4" fill="#e6c2a0"/>';
    return base(inner, team);
  }

  const BUILDERS = {
    vip: vipSVG, doctor: doctorSVG, sneaker: sneakerSVG, normal: normalSVG,
    archer: archerSVG, warrior: warriorSVG, 'item-finder': itemFinderSVG, 'magic-woman': magicWomanSVG,
  };

  function pieceSVG(type, team) {
    return (BUILDERS[type] || normalSVG)(team);
  }

  global.VIPArt = { pieceSVG };
})(window);
