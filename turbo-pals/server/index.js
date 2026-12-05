// TURBO PALS — game + multiplayer server.
//
//   http://localhost:3000        -> the 3D game (open this on the computer)
//   https://<LAN-IP>:3443/play   -> the phone controller (opened by scanning the QR code)
//
// The computer runs the whole simulation. Phones only send inputs; the server relays
// them to the host with Socket.IO (WebSocket transport) and relays race status back.
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { loadOrCreateCert } from './certs.js';
import { RoomManager, sanitizeName, sanitizeProfile } from './rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HTTP_PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);

// ---------------------------------------------------------------- network
function lanAddresses() {
  const list = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) list.push({ name, address: a.address });
    }
  }
  const score = (ip) =>
    ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  list.sort((a, b) => score(a.address) - score(b.address));
  return list;
}
const ADDRS = lanAddresses();
const PREFERRED_IP = process.env.HOST_IP || ADDRS[0]?.address || '127.0.0.1';

// ---------------------------------------------------------------- web app
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache');
  next();
});
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three')));
app.use('/vendor/peerjs', express.static(path.join(ROOT, 'node_modules/peerjs/dist')));
app.use('/vendor/qrcode-generator', express.static(path.join(ROOT, 'node_modules/qrcode-generator/dist')));
app.use('/fonts/fredoka', express.static(path.join(ROOT, 'node_modules/@fontsource/fredoka')));
app.use('/fonts/bungee', express.static(path.join(ROOT, 'node_modules/@fontsource/bungee')));
app.get('/play', (req, res) => res.sendFile(path.join(ROOT, 'public/controller.html')));
// the controller uses relative asset paths, so keep it at /play (no trailing slash)
app.get('/play/', (req, res) => res.redirect(301, '/play' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')));
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));

app.get('/api/net', (req, res) => {
  res.json({
    addresses: ADDRS,
    preferred: PREFERRED_IP,
    httpPort: HTTP_PORT,
    httpsPort: HTTPS_PORT,
    httpsEnabled: !!httpsServer,
  });
});

// QR codes are rendered server-side as SVG. Only our own join URLs are encoded.
app.get('/api/qr', async (req, res) => {
  const url = String(req.query.url || '');
  if (!/^https?:\/\/[\w.\-:]+\/play\?room=[A-Z]{4}$/.test(url)) return res.status(400).send('bad url');
  const svg = await QRCode.toString(url, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#1b0f3bff', light: '#ffffffff' },
  });
  res.type('image/svg+xml').send(svg);
});

// ---------------------------------------------------------------- servers
const httpServer = http.createServer(app);
let httpsServer = null;
try {
  const cert = await loadOrCreateCert(path.join(ROOT, '.certs'), [
    '127.0.0.1',
    ...ADDRS.map((a) => a.address),
    ...(process.env.HOST_IP ? [process.env.HOST_IP] : []),
  ]);
  httpsServer = https.createServer(cert, app);
} catch (err) {
  console.warn('[https] could not create certificate, phones will use plain HTTP:', err.message);
}

const io = new Server({
  cors: { origin: true },
  pingInterval: 5000,
  pingTimeout: 8000,
  perMessageDeflate: false, // lower latency for tiny input packets
});
io.attach(httpServer);
if (httpsServer) io.attach(httpsServer);

// ---------------------------------------------------------------- rooms
const rooms = new RoomManager();

function lobbyUpdate(room) {
  if (room.hostSocket) io.to(room.hostSocket).emit('lobby', rooms.publicLobby(room));
  for (const p of room.players) {
    if (p && p.socketId) io.to(p.socketId).emit('you', { slot: p.slot, ready: p.ready, profile: p.profile, name: p.name, color: p.color });
  }
}

