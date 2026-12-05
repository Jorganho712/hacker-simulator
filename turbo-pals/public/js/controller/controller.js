// TURBO PALS phone controller.
// Sends steering/throttle/drift/item input to the game through the server and shows
// race status sent back by the game. Supports tilt (DeviceOrientation) and joystick steering.
import { CHARACTERS, getCharacter } from '../data/characters.js';
import { KARTS, WHEELS, PAINTS, TRAILS, ACCESSORIES, computeStats, getPaint } from '../data/karts.js';
import { ITEMS } from '../data/items.js';
import { avatarSVG } from '../data/avatars.js';
import { P2PClientSocket } from '../net/p2p.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const ROOM = (params.get('room') || '').toUpperCase();

// ------------------------------------------------------------ persisted settings
const store = {
  get(k, d) { try { const v = localStorage.getItem('tp_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tp_' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const settings = Object.assign(
  { steer: 'tilt', sens: 6, jsens: 6, autogas: false, invert: false, vibe: true, calib: 0 },
  store.get('ctrl_settings', {}),
);
const saveSettings = () => store.set('ctrl_settings', settings);

// ------------------------------------------------------------ state
const state = {
  slot: -1,
  name: store.get('name', ''),
  color: '#ff4d6d',
  profile: null,
  ready: false,
  phase: 'menu',
  connected: false,
  hostConnected: true,
  tab: 'character',
  // input
  steer: 0,
  tiltRaw: 0,
  tiltSeen: false,
  joyX: 0,
  hold: { gas: false, brake: false, drift: false },
  lastSent: '',
  lastSendAt: 0,
  status: null,
};

// ------------------------------------------------------------ helpers
function show(view) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'v-' + view));
}
let bannerTimer;
function banner(text, ok = false, ms = 0) {
  const b = $('#banner');
  b.textContent = text;
  b.classList.toggle('ok', ok);
  b.classList.toggle('show', !!text);
  clearTimeout(bannerTimer);
  if (ms) bannerTimer = setTimeout(() => b.classList.remove('show'), ms);
}
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}
function vibrate(p) {
  if (!settings.vibe || !navigator.vibrate) return;
  // browsers block vibration until the user has touched the page at least once
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate(p); } catch { /* ignore */ }
}
function setPlayerColor(c) {
  state.color = c;
  document.documentElement.style.setProperty('--pc', c);
}

// ------------------------------------------------------------ socket
// With the Node server (npm start) the phone talks Socket.IO; in the web version (GitHub Pages)
// it connects straight to the game screen peer-to-peer (same API, see net/p2p.js).
const socket = typeof io === 'function'
  ? io({ transports: ['websocket'], reconnection: true, reconnectionDelay: 400, reconnectionDelayMax: 2000 })
  : new P2PClientSocket(ROOM);
const tokenKey = 'token_' + ROOM;

function join() {
  if (!ROOM) {
    $('#join-msg').textContent = 'No room code. Scan the QR code shown on the game screen.';
    return;
  }
  const name = $('#name-input').value.trim() || state.name;
  socket.emit('ctrl:join', { room: ROOM, token: store.get(tokenKey, null), name }, (res) => {
    if (!res || !res.ok) {
      $('#join-msg').textContent = (res && res.error) || 'Could not join.';
      show('join');
      return;
    }
    store.set(tokenKey, res.token);
    state.slot = res.slot;
    state.name = res.name;
    state.profile = res.profile;
    state.ready = res.ready;
    state.hostConnected = res.hostConnected;
    store.set('name', res.name);
    setPlayerColor(res.color);
    if (res.rejoined) banner('Reconnected ✓', true, 1500);
    else banner('', false);
    applyPhase(res.phase, res.phaseInfo);
    renderMe();
    vibrate(30);
  });
}

