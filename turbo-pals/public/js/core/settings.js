// Persistent game settings + the keyboard player's profile (localStorage).
const KEY = 'tp_settings_v1';

export const DEFAULTS = {
  master: 0.8,
  music: 0.55,
  sfx: 0.9,
  quality: 'high',      // high | medium | low
  racers: 8,            // total karts in a race (AI fill)
  difficulty: 'normal', // easy | normal | hard
  laps: 3,
  speedClass: 1,        // 0.9 | 1 | 1.12
  qrHttps: true,        // phones join via https (needed for tilt sensors)
  showFps: false,
  camMode: 0,
  lanIp: '',
  name: 'Player',
  profile: { character: 'blaze', kart: 'comet', wheels: 'standard', color: 0, trail: 'flame', accessory: 'spoiler', underglow: true },
};

export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { s = {}; }
  const out = { ...DEFAULTS, ...s, profile: { ...DEFAULTS.profile, ...(s.profile || {}) } };
  // phones and tablets start on medium graphics (can be changed in Settings)
  if (s.quality === undefined && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) out.quality = 'medium';
  return out;
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
