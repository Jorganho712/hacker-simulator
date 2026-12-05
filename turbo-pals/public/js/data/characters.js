// 12 original TURBO PALS characters.
// Stats use a 1..5 scale; kart body and wheels add modifiers on top.
// `model` drives the procedural 3D character builder (js/models/characterModel.js).
export const CHARACTERS = [
  {
    id: 'blaze', name: 'Blaze', title: 'The Spark Fox', weightClass: 'Medium',
    personality: 'Hot-headed mechanic who tunes engines by ear and never brakes for corners.',
    colors: { body: '#ff6b2b', belly: '#fff1d6', accent: '#2b2d42', extra: '#ffd23f' },
    stats: { speed: 3, accel: 3, handling: 3, weight: 3 },
    model: { head: 'round', ears: 'fox', snout: 'fox', hat: 'goggles', eyes: 'big', tail: 'fox' },
    voice: 1.0,
  },
  {
    id: 'pipsqueak', name: 'Pipsqueak', title: 'Pocket Inventor', weightClass: 'Light',
    personality: 'Tiny genius mouse with a big brain and an even bigger toolbox.',
    colors: { body: '#b9c3d1', belly: '#ffd6e8', accent: '#ffd23f', extra: '#3a86ff' },
    stats: { speed: 2, accel: 5, handling: 4, weight: 1 },
    model: { head: 'round', ears: 'mouse', snout: 'small', hat: 'cap', eyes: 'big', tail: 'thin' },
    voice: 1.6,
  },
  {
    id: 'rumbo', name: 'Rumbo', title: 'Gentle Bulldozer', weightClass: 'Heavy',
    personality: 'A soft-spoken rhino who says sorry every time he bumps you off the road.',
    colors: { body: '#7d8ca3', belly: '#c9d3e0', accent: '#2ec4b6', extra: '#ffffff' },
    stats: { speed: 5, accel: 1, handling: 2, weight: 5 },
    model: { head: 'box', ears: 'small', snout: 'rhino', hat: 'helmet', eyes: 'small' },
    voice: 0.6,
  },
  {
    id: 'nova', name: 'Nova', title: 'Cosmic Hopper', weightClass: 'Medium',
    personality: 'An astronaut frog who believes every race track leads to the stars.',
    colors: { body: '#5cf08a', belly: '#e9ffd9', accent: '#9b5de5', extra: '#ffffff' },
    stats: { speed: 3, accel: 4, handling: 3, weight: 2 },
    model: { head: 'wide', ears: 'none', snout: 'none', hat: 'astro', eyes: 'top' },
    voice: 1.2,
  },
  {
    id: 'gumdrop', name: 'Gumdrop', title: 'Sugar Rush Slime', weightClass: 'Light',
    personality: 'A bouncy candy slime who leaves a sweet sticky trail wherever it goes.',
    colors: { body: '#ff7eb6', belly: '#ffc2dc', accent: '#ffe066', extra: '#ffffff' },
    stats: { speed: 2, accel: 4, handling: 5, weight: 1 },
    model: { head: 'blob', ears: 'none', snout: 'none', hat: 'bow', eyes: 'big' },
    voice: 1.45,
  },
  {
    id: 'yuki', name: 'Yuki', title: 'Avalanche Kid', weightClass: 'Heavy',
    personality: 'A fluffy young yeti who drifts on ice like it is a warm sidewalk.',
    colors: { body: '#eef7ff', belly: '#bfe3ff', accent: '#3a86ff', extra: '#ff5d8f' },
    stats: { speed: 4, accel: 2, handling: 3, weight: 4 },
    model: { head: 'fluffy', ears: 'small', snout: 'small', hat: 'beanie', eyes: 'big', horns: true },
    voice: 0.8,
  },
  {
    id: 'volta', name: 'Volta', title: 'Overclocked Bot', weightClass: 'Medium',
    personality: 'A racing robot running on 100% caffeinated electricity. Beep-boop, out of my way!',
    colors: { body: '#ffd23f', belly: '#30343f', accent: '#00f5d4', extra: '#ff006e' },
    stats: { speed: 4, accel: 3, handling: 2, weight: 3 },
    model: { head: 'box', ears: 'bolts', snout: 'none', hat: 'antenna', eyes: 'visor' },
    voice: 1.1,
  },
  {
    id: 'kelp', name: 'Captain Kelp', title: 'Octo-Pirate', weightClass: 'Medium',
    personality: 'Swashbuckling octopus who steers with three arms and waves with the other five.',
    colors: { body: '#2ec4b6', belly: '#b8f2e6', accent: '#e63946', extra: '#1d1d1d' },
    stats: { speed: 3, accel: 3, handling: 4, weight: 2 },
    model: { head: 'dome', ears: 'none', snout: 'none', hat: 'pirate', eyes: 'big', tentacles: true },
    voice: 0.9,
  },
  {
    id: 'zuzu', name: 'Zuzu', title: 'Hyper Hare', weightClass: 'Light',
    personality: 'A hyperactive bunny who talks as fast as she drives. Which is VERY fast.',
    colors: { body: '#c6f7e2', belly: '#ffffff', accent: '#ff5d8f', extra: '#ffd23f' },
    stats: { speed: 3, accel: 5, handling: 3, weight: 1 },
    model: { head: 'round', ears: 'bunny', snout: 'small', hat: 'headband', eyes: 'big', tail: 'puff' },
    voice: 1.5,
  },
  {
    id: 'bramble', name: 'Bramble', title: 'Forest Sprout', weightClass: 'Light',
    personality: 'A shy mushroom sprite who only feels brave behind the wheel.',
    colors: { body: '#fff3e0', belly: '#ffe0b2', accent: '#e63946', extra: '#ffffff' },
    stats: { speed: 2, accel: 4, handling: 5, weight: 2 },
    model: { head: 'round', ears: 'none', snout: 'none', hat: 'mushroom', eyes: 'sleepy' },
    voice: 1.3,
  },
  {
    id: 'torque', name: 'Torque', title: 'Grizzly Gearhead', weightClass: 'Heavy',
    personality: 'A retired wrestling bear who now pins rivals against the guard rail.',
    colors: { body: '#8d5a3b', belly: '#d9a066', accent: '#ffb703', extra: '#1d3557' },
    stats: { speed: 5, accel: 2, handling: 1, weight: 5 },
    model: { head: 'round', ears: 'bear', snout: 'bear', hat: 'helmet', eyes: 'small' },
    voice: 0.55,
  },
  {
    id: 'duchess', name: 'Duchess', title: 'Velvet Royalty', weightClass: 'Medium',
    personality: 'A royal cat who considers first place her birthright and everyone else her audience.',
    colors: { body: '#9b5de5', belly: '#e9d7ff', accent: '#ffd700', extra: '#ffffff' },
    stats: { speed: 4, accel: 3, handling: 3, weight: 3 },
    model: { head: 'round', ears: 'cat', snout: 'small', hat: 'crown', eyes: 'lash', tail: 'cat' },
    voice: 1.15,
  },
];

export const CHARACTER_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
export const getCharacter = (id) => CHARACTER_BY_ID[id] || CHARACTERS[0];