io.on('connection', (socket) => {
  let role = null;
  let room = null;
  let player = null;

  // ------------------------------------------------ host (the computer)
  socket.on('host:hello', (msg, ack) => {
    if (typeof ack !== 'function') return;
    role = 'host';
    room = (msg && msg.hostToken && rooms.findByHostToken(msg.hostToken)) || rooms.createRoom();
    if (room.hostSocket && room.hostSocket !== socket.id) io.sockets.sockets.get(room.hostSocket)?.disconnect(true);
    room.hostSocket = socket.id;
    room.hostLastSeen = Date.now();
    socket.join(`host:${room.code}`);
    ack({ room: room.code, hostToken: room.hostToken, lobby: rooms.publicLobby(room) });
    io.to(`room:${room.code}`).emit('host', { connected: true });
    io.to(`room:${room.code}`).emit('phase', { phase: room.phase, info: room.phaseInfo });
  });

  socket.on('host:phase', (msg) => {
    if (role !== 'host' || !msg) return;
    room.phase = String(msg.phase || 'menu');
    room.phaseInfo = msg.info && typeof msg.info === 'object' ? msg.info : {};
    io.to(`room:${room.code}`).emit('phase', { phase: room.phase, info: room.phaseInfo });
  });

  // Per-player race status (position, lap, item...) -> forwarded to each phone.
  socket.on('host:status', (list) => {
    if (role !== 'host' || !Array.isArray(list)) return;
    for (const s of list) {
      const p = room.players[s && s.slot];
      if (p && p.socketId) io.to(p.socketId).volatile.emit('status', s);
    }
  });

  // One-off events for a phone (vibration on hit, item pickup...)
  socket.on('host:event', (msg) => {
    if (role !== 'host' || !msg) return;
    const p = room.players[msg.slot];
    if (p && p.socketId) io.to(p.socketId).emit('event', msg);
  });

  socket.on('host:resetReady', () => {
    if (role !== 'host') return;
    for (const p of room.players) if (p) p.ready = false;
    lobbyUpdate(room);
  });

  socket.on('host:kick', (slot) => {
    if (role !== 'host') return;
    const p = room.players[slot];
    if (!p) return;
    if (p.socketId) {
      io.to(p.socketId).emit('kicked');
      io.sockets.sockets.get(p.socketId)?.leave(`room:${room.code}`);
    }
    room.players[slot] = null;
    lobbyUpdate(room);
  });

  // ------------------------------------------------ controller (phone)
  socket.on('ctrl:join', (msg, ack) => {
    if (typeof ack !== 'function') return;
    const r = rooms.get(msg && msg.room);
    if (!r) return ack({ ok: false, error: 'Room not found. Scan the QR code on the game screen again.' });
    const res = rooms.join(r, msg.token, msg.name);
    if (res.error) return ack({ ok: false, error: res.error });
    role = 'ctrl';
    room = r;
    player = res.player;
    // A phone that rejoins replaces its previous socket (e.g. after a network drop).
    if (player.socketId && player.socketId !== socket.id) io.sockets.sockets.get(player.socketId)?.disconnect(true);
    player.socketId = socket.id;
    player.connected = true;
    player.lastSeen = Date.now();
    if (msg.name && !res.rejoined) player.name = sanitizeName(msg.name) || player.name;
    socket.join(`room:${room.code}`);
    ack({
      ok: true,
      rejoined: res.rejoined,
      slot: player.slot,
      token: player.token,
      name: player.name,
      color: player.color,
      profile: player.profile,
      ready: player.ready,
      phase: room.phase,
      phaseInfo: room.phaseInfo,
      hostConnected: !!room.hostSocket,
    });
    lobbyUpdate(room);
    if (room.hostSocket) io.to(room.hostSocket).emit('player:connection', { slot: player.slot, connected: true, rejoined: res.rejoined });
  });

  // Compact input packet: [steer(-100..100), throttle(0..100), brake(0/1), drift(0/1), item(0/1), seq]
  socket.on('i', (arr) => {
    if (role !== 'ctrl' || !room.hostSocket || !Array.isArray(arr)) return;
    io.to(room.hostSocket).volatile.emit('i', [player.slot, arr[0] | 0, arr[1] | 0, arr[2] ? 1 : 0, arr[3] ? 1 : 0, arr[4] ? 1 : 0]);
  });

  // Discrete buttons: horn, camera, pause, item, menu navigation...
  socket.on('ctrl:btn', (b) => {
    if (role !== 'ctrl' || !room.hostSocket) return;
    io.to(room.hostSocket).emit('btn', { slot: player.slot, b: String(b).slice(0, 16) });
  });

  socket.on('ctrl:profile', (profile) => {
    if (role !== 'ctrl') return;
    player.profile = sanitizeProfile(profile, player.profile);
    if (profile && typeof profile.name === 'string') player.name = sanitizeName(profile.name) || player.name;
    lobbyUpdate(room);
  });

  socket.on('ctrl:ready', (ready) => {
    if (role !== 'ctrl') return;
    player.ready = !!ready;
    lobbyUpdate(room);
  });

  socket.on('ctrl:ping', (t, ack) => typeof ack === 'function' && ack(t));

  socket.on('disconnect', () => {
    if (!room) return;
    if (role === 'host' && room.hostSocket === socket.id) {
      room.hostSocket = null;
      room.hostLastSeen = Date.now();
      io.to(`room:${room.code}`).emit('host', { connected: false });
    }
    if (role === 'ctrl' && player && player.socketId === socket.id) {
      player.connected = false;
      player.socketId = null;
      player.lastSeen = Date.now();
      lobbyUpdate(room);
      if (room.hostSocket) io.to(room.hostSocket).emit('player:connection', { slot: player.slot, connected: false });
    }
  });
});

// ---------------------------------------------------------------- start
function listen(server, port, label) {
  return new Promise((resolve) => {
    server.once('error', (err) => {
      console.error(`[${label}] could not listen on port ${port}: ${err.message}`);
      resolve(false);
    });
    server.listen(port, '0.0.0.0', () => resolve(true));
  });
}

const okHttp = await listen(httpServer, HTTP_PORT, 'http');
if (!okHttp) process.exit(1);
const okHttps = httpsServer ? await listen(httpsServer, HTTPS_PORT, 'https') : false;
if (!okHttps) httpsServer = null;

const line = '─'.repeat(58);
console.log(`\n ${line}`);
console.log('   🏁  TURBO PALS — kart party server is running');
console.log(` ${line}`);
console.log(`   Game (open on this computer):  http://localhost:${HTTP_PORT}`);
if (httpsServer) console.log(`   Phone controllers (via QR):    https://${PREFERRED_IP}:${HTTPS_PORT}/play`);
console.log(`   Plain-HTTP controller (no tilt on most phones): http://${PREFERRED_IP}:${HTTP_PORT}/play`);
if (ADDRS.length > 1) console.log(`   Other network addresses: ${ADDRS.slice(1).map((a) => a.address).join(', ')}`);
console.log(` ${line}\n`);
