// Peer-to-peer multiplayer for the web version (GitHub Pages): no Node server needed.
//
// The game page (host) and each phone talk directly over WebRTC data channels. The free public
// PeerJS service is only used to introduce them (signalling); if a network blocks direct
// connections, PeerJS's TURN relay carries the (tiny) messages instead.
//
// Both classes mimic the small part of the Socket.IO API the game already uses
// (on / emit with ack / connected), so HostNet and the phone controller work unchanged.
// P2PHostSocket also does the lobby bookkeeping the Node server does in server/rooms.js.

const PREFIX = 'turbopals-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 4;
const SLOT_GRACE_MS = 3 * 60 * 1000;
const PLAYER_COLORS = ['#ff4d6d', '#3ec1ff', '#ffd23f', '#5cf08a'];
const DEFAULT_PROFILES = [
  { character: 'blaze', kart: 'comet', wheels: 'standard', color: 0, trail: 'flame', accessory: 'spoiler', underglow: true },
  { character: 'zuzu', kart: 'zipper', wheels: 'slick', color: 3, trail: 'stars', accessory: 'antenna', underglow: false },
  { character: 'rumbo', kart: 'brickboss', wheels: 'monster', color: 5, trail: 'smoke', accessory: 'horns', underglow: false },
  { character: 'volta', kart: 'hoverblade', wheels: 'neon', color: 8, trail: 'electric', accessory: 'flag', underglow: true },
];
const HEARTBEAT_MS = 1000;
const DEAD_MS = 6000; // no message for this long -> connection considered lost

let peerLib = null;
/** Load the PeerJS UMD bundle once (vendor/peerjs/peerjs.min.js next to index.html). */
export function loadPeer() {
  if (peerLib) return peerLib;
  peerLib = new Promise((resolve, reject) => {
    if (window.peerjs && window.peerjs.Peer) return resolve(window.peerjs.Peer);
    const s = document.createElement('script');
    s.src = new URL('../../vendor/peerjs/peerjs.min.js', import.meta.url).href;
    s.onload = () => (window.peerjs && window.peerjs.Peer ? resolve(window.peerjs.Peer) : reject(new Error('PeerJS failed to load')));
    s.onerror = () => { peerLib = null; reject(new Error('PeerJS failed to load')); };
    document.head.appendChild(s);
  });
  return peerLib;
}

const PEER_OPTS = { debug: 1 };

class Emitter {
  constructor() { this.handlers = {}; }
  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); return this; }
  fire(ev, ...args) { for (const fn of this.handlers[ev] || []) { try { fn(...args); } catch (e) { console.error(e); } } }
}

