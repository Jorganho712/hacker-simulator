// Kart bodies, wheels, paint, trails and accessories.
// Stat modifiers are added to the character's base stats (1..5 scale).
export const KARTS = [
  { id: 'comet', name: 'Comet GT', style: 'wedge', desc: 'Low, sleek and built for straights.', mods: { speed: 1, accel: 0, handling: 0, weight: 0 } },
  { id: 'zipper', name: 'Zip Scooter', style: 'scooter', desc: 'Tiny frame, instant pick-up.', mods: { speed: -1, accel: 1, handling: 1, weight: -1 } },
  { id: 'brickboss', name: 'Brick Boss', style: 'block', desc: 'A rolling wall. Nobody pushes it around.', mods: { speed: 1, accel: -1, handling: -1, weight: 2 } },
  { id: 'hoverblade', name: 'Hover Blade', style: 'blade', desc: 'Futuristic fins that slice through corners.', mods: { speed: 1, accel: 0, handling: 1, weight: -1 } },
  { id: 'bubblepod', name: 'Bubble Pod', style: 'pod', desc: 'Round, cute and surprisingly nimble.', mods: { speed: -1, accel: 1, handling: 1, weight: 0 } },
  { id: 'dune', name: 'Dune Buggy', style: 'buggy', desc: 'Roll cage and big shocks for rough roads.', mods: { speed: 0, accel: 1, handling: 0, weight: 0 } },
  { id: 'formula', name: 'Formula Flash', style: 'formula', desc: 'Open wheels, sharp nose, pure grip.', mods: { speed: 1, accel: -1, handling: 1, weight: -1 } },
  { id: 'hotrod', name: 'Hot Rod', style: 'hotrod', desc: 'Chrome pipes and a roaring engine block.', mods: { speed: 1, accel: 1, handling: -1, weight: 0 } },
  { id: 'tub', name: 'Bath Tub', style: 'tub', desc: 'Yes, it is a bathtub. Yes, it drifts great.', mods: { speed: -1, accel: 0, handling: 1, weight: 1 } },
  { id: 'rocket', name: 'Rally Rocket', style: 'rocket', desc: 'A giant thruster with a seat bolted on.', mods: { speed: 2, accel: -1, handling: -1, weight: 0 } },
  { id: 'monster', name: 'Monster Mash', style: 'monster', desc: 'Raised chassis, heavy hitter.', mods: { speed: 0, accel: -1, handling: -1, weight: 2 } },
  { id: 'retro', name: 'Retro Roadster', style: 'retro', desc: 'Classic curves, balanced in every way.', mods: { speed: 0, accel: 0, handling: 0, weight: 0 } },
];

export const WHEELS = [
  { id: 'standard', name: 'Standard', desc: 'Reliable all-rounders.', mods: { speed: 0, accel: 0, handling: 0, weight: 0 }, radius: 0.45, width: 0.34 },
  { id: 'slick', name: 'Slicks', desc: 'Fast on tarmac, slippery in turns.', mods: { speed: 1, accel: 0, handling: -1, weight: 0 }, radius: 0.42, width: 0.4 },
  { id: 'monster', name: 'Monster', desc: 'Huge tyres that shrug off rough ground.', mods: { speed: 0, accel: -1, handling: 0, weight: 1 }, radius: 0.62, width: 0.46, offroad: 0.12 },
  { id: 'roller', name: 'Rollers', desc: 'Small and snappy.', mods: { speed: -1, accel: 1, handling: 0, weight: 0 }, radius: 0.32, width: 0.3 },
  { id: 'neon', name: 'Neon Rims', desc: 'Glowing rims with extra bite.', mods: { speed: 0, accel: 0, handling: 1, weight: 0 }, radius: 0.45, width: 0.32, glow: true },
  { id: 'whitewall', name: 'Whitewalls', desc: 'Classy and light.', mods: { speed: 0, accel: 1, handling: 0, weight: -1 }, radius: 0.47, width: 0.3 },
];

export const PAINTS = [
  { name: 'Lava Red', hex: '#ff3b3b' },
  { name: 'Tangerine', hex: '#ff8a1f' },
  { name: 'Sunshine', hex: '#ffd23f' },
  { name: 'Lime Pop', hex: '#7ae836' },
  { name: 'Mint', hex: '#2fe0b0' },
  { name: 'Sky', hex: '#3ec1ff' },
  { name: 'Royal Blue', hex: '#3a5bff' },
  { name: 'Grape', hex: '#9b5de5' },
  { name: 'Bubblegum', hex: '#ff5db1' },
  { name: 'Snow', hex: '#f4f6fb' },
  { name: 'Graphite', hex: '#3a3f4b' },
  { name: 'Gold', hex: '#e8b83a' },
];

export const TRAILS = [
  { id: 'flame', name: 'Flame', colors: ['#ffd23f', '#ff7b00', '#ff2d2d'] },
  { id: 'rainbow', name: 'Rainbow', colors: ['#ff3b3b', '#ffd23f', '#5cf08a', '#3ec1ff', '#9b5de5'] },
  { id: 'stars', name: 'Stardust', colors: ['#ffffff', '#fff3a6', '#ffd23f'] },
  { id: 'bubbles', name: 'Bubbles', colors: ['#bde9ff', '#7fd3ff', '#ffffff'] },
  { id: 'electric', name: 'Electric', colors: ['#00f5d4', '#7df9ff', '#ffffff'] },
  { id: 'smoke', name: 'Smoke', colors: ['#d6d6d6', '#9aa0a6', '#ffffff'] },
  { id: 'hearts', name: 'Hearts', colors: ['#ff5db1', '#ff8fc8', '#ffffff'] },
];

export const ACCESSORIES = [
  { id: 'none', name: 'None' },
  { id: 'spoiler', name: 'Spoiler' },
  { id: 'flag', name: 'Flag' },
  { id: 'antenna', name: 'Antenna Ball' },
  { id: 'horns', name: 'Bull Horns' },
  { id: 'duck', name: 'Rubber Duck' },
  { id: 'jets', name: 'Twin Jets' },
];

const byId = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
export const KART_BY_ID = byId(KARTS);
export const WHEEL_BY_ID = byId(WHEELS);
export const TRAIL_BY_ID = byId(TRAILS);
export const ACCESSORY_BY_ID = byId(ACCESSORIES);
export const getKart = (id) => KART_BY_ID[id] || KARTS[0];
export const getWheels = (id) => WHEEL_BY_ID[id] || WHEELS[0];
export const getTrail = (id) => TRAIL_BY_ID[id] || TRAILS[0];
export const getPaint = (i) => PAINTS[((i | 0) % PAINTS.length + PAINTS.length) % PAINTS.length];

/** Combined 1..6 stats for a character + kart + wheels loadout. */
export function computeStats(character, profile) {
  const k = getKart(profile.kart).mods;
  const w = getWheels(profile.wheels).mods;
  const out = {};
  for (const s of ['speed', 'accel', 'handling', 'weight']) {
    out[s] = Math.max(0.5, Math.min(6, character.stats[s] + k[s] + w[s]));
  }
  return out;
}