socket.on('connect', () => {
  state.connected = true;
  // Auto-(re)join if we already joined before (reconnect after a drop).
  if (state.slot >= 0 || store.get(tokenKey, null)) join();
  else banner('', false);
});
socket.on('disconnect', () => {
  state.connected = false;
  banner('Connection lost — reconnecting…');
});
socket.on('connect_error', () => {
  state.connected = false;
  banner('Cannot reach the game — retrying…');
});
socket.on('host', (h) => {
  state.hostConnected = h.connected;
  if (!h.connected) banner('Game screen disconnected — waiting…');
  else banner('Game screen connected ✓', true, 1400);
});
socket.on('you', (me) => {
  state.ready = me.ready;
  state.profile = me.profile;
  state.name = me.name;
  setPlayerColor(me.color);
  renderMe();
  if (state.phase === 'lobby') renderSetup();
});
socket.on('phase', (p) => applyPhase(p.phase, p.info));
socket.on('status', (s) => updateStatus(s));
socket.on('event', (e) => onEvent(e));
socket.on('kicked', () => {
  store.set(tokenKey, null);
  state.slot = -1;
  $('#join-msg').textContent = 'You were removed from the lobby.';
  show('join');
});

// latency meter
setInterval(() => {
  if (!socket.connected) return;
  const t = performance.now();
  socket.emit('ctrl:ping', t, () => {
    const ms = Math.round(performance.now() - t);
    const n = $('#net');
    n.textContent = ms + 'ms';
    n.classList.toggle('bad', ms > 120);
  });
}, 2000);

// ------------------------------------------------------------ phases
const DRIVE_PHASES = new Set(['race', 'countdown', 'paused', 'battle']);
function applyPhase(phase, info = {}) {
  state.phase = phase;
  if (state.slot < 0) return show('join');
  if (phase === 'lobby') {
    show('setup');
    renderSetup();
  } else if (DRIVE_PHASES.has(phase)) {
    show('drive');
    $('#pad-phase').textContent = phase;
  } else {
    show('menu');
    const labels = { menu: 'Main menu', select: 'Choose on screen', results: 'Results', podium: 'Podium', loading: 'Loading…' };
    $('#pad-phase').textContent = labels[phase] || phase;
    $('#pad-msg').textContent = info && info.hint ? info.hint : 'Use the pad to pick menus on the big screen';
  }
}

// ------------------------------------------------------------ setup (lobby)
function renderMe() {
  const ch = getCharacter(state.profile?.character);
  $('#me-avatar').innerHTML = avatarSVG(ch, 46);
  $('#me-name').textContent = state.name;
  $('#me-slot').textContent = `PLAYER ${state.slot + 1}`;
  $('#pad-name').textContent = `P${state.slot + 1} · ${state.name}`;
  $('#drv-name').textContent = `P${state.slot + 1}`;
  const r = $('#ready-btn');
  r.classList.toggle('on', state.ready);
  r.textContent = state.ready ? 'READY ✓' : 'READY?';
}

function sendProfile(patch) {
  state.profile = { ...state.profile, ...patch };
  socket.emit('ctrl:profile', patch);
  renderSetup();
  renderMe();
  vibrate(12);
}

const KART_EMOJI = { wedge: '🏎️', scooter: '🛵', block: '🚜', blade: '🛸', pod: '🫧', buggy: '🚙', formula: '🏁', hotrod: '🔥', tub: '🛁', rocket: '🚀', monster: '🛻', retro: '🚗' };
const ACC_EMOJI = { none: '✖️', spoiler: '🪽', flag: '🚩', antenna: '🎈', horns: '🐂', duck: '🦆', jets: '🔥' };

