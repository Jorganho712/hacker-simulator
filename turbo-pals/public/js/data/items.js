// Special abilities / items. Icons are inline SVG so they render identically
// on the big screen HUD and on the phone controllers.
export const ITEMS = {
  turbo: {
    id: 'turbo', name: 'Turbo Cell', color: '#ff7b00',
    desc: 'A burst of raw speed.',
    svg: `<svg viewBox="0 0 64 64"><defs><linearGradient id="gT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff36b"/><stop offset="1" stop-color="#ff5a00"/></linearGradient></defs><path d="M36 4 12 36h16l-4 24 26-34H33z" fill="url(#gT)" stroke="#5a1a00" stroke-width="3" stroke-linejoin="round"/></svg>`,
  },
  shield: {
    id: 'shield', name: 'Bubble Shield', color: '#3ec1ff',
    desc: 'Blocks the next hit.',
    svg: `<svg viewBox="0 0 64 64"><defs><radialGradient id="gS" cx=".35" cy=".3"><stop offset="0" stop-color="#ffffff"/><stop offset=".4" stop-color="#9be7ff"/><stop offset="1" stop-color="#1f7aff"/></radialGradient></defs><circle cx="32" cy="32" r="26" fill="url(#gS)" stroke="#0b3a8c" stroke-width="3"/><path d="M32 16l12 5v10c0 8-6 13-12 16-6-3-12-8-12-16V21z" fill="#fff" opacity=".85"/></svg>`,
  },
  goo: {
    id: 'goo', name: 'Goo Trap', color: '#7ae836',
    desc: 'Drop a sticky puddle behind you.',
    svg: `<svg viewBox="0 0 64 64"><path d="M10 40c0-10 8-12 12-20 4-8 16-8 20 0 4 8 12 10 12 20 0 10-10 16-22 16S10 50 10 40z" fill="#7ae836" stroke="#235c0c" stroke-width="3"/><circle cx="25" cy="34" r="4" fill="#fff"/><circle cx="39" cy="34" r="4" fill="#fff"/><circle cx="26" cy="35" r="2" fill="#123"/><circle cx="40" cy="35" r="2" fill="#123"/><circle cx="46" cy="22" r="3" fill="#c8ff9e"/></svg>`,
  },
  wave: {
    id: 'wave', name: 'Shock Wave', color: '#ffd23f',
    desc: 'Short boost and a pulse that rattles nearby rivals.',
    svg: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="none" stroke="#ffd23f" stroke-width="4"/><circle cx="32" cy="32" r="18" fill="none" stroke="#ffb000" stroke-width="4"/><circle cx="32" cy="32" r="9" fill="#fff3a6" stroke="#b36b00" stroke-width="3"/></svg>`,
  },
  magnet: {
    id: 'magnet', name: 'Mega Magnet', color: '#ff3b6b',
    desc: 'Pulls in bolts and tows you toward rivals ahead.',
    svg: `<svg viewBox="0 0 64 64"><path d="M14 10h12v22a6 6 0 0 0 12 0V10h12v22a18 18 0 0 1-36 0z" fill="#ff3b6b" stroke="#5c0018" stroke-width="3" stroke-linejoin="round"/><rect x="14" y="10" width="12" height="9" fill="#e8ecf5"/><rect x="38" y="10" width="12" height="9" fill="#e8ecf5"/></svg>`,
  },
  ghost: {
    id: 'ghost', name: 'Ghost Mode', color: '#b8a6ff',
    desc: 'Phase through rivals, traps and attacks.',
    svg: `<svg viewBox="0 0 64 64"><path d="M14 56V28a18 18 0 0 1 36 0v28l-6-5-6 5-6-5-6 5-6-5z" fill="#efeaff" stroke="#5a3fd1" stroke-width="3" stroke-linejoin="round"/><ellipse cx="25" cy="28" rx="4" ry="6" fill="#2b1a6b"/><ellipse cx="39" cy="28" rx="4" ry="6" fill="#2b1a6b"/></svg>`,
  },
  orb: {
    id: 'orb', name: 'Zap Orb', color: '#00f5d4',
    desc: 'A homing orb that zaps the racer ahead.',
    svg: `<svg viewBox="0 0 64 64"><defs><radialGradient id="gO" cx=".4" cy=".35"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#7df9ff"/><stop offset="1" stop-color="#0077b6"/></radialGradient></defs><circle cx="32" cy="32" r="24" fill="url(#gO)" stroke="#023e8a" stroke-width="3"/><path d="M34 14 22 34h9l-3 16 14-22h-9z" fill="#fff" stroke="#023e8a" stroke-width="2" stroke-linejoin="round"/></svg>`,
  },
};

export const ITEM_IDS = Object.keys(ITEMS);

export const BOLT_SVG = `<svg viewBox="0 0 64 64"><path d="M36 4 14 36h14l-4 24 24-34H34z" fill="#ffe14d" stroke="#a36a00" stroke-width="4" stroke-linejoin="round"/></svg>`;

// Item odds by race position: [front, middle, back]. Battle mode uses its own table.
const ODDS = {
  turbo: [4, 20, 34],
  shield: [24, 10, 4],
  goo: [32, 16, 6],
  wave: [10, 16, 14],
  magnet: [10, 10, 12],
  ghost: [0, 6, 16],
  orb: [20, 22, 14],
};
const BATTLE_ODDS = { turbo: 14, shield: 14, goo: 18, wave: 16, ghost: 10, orb: 28 };

/** Pick an item. f = 0 for the leader, 1 for last place. */
export function rollItem(f, battle = false, rand = Math.random) {
  const weights = {};
  for (const id of ITEM_IDS) {
    if (battle) weights[id] = BATTLE_ODDS[id] || 0;
    else {
      const [a, b, c] = ODDS[id];
      weights[id] = f < 0.5 ? a + (b - a) * (f / 0.5) : b + (c - b) * ((f - 0.5) / 0.5);
    }
  }
  let total = 0;
  for (const w of Object.values(weights)) total += w;
  let r = rand() * total;
  for (const [id, w] of Object.entries(weights)) {
    r -= w;
    if (r <= 0) return id;
  }
  return 'turbo';
}
