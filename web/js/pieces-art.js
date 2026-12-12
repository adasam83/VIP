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

  const BUILDERS = { vip: vipSVG, doctor: doctorSVG, sneaker: sneakerSVG, normal: normalSVG };

  function pieceSVG(type, team) {
    return (BUILDERS[type] || normalSVG)(team);
  }

  global.VIPArt = { pieceSVG };
})(window);