function renderSetup() {
  if (!state.profile) return;
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
  const p = state.profile;
  const box = $('#choices');
  let html = '';
  let title = '', desc = '';
  const ch = getCharacter(p.character);
  switch (state.tab) {
    case 'character':
      html = CHARACTERS.map((c) => `<button class="choice ${c.id === p.character ? 'on' : ''}" data-k="character" data-v="${c.id}">${avatarSVG(c, 52)}${c.name}</button>`).join('');
      title = `${ch.name} — ${ch.title}`;
      desc = `${ch.weightClass}. ${ch.personality}`;
      break;
    case 'kart': {
      html = KARTS.map((k) => `<button class="choice ${k.id === p.kart ? 'on' : ''}" data-k="kart" data-v="${k.id}"><div class="kicon">${KART_EMOJI[k.style] || '🏎️'}</div>${k.name}</button>`).join('');
      const k = KARTS.find((x) => x.id === p.kart) || KARTS[0];
      title = k.name; desc = k.desc;
      break;
    }
    case 'wheels': {
      html = WHEELS.map((w) => `<button class="choice ${w.id === p.wheels ? 'on' : ''}" data-k="wheels" data-v="${w.id}"><div class="kicon">${w.glow ? '💠' : w.id === 'monster' ? '⚫' : '🛞'}</div>${w.name}</button>`).join('');
      const w = WHEELS.find((x) => x.id === p.wheels) || WHEELS[0];
      title = w.name; desc = w.desc;
      break;
    }
    case 'paint':
      html = PAINTS.map((c, i) => `<button class="choice ${i === p.color ? 'on' : ''}" data-k="color" data-v="${i}"><div class="sw" style="background:${c.hex}"></div>${c.name}</button>`).join('');
      title = getPaint(p.color).name; desc = 'Kart body paint.';
      break;
    case 'trail':
      html = TRAILS.map((t) => `<button class="choice ${t.id === p.trail ? 'on' : ''}" data-k="trail" data-v="${t.id}"><div class="tr" style="background:linear-gradient(90deg,${t.colors.join(',')})"></div>${t.name}</button>`).join('');
      title = (TRAILS.find((t) => t.id === p.trail) || TRAILS[0]).name; desc = 'Boost and drift trail effect.';
      break;
    case 'extras':
      html = ACCESSORIES.map((a) => `<button class="choice ${a.id === p.accessory ? 'on' : ''}" data-k="accessory" data-v="${a.id}"><div class="kicon">${ACC_EMOJI[a.id]}</div>${a.name}</button>`).join('')
        + `<button class="choice ${p.underglow ? 'on' : ''}" data-k="underglow" data-v="${!p.underglow}"><div class="kicon">💡</div>Underglow ${p.underglow ? 'ON' : 'OFF'}</button>`
        + `<button class="choice" data-k="rename" data-v="1"><div class="kicon">✏️</div>Rename</button>`;
      title = 'Extras'; desc = 'Accessories, neon underglow and your racer name.';
      break;
  }
  box.innerHTML = html;
  if (state.renderedTab !== state.tab) { box.scrollTop = 0; state.renderedTab = state.tab; }
  $('#pick-title').textContent = title;
  $('#pick-desc').textContent = desc;
  const st = computeStats(ch, p);
  $('#stats').innerHTML = ['speed', 'accel', 'handling', 'weight']
    .map((s) => `<div class="stat">${s.toUpperCase()}<div class="bar"><i style="width:${(st[s] / 6) * 100}%"></i></div></div>`)
    .join('');
}

$('#choices').addEventListener('click', (e) => {
  const b = e.target.closest('.choice');
  if (!b) return;
  const k = b.dataset.k;
  let v = b.dataset.v;
  if (k === 'rename') {
    const n = prompt('Racer name (max 12 characters)', state.name);
    if (n && n.trim()) {
      state.name = n.trim().slice(0, 12);
      store.set('name', state.name);
      socket.emit('ctrl:profile', { name: state.name });
      renderMe();
    }
    return;
  }
  if (k === 'color') v = Number(v);
  if (k === 'underglow') v = v === 'true';
  const patch = { [k]: v };
  // Picking a character also picks their signature paint for convenience.
  if (k === 'character') {
    const idx = PAINTS.findIndex((pp) => pp.hex.toLowerCase() === getCharacter(v).colors.body.toLowerCase());
    if (idx >= 0) patch.color = idx;
  }
  sendProfile(patch);
});
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  state.tab = b.dataset.tab;
  renderSetup();
});
$('#ready-btn').addEventListener('click', () => {
  state.ready = !state.ready;
  socket.emit('ctrl:ready', state.ready);
  renderMe();
  vibrate(state.ready ? [20, 40, 20] : 15);
});

