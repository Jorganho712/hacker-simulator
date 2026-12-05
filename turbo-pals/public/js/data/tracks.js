// Track definitions. Pure data (no three.js) so tools can validate it in Node.
//
// points:    closed centre-line, authored top-down as [x, z, height].
// t values:  fraction (0..1) of the lap measured along the centre-line from the start line.
// lat:       lateral offset from the centre-line in metres (+ = right of driving direction).
// ramps:     { t, gap? } a launch ramp; `gap` adds a hazard strip (lava/water/goo) right after it.
// hazards:   { t0, t1, lat0, lat1, type } areas on the road (ice, mud, chocolate, lava...).
// shortcuts: alternative paths. `via` are the control points (first/last should sit on the main road).
// obstacles: { t, lat, type, r, move? } solid things to steer around. move = { amp, speed } slides sideways.

export const TRACKS = [
  {
    id: 'city',
    name: 'Sunset City',
    subtitle: 'Neon boulevards and a skyway at golden hour',
    laps: 3,
    width: 9,
    shoulder: 6,
    points: [
      [0, 0, 0], [80, 0, 0], [130, -20, 0], [165, -70, 0], [125, -125, 2], [60, -135, 6],
      [20, -90, 10], [40, 50, 12], [20, 110, 8], [-50, 120, 3], [-110, 80, 0], [-120, 20, 0], [-70, 0, 0],
    ],
    theme: {
      sky: ['#2a1b5c', '#ff7a59', '#ffd29a'],
      fog: ['#ff9a76', 120, 520],
      sun: { color: '#ffb36b', intensity: 2.4, dir: [-0.6, 0.35, -0.7] },
      hemi: ['#ffd1b0', '#4a2f6e', 0.9],
      ground: '#3b2f5c',
      road: { base: '#3a3550', line: '#ffe08a', edge: ['#ff3d7f', '#ffffff'] },
      shoulder: '#5d4b85',
      wall: { style: 'neon', colors: ['#ff3d7f', '#33e1ff'] },
      scenery: 'city',
      music: { bpm: 108, root: 45, scale: 'minor', lead: 'sawtooth', bass: 'sawtooth', prog: [0, 5, 3, 4], seed: 11, drums: 'four', vibe: 'synth' },
    },
    ramps: [{ t: 0.49 }, { t: 0.94 }],
    boosts: [{ t: 0.045, lat: -4 }, { t: 0.045, lat: 4 }, { t: 0.535, lat: 0 }, { t: 0.76, lat: -4 }],
    itemRows: [0.11, 0.39, 0.69],
    bolts: [{ t: 0.065, lat: 0, n: 5 }, { t: 0.31, lat: 3, n: 5 }, { t: 0.6, lat: -3, n: 5 }, { t: 0.83, lat: 0, n: 6 }],
    obstacles: [
      { t: 0.255, lat: -3, type: 'cone', r: 0.9 }, { t: 0.26, lat: 3, type: 'cone', r: 0.9 },
      { t: 0.62, lat: 0, type: 'barrier', r: 1.6, move: { amp: 5, speed: 1.2 } },
      { t: 0.895, lat: -4, type: 'cone', r: 0.9 }, { t: 0.9, lat: 4, type: 'cone', r: 0.9 },
    ],
    hazards: [{ t0: 0.705, t1: 0.725, lat0: -9, lat1: -2, type: 'oil' }],
    shortcuts: [
      { via: [[130, -20, 0], [124, -72, 1], [125, -125, 2]], width: 5, shoulder: 3, surface: 'dirt', label: 'Construction Alley', boost: 0.5 },
    ],
  },
  {
    id: 'jungle',
    name: 'Jungle Rush',
    subtitle: 'Rope bridges, river jumps and ancient ruins',
    laps: 3,
    width: 9,
    shoulder: 6,
    points: [
      [0, 0, 0], [70, 0, 2], [120, 25, 6], [150, 80, 10], [110, 135, 8], [50, 140, 4], [0, 110, 1],
      [-30, 60, -1], [-90, 60, 0], [-140, 20, 4], [-140, -40, 8], [-90, -75, 5], [-40, -45, 2],
    ],
    theme: {
      sky: ['#3d8fd6', '#9fe0ff', '#e8fff1'],
      fog: ['#bdf0d2', 110, 480],
      sun: { color: '#fff1c1', intensity: 2.6, dir: [0.5, 0.75, 0.3] },
      hemi: ['#d9fff0', '#2f5a1f', 1.0],
      ground: '#3f8a2e',
      road: { base: '#9a7a52', line: '#f5e6c4', edge: ['#c9a36b', '#f5e6c4'] },
      shoulder: '#5aa83a',
      wall: { style: 'fence', colors: ['#8b5a2b', '#5c3a1a'] },
      scenery: 'jungle',
      music: { bpm: 124, root: 50, scale: 'dorian', lead: 'triangle', bass: 'square', prog: [0, 3, 4, 3], seed: 23, drums: 'break', vibe: 'marimba' },
    },
    ramps: [{ t: 0.5, gap: 'water' }, { t: 0.73 }],
    boosts: [{ t: 0.1, lat: 0 }, { t: 0.66, lat: 4 }, { t: 0.66, lat: -4 }],
    itemRows: [0.12, 0.45, 0.77],
    bolts: [{ t: 0.05, lat: -4, n: 5 }, { t: 0.32, lat: 0, n: 6 }, { t: 0.6, lat: 3, n: 5 }, { t: 0.93, lat: -3, n: 5 }],
    obstacles: [
      { t: 0.37, lat: -4, type: 'rock', r: 1.8 }, { t: 0.39, lat: 4, type: 'rock', r: 1.8 },
      { t: 0.6, lat: 0, type: 'log', r: 1.8, move: { amp: 5.5, speed: 0.9 } },
      { t: 0.9, lat: 3, type: 'rock', r: 1.6 },
    ],
    hazards: [{ t0: 0.22, t1: 0.245, lat0: 1, lat1: 9, type: 'mud' }, { t0: 0.8, t1: 0.82, lat0: -9, lat1: -2, type: 'mud' }],
    shortcuts: [
      { via: [[120, 25, 6], [114, 80, 8], [110, 135, 8]], width: 5, shoulder: 3, surface: 'dirt', label: 'Hollow Log Trail', boost: 0.5 },
    ],
  },
  {
    id: 'candy',
    name: 'Candy Kingdom',
    subtitle: 'Sugar-coated hills and chocolate rivers',
    laps: 3,
    width: 9,
    shoulder: 6,
    points: [
      [0, 0, 0], [70, 0, 0], [120, 30, 3], [135, 90, 6], [90, 135, 9], [30, 125, 7], [10, 70, 4], [-30, 40, 2],
      [-90, 60, 4], [-130, 110, 8], [-180, 80, 6], [-175, 10, 3], [-120, -30, 0], [-60, -20, 0],
    ],
    theme: {
      sky: ['#ff9ed8', '#ffd1ec', '#fff4fb'],
      fog: ['#ffd6ef', 110, 500],
      sun: { color: '#fff0f8', intensity: 2.3, dir: [0.4, 0.8, -0.3] },
      hemi: ['#fff0fa', '#d16ba5', 1.05],
      ground: '#ffb3d9',
      road: { base: '#f3e1c7', line: '#ff6fae', edge: ['#ff3b6b', '#ffffff'] },
      shoulder: '#b5f0d8',
      wall: { style: 'candy', colors: ['#ff3b6b', '#ffffff'] },
      scenery: 'candy',
      music: { bpm: 140, root: 60, scale: 'major', lead: 'square', bass: 'triangle', prog: [0, 4, 5, 3], seed: 37, drums: 'bounce', vibe: 'chip' },
    },
    ramps: [{ t: 0.395, gap: 'choco' }, { t: 0.74 }],
    boosts: [{ t: 0.05, lat: -3 }, { t: 0.55, lat: 3 }, { t: 0.88, lat: 0 }],
    itemRows: [0.11, 0.47, 0.79],
    bolts: [{ t: 0.06, lat: 3, n: 5 }, { t: 0.38, lat: -3, n: 5 }, { t: 0.63, lat: 0, n: 6 }, { t: 0.92, lat: 4, n: 5 }],
    obstacles: [
      { t: 0.24, lat: 0, type: 'gumdrop', r: 1.7 },
      { t: 0.6, lat: -4, type: 'gumdrop', r: 1.7 }, { t: 0.61, lat: 4, type: 'gumdrop', r: 1.7 },
      { t: 0.83, lat: 0, type: 'lollipop', r: 1.2, move: { amp: 6, speed: 1.1 } },
    ],
    hazards: [{ t0: 0.5, t1: 0.52, lat0: -9, lat1: -1, type: 'choco' }, { t0: 0.9, t1: 0.915, lat0: 1, lat1: 9, type: 'choco' }],
    shortcuts: [
      { via: [[120, 30, 3], [98, 82, 6], [90, 135, 9]], width: 5, shoulder: 2.5, surface: 'road', label: 'Gumdrop Bridge', obstacles: [{ f: 0.45, lat: 1.5, type: 'gumdrop', r: 1.2 }] },
    ],
  },
  {
    id: 'volcano',
    name: 'Volcano Run',
    subtitle: 'Leap the lava, climb the crater rim',
    laps: 3,
    width: 9,
    shoulder: 6,
    points: [
      [0, 0, 0], [80, 0, 0], [130, 40, 3], [120, 100, 7], [60, 130, 11], [0, 110, 15], [-50, 70, 18],
      [-110, 20, 14], [-120, -50, 9], [-80, -95, 5], [-30, -70, 2], [-35, -20, 0],
    ],
    theme: {
      sky: ['#1a0a0a', '#7a1e0e', '#ff6a2b'],
      fog: ['#6a2412', 110, 460],
      sun: { color: '#ffb07a', intensity: 2.8, dir: [-0.3, 0.6, 0.6] },
      hemi: ['#ffc2a0', '#4a1a10', 1.35],
      ground: '#2b1a17',
      road: { base: '#4a3a36', line: '#ffb000', edge: ['#ff4d00', '#2b1a17'] },
      shoulder: '#3d2a24',
      wall: { style: 'rock', colors: ['#5a4038', '#ff5a1f'] },
      scenery: 'volcano',
      music: { bpm: 150, root: 40, scale: 'phrygian', lead: 'sawtooth', bass: 'sawtooth', prog: [0, 1, 0, 6], seed: 41, drums: 'heavy', vibe: 'rock' },
    },
    ramps: [{ t: 0.14, gap: 'lava' }, { t: 0.58, gap: 'lava' }],
    boosts: [{ t: 0.05, lat: 0 }, { t: 0.46, lat: -4 }, { t: 0.83, lat: 4 }],
    itemRows: [0.09, 0.4, 0.7],
    bolts: [{ t: 0.04, lat: -3, n: 5 }, { t: 0.27, lat: 3, n: 5 }, { t: 0.55, lat: 0, n: 5 }, { t: 0.9, lat: -3, n: 6 }],
    obstacles: [
      { t: 0.33, lat: -3, type: 'boulder', r: 2, move: { amp: 6, speed: 0.8 } },
      { t: 0.5, lat: 4, type: 'rock', r: 1.8 }, { t: 0.52, lat: -4, type: 'rock', r: 1.8 },
      { t: 0.93, lat: 0, type: 'rock', r: 1.6 },
    ],
    hazards: [{ t0: 0.77, t1: 0.79, lat0: -9, lat1: -3, type: 'lava' }],
    shortcuts: [
      { via: [[120, 100, 7], [62, 100, 11], [0, 110, 15]], width: 4.5, shoulder: 2.5, surface: 'road', shoulderSurface: 'lava', label: 'Magma Bridge' },
    ],
  },
  {
    id: 'snow',
    name: 'Snow Peak',
    subtitle: 'Icy hairpins and a monster downhill jump',
    laps: 3,
    width: 9,
    shoulder: 6,
    points: [
      [0, 0, 0], [90, 0, 4], [150, -30, 10], [170, -90, 16], [130, -145, 20], [60, -155, 22], [0, -120, 18],
      [-20, -70, 12], [-80, -50, 8], [-130, -10, 4], [-110, 50, 2], [-50, 40, 0],
    ],
    theme: {
      sky: ['#5b8fd9', '#bfe1ff', '#ffffff'],
      fog: ['#e3f1ff', 100, 460],
      sun: { color: '#ffffff', intensity: 2.6, dir: [0.4, 0.6, 0.6] },
      hemi: ['#ffffff', '#8fb4d9', 1.1],
      ground: '#eef6ff',
      road: { base: '#6e7d91', line: '#ffffff', edge: ['#3a86ff', '#ffffff'] },
      shoulder: '#f4f9ff',
      wall: { style: 'snow', colors: ['#ffffff', '#3a86ff'] },
      scenery: 'snow',
      music: { bpm: 118, root: 55, scale: 'lydian', lead: 'triangle', bass: 'triangle', prog: [0, 4, 5, 1], seed: 53, drums: 'light', vibe: 'bells' },
    },
    ramps: [{ t: 0.57 }, { t: 0.07 }],
    boosts: [{ t: 0.125, lat: 4 }, { t: 0.5, lat: 0 }, { t: 0.86, lat: -4 }],
    itemRows: [0.155, 0.44, 0.7],
    bolts: [{ t: 0.05, lat: 0, n: 5 }, { t: 0.35, lat: -4, n: 5 }, { t: 0.66, lat: 4, n: 5 }, { t: 0.92, lat: 0, n: 6 }],
    obstacles: [
      { t: 0.21, lat: 0, type: 'snowman', r: 1.5 },
      { t: 0.4, lat: 0, type: 'snowball', r: 2, move: { amp: 6, speed: 1 } },
      { t: 0.72, lat: -4, type: 'ice', r: 1.6 }, { t: 0.74, lat: 4, type: 'ice', r: 1.6 },
    ],
    hazards: [
      { t0: 0.3, t1: 0.34, lat0: -9, lat1: 9, type: 'ice' },
      { t0: 0.78, t1: 0.81, lat0: -9, lat1: 2, type: 'ice' },
      { t0: 0.895, t1: 0.915, lat0: -2, lat1: 9, type: 'ice' },
    ],
    shortcuts: [
      { via: [[150, -30, 10], [112, -92, 15], [60, -155, 22]], width: 6, shoulder: 3, surface: 'ice', label: 'Frozen Lake' },
    ],
  },
  {
    id: 'cyber',
    name: 'Cyber Circuit',
    subtitle: 'Glowing grids, skyways and boost lanes',
    laps: 3,
    width: 9,
    shoulder: 6,
    points: [
      [0, 0, 0], [100, 0, 0], [160, -20, 4], [180, -80, 8], [140, -135, 12], [70, -125, 14], [30, -60, 16],
      [-10, 10, 14], [-30, 70, 10], [-90, 100, 6], [-150, 60, 3], [-150, -10, 1], [-90, -25, 0], [-40, -8, 0],
    ],
    theme: {
      sky: ['#05010f', '#1b0b3a', '#3a0f5c'],
      fog: ['#12052a', 110, 520],
      sun: { color: '#b28aff', intensity: 1.6, dir: [0.2, 0.8, -0.5] },
      hemi: ['#7a5cff', '#05010f', 0.9],
      ground: '#07031a',
      road: { base: '#151030', line: '#00f5d4', edge: ['#00f5d4', '#ff00a8'] },
      shoulder: '#1d1245',
      wall: { style: 'cyber', colors: ['#00f5d4', '#ff00a8'] },
      scenery: 'cyber',
      music: { bpm: 132, root: 47, scale: 'minor', lead: 'square', bass: 'sawtooth', prog: [0, 5, 6, 4], seed: 67, drums: 'four', vibe: 'arp' },
    },
    ramps: [{ t: 0.5 }, { t: 0.8 }],
    boosts: [{ t: 0.07, lat: 0 }, { t: 0.34, lat: -4 }, { t: 0.34, lat: 4 }, { t: 0.58, lat: 0 }, { t: 0.9, lat: -4 }],
    itemRows: [0.13, 0.4, 0.7],
    bolts: [{ t: 0.03, lat: -4, n: 5 }, { t: 0.28, lat: 0, n: 5 }, { t: 0.6, lat: 4, n: 5 }, { t: 0.9, lat: 0, n: 6 }],
    obstacles: [
      { t: 0.18, lat: 0, type: 'pylon', r: 1.3, move: { amp: 6, speed: 1.4 } },
      { t: 0.42, lat: -4, type: 'pylon', r: 1.2 }, { t: 0.43, lat: 4, type: 'pylon', r: 1.2 },
      { t: 0.86, lat: 3, type: 'pylon', r: 1.2, move: { amp: 5, speed: 1.6 } },
    ],
    hazards: [],
    shortcuts: [
      { via: [[160, -20, 4], [140, -78, 8], [140, -135, 12]], width: 4.5, shoulder: 2, surface: 'road', label: 'Data Stream', boost: 0.5 },
    ],
  },
];

