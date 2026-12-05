// Room / lobby management for TURBO PALS.
// The computer running the game is the "host"; phones are "controllers".
// The server owns the lobby (slots, profiles, ready + connection state) so that
// both phones and the host can drop and reconnect without losing their place.
import crypto from 'node:crypto';

export const MAX_PLAYERS = 4;
const SLOT_GRACE_MS = 3 * 60 * 1000;     // a disconnected phone keeps its slot this long
const ROOM_IDLE_MS = 30 * 60 * 1000;     // rooms without host are cleaned up after this

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PLAYER_COLORS = ['#ff4d6d', '#3ec1ff', '#ffd23f', '#5cf08a'];

const DEFAULT_PROFILES = [
  { character: 'blaze', kart: 'comet', wheels: 'standard', color: 0, trail: 'flame', accessory: 'spoiler', underglow: true },
  { character: 'zuzu', kart: 'zipper', wheels: 'slick', color: 3, trail: 'stars', accessory: 'antenna', underglow: false },
  { character: 'rumbo', kart: 'brickboss', wheels: 'monster', color: 5, trail: 'smoke', accessory: 'horns', underglow: false },
  { character: 'volta', kart: 'hoverblade', wheels: 'neon', color: 8, trail: 'electric', accessory: 'flag', underglow: true },
];

function token() {
  return crypto.randomBytes(12).toString('base64url');
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    setInterval(() => this.sweep(), 10_000).unref();
  }

  newCode() {
    for (let i = 0; i < 1000; i++) {
      let c = '';
      for (let j = 0; j < 4; j++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
    throw new Error('no free room codes');
  }

  createRoom() {
    const room = {
      code: this.newCode(),
      hostToken: token(),
      hostSocket: null,
      hostLastSeen: Date.now(),
      phase: 'menu',
      phaseInfo: {},
      players: new Array(MAX_PLAYERS).fill(null),
    };
    this.rooms.set(room.code, room);
    return room;
  }

  get(code) {
    return this.rooms.get(String(code || '').toUpperCase());
  }

  findByHostToken(hostToken) {
    for (const r of this.rooms.values()) if (r.hostToken === hostToken) return r;
    return null;
  }

  /** Join or rejoin a room. Returns { player, rejoined } or { error }. */
  join(room, playerToken, name) {
    if (playerToken) {
      const existing = room.players.find((p) => p && p.token === playerToken);
      if (existing) return { player: existing, rejoined: true };
    }
    const slot = room.players.findIndex((p) => p === null);
    if (slot < 0) return { error: 'Room is full (4 players max).' };
    const player = {
      slot,
      token: token(),
      name: sanitizeName(name) || `Player ${slot + 1}`,
      color: PLAYER_COLORS[slot],
      profile: { ...DEFAULT_PROFILES[slot] },
      socketId: null,
      connected: false,
      ready: false,
      lastSeen: Date.now(),
    };
    room.players[slot] = player;
    return { player, rejoined: false };
  }

  publicLobby(room) {
    return room.players.map((p) =>
      p
        ? {
            slot: p.slot,
            name: p.name,
            color: p.color,
            profile: p.profile,
            connected: p.connected,
            ready: p.ready,
          }
        : null,
    );
  }

  sweep() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      for (let i = 0; i < room.players.length; i++) {
        const p = room.players[i];
        if (p && !p.connected && now - p.lastSeen > SLOT_GRACE_MS) room.players[i] = null;
      }
      if (!room.hostSocket && now - room.hostLastSeen > ROOM_IDLE_MS) this.rooms.delete(room.code);
    }
  }
}

export function sanitizeName(name) {
  return String(name || '')
    .replace(/[^\p{L}\p{N} _\-!?.]/gu, '')
    .trim()
    .slice(0, 12);
}

const PROFILE_KEYS = {
  character: 'string',
  kart: 'string',
  wheels: 'string',
  color: 'number',
  trail: 'string',
  accessory: 'string',
  underglow: 'boolean',
};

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