// ------------------------------------------------------------ discrete buttons
function bindButton(el, onDown, onUp) {
  const pointers = new Set();
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.size === 0) { el.classList.add('pressed'); onDown && onDown(); }
    pointers.add(e.pointerId);
  });
  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) { el.classList.remove('pressed'); onUp && onUp(); }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

$$('[data-btn]').forEach((el) =>
  bindButton(el, () => {
    socket.emit('ctrl:btn', el.dataset.btn);
    vibrate(el.dataset.btn === 'item' ? 25 : 10);
    unlockExtras();
  }),
);
$$('[data-hold]').forEach((el) =>
  bindButton(
    el,
    () => { state.hold[el.dataset.hold] = true; vibrate(8); sendInput(true); unlockExtras(); },
    () => { state.hold[el.dataset.hold] = false; sendInput(true); },
  ),
);

// ------------------------------------------------------------ joystick
const joy = $('#joy');
const knob = $('#joy-knob');
let joyPointer = null;
function joyMove(e) {
  const r = joy.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / (r.width / 2);
  let dy = (e.clientY - cy) / (r.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  state.joyX = dx;
  knob.style.transform = `translate(${dx * 70}%, ${dy * 70}%)`;
}
joy.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  joyPointer = e.pointerId;
  try { joy.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  joyMove(e);
  unlockExtras();
});
joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyPointer) joyMove(e); });
const joyEnd = (e) => {
  if (e.pointerId !== joyPointer) return;
  joyPointer = null;
  state.joyX = 0;
  knob.style.transform = '';
};
joy.addEventListener('pointerup', joyEnd);
joy.addEventListener('pointercancel', joyEnd);

// ------------------------------------------------------------ motion steering
// Tilt is computed from the gravity direction projected on the screen's horizontal axis,
// which works whether the phone is held upright like a wheel or flat like a tray.
function onOrientation(e) {
  if (e.beta === null || e.gamma === null) return;
  state.tiltSeen = true;
  const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
  // "up" vector expressed in device coordinates
  const ux = -Math.sin(g) * Math.cos(b), uy = Math.sin(b);
  const angle = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * Math.PI / 180;
  // screen x axis in device coordinates
  const sx = Math.cos(angle), sy = -Math.sin(angle);
  const dot = ux * sx + uy * sy;
  state.tiltRaw = (-Math.asin(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
}
let motionListening = false;
async function enableMotion(fromGesture) {
  const status = $('#motion-status');
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      if (!fromGesture) { status.textContent = 'Tap "Enable motion sensors" to allow tilt steering.'; return false; }
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') { status.textContent = 'Motion permission denied — using joystick.'; setSteer('joystick'); return false; }
    }
  } catch (err) {
    status.textContent = 'Motion permission error: ' + err.message;
    return false;
  }
  if (!window.isSecureContext) status.textContent = 'Motion sensors need the HTTPS link (scan the QR code). Using joystick for now.';
  if (!motionListening) {
    window.addEventListener('deviceorientation', onOrientation);
    motionListening = true;
  }
  setTimeout(() => {
    if (!state.tiltSeen) {
      status.textContent = window.isSecureContext ? 'No motion data from this device — switched to joystick.' : 'Motion needs HTTPS — switched to joystick.';
      if (settings.steer === 'tilt') setSteer('joystick', true);
    } else status.textContent = 'Motion sensors active ✓';
  }, 1200);
  return true;
}
function calibrate() {
  settings.calib = state.tiltRaw;
  saveSettings();
  toast('Steering centered');
  vibrate([10, 30, 10]);
}
$('#btn-calib').addEventListener('click', calibrate);
$('#btn-calib2').addEventListener('click', calibrate);
$('#btn-motion').addEventListener('click', () => { setSteer('tilt'); enableMotion(true); });

