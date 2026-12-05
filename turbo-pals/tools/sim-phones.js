// Simulates up to 4 phone controllers against a running TURBO PALS server.
//
//   node tools/sim-phones.js <ROOM> [phones=4] [seconds=60] [--url http://localhost:3000] [--no-ready]
//
// Each fake phone joins the room shown on the game's Local Multiplayer screen, picks a
// character/kart, presses READY, then — whenever the host is in a driving phase — sends
// input packets exactly like the real controller (steer/throttle/drift + item button).
// Phone #2 drops its connection after 12 s and rejoins with its saved token to test reconnection.
import { io } from 'socket.io-client';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--url'));
const ROOM = (pos[0] || '').toUpperCase();
const COUNT = Math.max(1, Math.min(4, Number(pos[1] || 4)));
const SECONDS = Number(pos[2] || 60);
const URL = opt('--url', 'http://localhost:3000');
if (!/^[A-Z]{4}$/.test(ROOM)) {
  console.log('usage: node tools/sim-phones.js <ROOM> [phones=4] [seconds=60] [--url http://localhost:3000] [--no-ready]');
  process.exit(1);
}

const PROFILES = [
  { character: 'nova', kart: 'hoverblade', wheels: 'neon', color: 6, trail: 'electric', accessory: 'antenna', underglow: true },
  { character: 'gumdrop', kart: 'bubblepod', wheels: 'roller', color: 2, trail: 'hearts', accessory: 'duck', underglow: false },
  { character: 'torque', kart: 'monster', wheels: 'monster', color: 9, trail: 'smoke', accessory: 'horns', underglow: false },
  { character: 'yuki', kart: 'formula', wheels: 'slick', color: 4, trail: 'stars', accessory: 'spoiler', underglow: true },
];
const DRIVE = new Set(['race', 'countdown', 'paused', 'battle']);
const stats = [];

function phone(i) {
  const st = { i, name: `Bot${i + 1}`, slot: -1, token: null, phase: '?', sent: 0, statusMsgs: 0, events: {}, joins: 0, lastStatus: null };
  stats.push(st);
  let socket;
  let timer;
  const connect = () => {
    socket = io(URL, { transports: ['websocket'], forceNew: true, reconnection: true });
    socket.on('connect', () => {
      socket.emit('ctrl:join', { room: ROOM, token: st.token, name: st.name }, (res) => {
        if (!res.ok) { console.log(`[${st.name}] join failed: ${res.error}`); return; }
        st.joins++;
        st.slot = res.slot;
        st.token = res.token;
        st.phase = res.phase;
        console.log(`[${st.name}] ${res.rejoined ? 'REJOINED' : 'joined'} as P${res.slot + 1} (phase ${res.phase}, host ${res.hostConnected ? 'online' : 'offline'})`);
        if (!res.rejoined) {
          socket.emit('ctrl:profile', PROFILES[i]);
          if (!flag('--no-ready')) setTimeout(() => socket.emit('ctrl:ready', true), 600 + i * 300);
        }
      });
    });
    socket.on('phase', (p) => { if (p.phase !== st.phase) console.log(`[${st.name}] phase -> ${p.phase}`); st.phase = p.phase; });
    socket.on('status', (s) => { st.statusMsgs++; st.lastStatus = s; });
    socket.on('event', (e) => { st.events[e.type] = (st.events[e.type] || 0) + 1; });
    socket.on('kicked', () => console.log(`[${st.name}] kicked`));
    socket.on('disconnect', (r) => console.log(`[${st.name}] disconnected (${r})`));
    let t = 0;
    clearInterval(timer);
    timer = setInterval(() => {
      t += 0.05;
      if (!socket.connected || !DRIVE.has(st.phase)) return;
      // gentle weaving steer, full throttle, short drifts
      const steer = Math.round(Math.sin(t * (0.7 + i * 0.2)) * 60);
      const drift = Math.sin(t * 0.9 + i) > 0.85 ? 1 : 0;
      socket.emit('i', [steer, 100, 0, drift, 0]);
      st.sent++;
      if (Math.random() < 0.01) socket.emit('ctrl:btn', 'item');
      if (Math.random() < 0.002) socket.emit('ctrl:btn', 'horn');
    }, 50);
  };
  connect();
  if (i === 1) {
    setTimeout(() => { console.log(`[${st.name}] simulating network drop…`); socket.disconnect(); }, 12000);
    setTimeout(() => { console.log(`[${st.name}] reconnecting with saved token…`); connect(); }, 16000);
  }
  return () => { clearInterval(timer); socket.disconnect(); };
}

const stops = [];
for (let i = 0; i < COUNT; i++) stops.push(phone(i));
setTimeout(() => {
  console.log('\n--- summary ---');
  for (const s of stats) {
    const ls = s.lastStatus ? `pos ${s.lastStatus.pos}/${s.lastStatus.total} lap ${s.lastStatus.lap}/${s.lastStatus.laps}${s.lastStatus.finished ? ' finished' : ''}` : 'no status';
    console.log(`${s.name}: P${s.slot + 1} joins=${s.joins} phase=${s.phase} inputsSent=${s.sent} statusMsgs=${s.statusMsgs} ${ls} events=${JSON.stringify(s.events)}`);
  }
  stops.forEach((f) => f());
  setTimeout(() => process.exit(0), 300);
}, SECONDS * 1000);