function randomToken() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomCode() {
  const a = new Uint8Array(4);
  crypto.getRandomValues(a);
  return [...a].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export function sanitizeName(name) {
  return String(name || '').replace(/[^\p{L}\p{N} _\-!?.]/gu, '').trim().slice(0, 12);
}

const PROFILE_KEYS = { character: 'string', kart: 'string', wheels: 'string', color: 'number', trail: 'string', accessory: 'string', underglow: 'boolean' };
export function sanitizeProfile(input, current) {
  const out = { ...current };
  if (!input || typeof input !== 'object') return out;
  for (const [k, t] of Object.entries(PROFILE_KEYS)) {
    if (typeof input[k] !== t) continue;
    if (t === 'string') out[k] = input[k].replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
    else if (t === 'number') out[k] = Math.max(0, Math.min(31, Math.floor(input[k])));
    else out[k] = input[k];
  }
  return out;
}

// ======================================================================== host (game screen)
export class P2PHostSocket extends Emitter {
  constructor() {
    super();
    this.connected = false;
    this.code = null;
    this.hostToken = null;
    this.phase = 'menu';
    this.phaseInfo = {};
    this.players = new Array(MAX_PLAYERS).fill(null);
    this.conns = new Set();
    this.error = null;
    this.start();
    setInterval(() => this.tick(), HEARTBEAT_MS);
  }

  async start(attempt = 0) {
    let Peer;
    try { Peer = await loadPeer(); } catch (e) { this.fail('Could not load the multiplayer library — check the internet connection.'); return; }
    // keep the same room code across reloads of this tab so phones can rejoin
    let code = null;
    try { code = sessionStorage.getItem('tp_p2pRoom'); } catch { /* ignore */ }
    const restored = !!code;
    if (!code) code = randomCode();
    if (this.peer) { try { this.peer.destroy(); } catch { /* ignore */ } }
    const peer = new Peer(PREFIX + code, PEER_OPTS);
    this.peer = peer;
    peer.on('open', () => {
      this.code = code;
      this.error = null;
      try { sessionStorage.setItem('tp_p2pRoom', code); } catch { /* ignore */ }
      if (!this.connected) { this.connected = true; this.fire('connect'); }
    });
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('disconnected', () => {
      // lost the signalling server (existing phone connections keep working); reconnect for new joins
      setTimeout(() => { if (!peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch { /* ignore */ } } }, 1500);
    });
    peer.on('error', (err) => {
      const type = err && err.type;
      if (type === 'unavailable-id') {
        // our own previous registration may still be alive for a few seconds after a reload
        if (restored && attempt < 6) { setTimeout(() => this.start(attempt + 1), 2000); return; }
        try { sessionStorage.removeItem('tp_p2pRoom'); } catch { /* ignore */ }
        setTimeout(() => this.start(0), 200);
        return;
      }
      if (type === 'peer-unavailable') return;
      if (type === 'browser-incompatible') { this.fail('This browser does not support WebRTC.'); return; }
      if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
        if (!this.connected) this.fail('Cannot reach the online multiplayer service — retrying…');
        setTimeout(() => { if (!this.connected) this.start(attempt + 1); }, 3000);
      }
      console.warn('[p2p]', type, err && err.message);
    });
  }

  fail(msg) {
    this.error = msg;
    this.fire('net-error', msg);
  }

  // -------------------------------------------------------------- HostNet -> "server"
  emit(ev, data, ack) {
    switch (ev) {
      case 'host:hello': {
        if (!this.hostToken) this.hostToken = randomToken();
        if (ack) ack({ room: this.code, hostToken: this.hostToken, lobby: this.publicLobby() });
        break;
      }
      case 'host:phase':
        if (!data) return;
        this.phase = String(data.phase || 'menu');
        this.phaseInfo = data.info && typeof data.info === 'object' ? data.info : {};
        this.broadcast('phase', { phase: this.phase, info: this.phaseInfo });
        break;
      case 'host:status':
        if (!Array.isArray(data)) return;
        for (const s of data) { const p = this.players[s && s.slot]; if (p) this.sendTo(p, 'status', s); }
        break;
      case 'host:event': {
        const p = data && this.players[data.slot];
        if (p) this.sendTo(p, 'event', data);
        break;
      }
      case 'host:resetReady':
        for (const p of this.players) if (p) p.ready = false;
        this.lobbyUpdate();
        break;
      case 'host:kick': {
        const p = this.players[data];
        if (!p) return;
        this.sendTo(p, 'kicked');
        const c = p.conn;
        this.players[data] = null;
        if (c) setTimeout(() => { try { c.close(); } catch { /* ignore */ } }, 300);
        this.lobbyUpdate();
        break;
      }
      default:
    }
  }

  // -------------------------------------------------------------- phones
  accept(conn) {
    const st = { conn, player: null, lastRx: performance.now() };
    conn.__st = st;
    conn.on('open', () => { this.conns.add(conn); st.lastRx = performance.now(); });
    conn.on('data', (m) => { st.lastRx = performance.now(); this.onMessage(st, m); });
    conn.on('close', () => this.dropConn(conn));
    conn.on('error', () => this.dropConn(conn));
  }

  dropConn(conn) {
    if (!this.conns.has(conn) && !conn.__st) return;
    this.conns.delete(conn);
    const st = conn.__st;
    if (!st) return;
    conn.__st = null;
    const p = st.player;
    if (p && p.conn === conn) {
      p.conn = null;
      p.connected = false;
      p.lastSeen = Date.now();
      this.lobbyUpdate();
      this.fire('player:connection', { slot: p.slot, connected: false });
    }
    try { conn.close(); } catch { /* ignore */ }
  }

  send(conn, ev, data, ackId) {
    if (!conn || !conn.open) return;
    try { conn.send(ackId !== undefined ? ['ack', ackId, data] : [ev, data]); } catch { /* ignore */ }
  }

  sendTo(p, ev, data) { if (p && p.conn) this.send(p.conn, ev, data); }

  broadcast(ev, data) { for (const p of this.players) if (p) this.sendTo(p, ev, data); }

  publicLobby() {
    return this.players.map((p) => (p ? { slot: p.slot, name: p.name, color: p.color, profile: p.profile, connected: p.connected, ready: p.ready } : null));
  }

  lobbyUpdate() {
    this.fire('lobby', this.publicLobby());
    for (const p of this.players) if (p) this.sendTo(p, 'you', { slot: p.slot, ready: p.ready, profile: p.profile, name: p.name, color: p.color });
  }

  onMessage(st, m) {
    if (!Array.isArray(m) || typeof m[0] !== 'string') return;
    const [ev, data, ackId] = m;
    const conn = st.conn;
    const reply = (res) => { if (typeof ackId === 'number') this.send(conn, 'ack', res, ackId); };
    const p = st.player;
    switch (ev) {
      case 'hb': return;
      case 'ctrl:ping': reply(data); return;
      case 'ctrl:join': {
        if (!data || String(data.room || '').toUpperCase() !== this.code) { reply({ ok: false, error: 'Room not found. Scan the QR code on the game screen again.' }); return; }
        let player = data.token ? this.players.find((x) => x && x.token === data.token) : null;
        const rejoined = !!player;
        if (!player) {
          const slot = this.players.findIndex((x) => x === null);
          if (slot < 0) { reply({ ok: false, error: 'Room is full (4 players max).' }); return; }
          player = { slot, token: randomToken(), name: sanitizeName(data.name) || `Player ${slot + 1}`, color: PLAYER_COLORS[slot], profile: { ...DEFAULT_PROFILES[slot] }, conn: null, connected: false, ready: false, lastSeen: Date.now() };
          this.players[slot] = player;
        }
        // a phone that rejoins replaces its previous connection
        if (player.conn && player.conn !== conn) { const old = player.conn; player.conn = null; if (old.__st) old.__st.player = null; try { old.close(); } catch { /* ignore */ } }
        if (st.player && st.player !== player) st.player = null;
        st.player = player;
        player.conn = conn;
        player.connected = true;
        player.lastSeen = Date.now();
        reply({ ok: true, rejoined, slot: player.slot, token: player.token, name: player.name, color: player.color, profile: player.profile, ready: player.ready, phase: this.phase, phaseInfo: this.phaseInfo, hostConnected: true });
        this.lobbyUpdate();
        this.fire('player:connection', { slot: player.slot, connected: true, rejoined });
        return;
      }
      default:
    }
    if (!p || p.conn !== conn) return; // not joined (or replaced by a newer connection)
    switch (ev) {
      case 'i':
        if (Array.isArray(data)) this.fire('i', [p.slot, data[0] | 0, data[1] | 0, data[2] ? 1 : 0, data[3] ? 1 : 0, data[4] ? 1 : 0]);
        break;
      case 'ctrl:btn': this.fire('btn', { slot: p.slot, b: String(data).slice(0, 16) }); break;
      case 'ctrl:profile':
        p.profile = sanitizeProfile(data, p.profile);
        if (data && typeof data.name === 'string') p.name = sanitizeName(data.name) || p.name;
        this.lobbyUpdate();
        break;
      case 'ctrl:ready': p.ready = !!data; this.lobbyUpdate(); break;
      default:
    }
  }

  tick() {
    const now = performance.now();
    for (const conn of [...this.conns]) {
      const st = conn.__st;
      if (!st) continue;
      if (now - st.lastRx > DEAD_MS) { this.dropConn(conn); continue; }
      this.send(conn, 'hb');
    }
    // free slots of phones that never came back
    let changed = false;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p && !p.connected && Date.now() - p.lastSeen > SLOT_GRACE_MS) { this.players[i] = null; changed = true; }
    }
    if (changed) this.lobbyUpdate();
  }
}