// ------------------------------------------------------------ steering mode / settings UI
function setSteer(mode, silent) {
  settings.steer = mode;
  saveSettings();
  $('#v-drive').classList.toggle('mode-joy', mode === 'joystick');
  $('#steer-mode').textContent = mode === 'joystick' ? 'JOYSTICK' : 'TILT';
  $$('#seg-steer button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
  if (mode === 'tilt' && !silent) enableMotion(false);
}
function syncSettingsUI() {
  $('#sens').value = settings.sens;
  $('#jsens').value = settings.jsens;
  $('#sens-val').textContent = settings.sens;
  $('#jsens-val').textContent = settings.jsens;
  $('#opt-autogas').checked = settings.autogas;
  $('#opt-invert').checked = settings.invert;
  $('#opt-vibe').checked = settings.vibe;
  document.body.classList.toggle('auto-gas', settings.autogas);
}
$('#seg-steer').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  setSteer(b.dataset.v);
  if (b.dataset.v === 'tilt') enableMotion(true);
});
$('#sens').addEventListener('input', (e) => { settings.sens = +e.target.value; saveSettings(); syncSettingsUI(); });
$('#jsens').addEventListener('input', (e) => { settings.jsens = +e.target.value; saveSettings(); syncSettingsUI(); });
$('#opt-autogas').addEventListener('change', (e) => { settings.autogas = e.target.checked; saveSettings(); syncSettingsUI(); });
$('#opt-invert').addEventListener('change', (e) => { settings.invert = e.target.checked; saveSettings(); });
$('#opt-vibe').addEventListener('change', (e) => { settings.vibe = e.target.checked; saveSettings(); });
$('#btn-settings').addEventListener('click', () => { syncSettingsUI(); $('#settings').classList.add('open'); });
$('#settings-close').addEventListener('click', () => $('#settings').classList.remove('open'));

// ------------------------------------------------------------ input loop
function computeSteer() {
  if (settings.steer === 'joystick') {
    const x = state.joyX;
    const dz = 0.08;
    const a = Math.abs(x) < dz ? 0 : (Math.abs(x) - dz) / (1 - dz);
    const curve = 0.6 + settings.jsens * 0.1; // 0.7..1.6 gain
    return Math.sign(x) * Math.min(1, Math.pow(a, 1.25) * curve);
  }
  // tilt: sensitivity 1..10 -> full lock at 40°..12°
  const maxAngle = 42 - settings.sens * 3;
  let t = state.tiltRaw - settings.calib;
  if (settings.invert) t = -t;
  const dz = 1.5;
  const a = Math.max(0, Math.abs(t) - dz) / (maxAngle - dz);
  return Math.sign(t) * Math.min(1, a);
}

function sendInput(force) {
  state.steer = computeSteer();
  const gas = state.hold.gas || (settings.autogas && !state.hold.brake);
  const pkt = [Math.round(state.steer * 100), gas ? 100 : 0, state.hold.brake ? 1 : 0, state.hold.drift ? 1 : 0, 0];
  const key = pkt.join(',');
  const now = performance.now();
  if (force || key !== state.lastSent || now - state.lastSendAt > 100) {
    if (socket.connected && DRIVE_PHASES.has(state.phase)) socket.emit('i', pkt);
    state.lastSent = key;
    state.lastSendAt = now;
  }
}

// send loop at ~60Hz (only sends on change or every 100ms keep-alive)
setInterval(() => sendInput(false), 16);

