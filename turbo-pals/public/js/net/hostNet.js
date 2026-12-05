// Host side of the multiplayer link. The computer owns the simulation; phones only send input.
/* global io */

export class HostNet {
  constructor(input) {
    this.input = input;
    this.room = null;
    this.lobby = [null, null, null, null];
    this.phase = null;
    this.phaseInfo = {};
    this.listeners = { lobby: [], connection: [], status: [] };
    this.online = false;
    if (typeof io !== 'function') {
      console.warn('[net] socket.io client not available, local play only');
      return;
    }
    this.socket = io({ transports: ['websocket'], reconnection: true, reconnectionDelay: 500, reconnectionDelayMax: 3000 });
    this.socket.on('connect', () => this.hello());
    this.socket.on('disconnect', () => { this.online = false; this.fire('status', false); });
    this.socket.on('lobby', (l) => this.setLobby(l));
    this.socket.on('i', (arr) => this.input.phoneInput(arr));
    this.socket.on('btn', (m) => m && this.input.phoneButton(m.slot, m.b));
    this.socket.on('player:connection', (m) => {
      if (!m) return;
      this.input.setPhoneConnected(m.slot, m.connected);
      this.fire('connection', m);
    });
  }

  on(ev, fn) { this.listeners[ev].push(fn); }
  fire(ev, arg) { for (const fn of this.listeners[ev]) fn(arg); }

  hello() {
    let hostToken = null;
    try { hostToken = sessionStorage.getItem('tp_hostToken'); } catch { /* ignore */ }
    this.socket.emit('host:hello', { hostToken }, (res) => {
      if (!res) return;
      this.room = res.room;
      this.online = true;
      try { sessionStorage.setItem('tp_hostToken', res.hostToken); } catch { /* ignore */ }
      this.setLobby(res.lobby);
      // re-announce our phase so phones show the right screen after a host reload/reconnect
      if (this.phase) this.socket.emit('host:phase', { phase: this.phase, info: this.phaseInfo });
      this.fire('status', true);
    });
  }

  setLobby(l) {
    if (!Array.isArray(l)) return;
    this.lobby = l;
    for (let i = 0; i < 4; i++) this.input.setPhoneConnected(i, !!(l[i] && l[i].connected));
    this.fire('lobby', l);
  }

  players() { return this.lobby.filter(Boolean); }

  setPhase(phase, info = {}) {
    const key = phase + JSON.stringify(info);
    if (key === this._lastPhaseKey) return;
    this._lastPhaseKey = key;
    this.phase = phase;
    this.phaseInfo = info;
    if (this.socket && this.online) this.socket.emit('host:phase', { phase, info });
  }

  sendStatus(list) { if (this.socket && this.online) this.socket.emit('host:status', list); }
  event(slot, type, data = {}) { if (this.socket && this.online && slot !== undefined && slot !== null) this.socket.emit('host:event', { slot, type, ...data }); }
  resetReady() { if (this.socket && this.online) this.socket.emit('host:resetReady'); }
  kick(slot) { if (this.socket && this.online) this.socket.emit('host:kick', slot); }
}