// ======================================================================== phone (controller)
export class P2PClientSocket extends Emitter {
  constructor(room) {
    super();
    this.room = String(room || '').toUpperCase();
    this.connected = false;
    this.conn = null;
    this.acks = new Map();
    this.seq = 0;
    this.lastRx = 0;
    this.retryT = null;
    this.init();
    setInterval(() => this.tick(), HEARTBEAT_MS);
  }

  async init() {
    let Peer;
    try { Peer = await loadPeer(); } catch { this.fire('connect_error'); setTimeout(() => this.init(), 3000); return; }
    const peer = new Peer(undefined, PEER_OPTS);
    this.peer = peer;
    peer.on('open', () => this.connect());
    peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch { /* ignore */ } } }, 1500));
    peer.on('error', (err) => {
      const type = err && err.type;
      if (type === 'peer-unavailable') { this.fire('connect_error'); this.retry(2500); return; }
      if (type === 'browser-incompatible') { this.fire('connect_error'); return; }
      if (!this.connected) { this.fire('connect_error'); this.retry(3000); }
      console.warn('[p2p]', type, err && err.message);
    });
  }

  retry(ms) {
    clearTimeout(this.retryT);
    this.retryT = setTimeout(() => {
      if (this.connected || !this.peer) return;
      if (this.peer.destroyed) { this.init(); return; }
      if (this.peer.disconnected) { try { this.peer.reconnect(); } catch { /* ignore */ } this.retry(ms); return; }
      this.connect();
    }, ms);
  }

  connect() {
    if (!this.room) return;
    if (this.pending) { try { this.pending.close(); } catch { /* ignore */ } }
    const conn = this.peer.connect(PREFIX + this.room, { reliable: true, serialization: 'json' });
    this.pending = conn;
    const timeout = setTimeout(() => { if (this.pending === conn) { this.pending = null; try { conn.close(); } catch { /* ignore */ } this.fire('connect_error'); this.retry(1000); } }, 12000);
    conn.on('open', () => {
      clearTimeout(timeout);
      if (this.pending !== conn) return;
      this.pending = null;
      this.conn = conn;
      this.connected = true;
      this.lastRx = performance.now();
      this.fire('connect');
    });
    conn.on('data', (m) => {
      if (conn !== this.conn) return;
      this.lastRx = performance.now();
      if (!Array.isArray(m)) return;
      if (m[0] === 'ack') { const fn = this.acks.get(m[1]); this.acks.delete(m[1]); if (fn) fn(m[2]); return; }
      if (m[0] === 'hb') return;
      this.fire(m[0], m[1]);
    });
    const lost = () => {
      clearTimeout(timeout);
      if (this.pending === conn) { this.pending = null; this.retry(1500); return; }
      if (conn !== this.conn) return;
      this.drop();
    };
    conn.on('close', lost);
    conn.on('error', lost);
  }

  drop() {
    const c = this.conn;
    this.conn = null;
    if (c) { try { c.close(); } catch { /* ignore */ } }
    if (this.connected) { this.connected = false; this.fire('disconnect'); }
    this.acks.clear();
    this.retry(1000);
  }

  emit(ev, data, ack) {
    if (!this.conn || !this.connected) return;
    const m = [ev, data];
    if (typeof ack === 'function') { const id = ++this.seq; this.acks.set(id, ack); m.push(id); }
    try { this.conn.send(m); } catch { /* ignore */ }
  }

  tick() {
    if (!this.connected) return;
    if (performance.now() - this.lastRx > DEAD_MS) { this.drop(); return; }
    try { this.conn.send(['hb']); } catch { /* ignore */ }
  }
}