// visual loop
function frame() {
  if (state.phase && DRIVE_PHASES.has(state.phase)) {
    const s = state.steer;
    $('#steer-wheel').style.transform = `rotate(${s * 90}deg)`;
    const f = $('#steer-fill');
    f.style.width = Math.abs(s) * 50 + '%';
    f.style.left = s < 0 ? 50 - Math.abs(s) * 50 + '%' : '50%';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ------------------------------------------------------------ status from game
const ORD = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
let lastItem = null, lastRolling = false;
function updateStatus(s) {
  state.status = s;
  if (s.battle) {
    $('#drv-pos').textContent = '❤'.repeat(Math.max(0, s.hearts | 0)) || '✖';
    $('#drv-lap').textContent = s.out ? 'OUT' : `${s.hits | 0} hits`;
  } else {
    $('#drv-pos').textContent = s.pos ? ORD(s.pos) : '-';
    $('#drv-lap').textContent = s.finished ? 'FINISHED' : `LAP ${Math.min(s.lap, s.laps)}/${s.laps}`;
  }
  const slot = $('#item-slot');
  if (s.item !== lastItem || s.rolling !== lastRolling) {
    slot.innerHTML = s.item && ITEMS[s.item] ? ITEMS[s.item].svg : '<div class="item-empty">NO ITEM</div>';
    lastItem = s.item;
    lastRolling = s.rolling;
  }
  slot.classList.toggle('rolling', !!s.rolling);
  $('#btn-item').classList.toggle('has', !!s.item && !s.rolling);
  const d = $('#drift-fill');
  const lvl = s.drift | 0;
  d.style.width = Math.min(100, (s.driftCharge || 0) * 100) + '%';
  d.style.background = ['#7f8cff', '#3ec1ff', '#ffb020', '#ff4dd8'][lvl] || '#3ec1ff';
}

function onEvent(e) {
  switch (e.type) {
    case 'hit':
      vibrate([60, 40, 120]);
      document.body.classList.remove('flash-hit');
      void document.body.offsetWidth;
      document.body.classList.add('flash-hit');
      break;
    case 'item': vibrate([15, 30, 15]); break;
    case 'boost': vibrate(40); break;
    case 'drift': vibrate(12); break;
    case 'lap': vibrate([30, 60, 30]); toast(e.text || 'Lap!'); break;
    case 'finish': vibrate([80, 60, 80, 60, 200]); toast(e.text || 'Finished!'); break;
    case 'bump': vibrate(25); break;
    case 'toast': toast(e.text); break;
  }
}

// ------------------------------------------------------------ fullscreen / wake lock
let wakeLock = null;
let extrasUnlocked = false;
async function unlockExtras() {
  if (extrasUnlocked) return;
  extrasUnlocked = true;
  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
    }
  } catch { /* not supported (iPhone) */ }
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { /* ignore */ }
  if (settings.steer === 'tilt') enableMotion(true);
}
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && extrasUnlocked) {
    try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { /* ignore */ }
  }
});
// prevent pinch / scroll
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest('.choices, .tabs, .sheet-card')) e.preventDefault();
}, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ------------------------------------------------------------ boot
$('#join-room').textContent = ROOM ? `· ${ROOM}` : '';
$('#name-input').value = state.name;
$('#join-btn').addEventListener('click', () => {
  unlockExtras();
  join();
});
$('#name-input').addEventListener('keydown', (e) => e.key === 'Enter' && $('#join-btn').click());
syncSettingsUI();
setSteer(settings.steer, true);
if (!ROOM) $('#join-msg').textContent = 'No room code. Scan the QR code shown on the game screen.';
else if (!window.isSecureContext) $('#join-msg').innerHTML = '<span style="color:#ffd23f">Tip: open the HTTPS link from the QR code to enable tilt steering.</span>';

// Debug hook used by automated tests (simulates orientation input).
window.__tp = { state, settings, calibrate, onOrientation };