export const ARENA = {
  id: 'arena',
  name: 'Neon Colosseum',
  subtitle: 'Last kart with hearts wins',
  radius: 92,
  theme: {
    sky: ['#0b0626', '#3b1670', '#ff5db1'],
    fog: ['#2a0f52', 120, 420],
    sun: { color: '#ffd1f0', intensity: 2.0, dir: [0.3, 0.8, 0.4] },
    hemi: ['#c9a6ff', '#1a0b3a', 1.0],
    ground: '#1b1240',
    road: { base: '#2a1f55', line: '#ff5db1', edge: ['#ff5db1', '#3ec1ff'] },
    wall: { style: 'neon', colors: ['#ff5db1', '#3ec1ff'] },
    music: { bpm: 144, root: 52, scale: 'minor', lead: 'square', bass: 'sawtooth', prog: [0, 6, 5, 4], seed: 79, drums: 'heavy', vibe: 'arp' },
  },
};

export const CUPS = [
  { id: 'sunrise', name: 'Sunrise Cup', tracks: ['city', 'jungle', 'candy'], color: '#ffb000' },
  { id: 'inferno', name: 'Inferno Cup', tracks: ['volcano', 'snow', 'cyber'], color: '#ff3b3b' },
  { id: 'grand', name: 'Grand Tour', tracks: ['city', 'jungle', 'candy', 'volcano', 'snow', 'cyber'], color: '#9b5de5' },
];

export const TRACK_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t]));
