// Unified input: keyboard + gamepads on the computer, and phone controllers (via HostNet).
// The race asks input.get(slot) for analog state and input.consume(slot) for button presses.
// Menu navigation actions (up/down/left/right/ok/back/pause) are forwarded to onMenu().

const KEY_MENU = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'ok', Space: 'ok', NumpadEnter: 'ok', Escape: 'back', Backspace: 'back',
};

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.kbSteer = 0;
    this.primarySlot = 0;     // keyboard / gamepad #1 also drive this slot
    this.phones = new Map();  // slot -> { steer, throttle, brake, drift, t }
    this.phoneConn = new Map();
    this.queues = new Map();  // slot -> [buttons]
    this.onMenu = null;       // (action, source) => void
    this.racing = false;      // true while a race wants driving keys
    this.pads = [];
    this.padPrev = new Map();
    this.lastPadMenu = 0;
    this.touch = { left: false, right: false, gas: false, brake: false, drift: false };

    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  keyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) {
      if (e.code === 'Escape') e.target.blur();
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    const first = !this.keys.has(e.code);
    this.keys.add(e.code);
    if (!first || e.repeat) {
      // allow held-arrow repeat in menus only
      if (!this.racing && KEY_MENU[e.code] && ['up', 'down', 'left', 'right'].includes(KEY_MENU[e.code])) this.onMenu?.(KEY_MENU[e.code], 'kb');
      return;
    }
    if (this.racing) {
      if (e.code === 'KeyE' || e.code === 'KeyX' || e.code === 'ControlLeft' || e.code === 'KeyQ') this.push(this.primarySlot, 'item');
      else if (e.code === 'KeyC') this.push(this.primarySlot, 'camera');
      else if (e.code === 'KeyH') this.push(this.primarySlot, 'horn');
      else if (e.code === 'Escape' || e.code === 'KeyP') this.onMenu?.('pause', 'kb');
      return;
    }
    if (KEY_MENU[e.code]) this.onMenu?.(KEY_MENU[e.code], 'kb');
  }

  push(slot, b) {
    if (!this.queues.has(slot)) this.queues.set(slot, []);
    const q = this.queues.get(slot);
    if (q.length < 8) q.push(b);
  }

  consume(slot) {
    const q = this.queues.get(slot);
    if (!q || !q.length) return EMPTY;
    const out = q.slice();
    q.length = 0;
    return out;
  }

  clearQueues() { this.queues.clear(); }

  // ------------------------------------------------ phones
  phoneInput(arr) {
    const [slot, steer, throttle, brake, drift] = arr;
    this.phones.set(slot, { steer: Math.max(-1, Math.min(1, steer / 100)), throttle: Math.max(0, Math.min(1, throttle / 100)), brake: !!brake, drift: !!drift, t: performance.now() });
  }

  phoneButton(slot, b) {
    if (['up', 'down', 'left', 'right', 'ok', 'back'].includes(b)) { this.onMenu?.(b, slot); return; }
    if (b === 'pause') { this.onMenu?.('pause', slot); return; }
    if (['item', 'horn', 'camera'].includes(b)) this.push(slot, b);
  }

  setPhoneConnected(slot, on) {
    this.phoneConn.set(slot, on);
    if (!on) this.phones.delete(slot);
  }

  connected(slot) { return !!this.phoneConn.get(slot); }

  // ------------------------------------------------ polling
  update(dt) {
    // keyboard steering is smoothed so taps are not too twitchy
    const l = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left;
    const r = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right;
    const target = (r ? 1 : 0) - (l ? 1 : 0);
    const rate = target === 0 ? 9 : Math.sign(target) !== Math.sign(this.kbSteer) ? 12 : 6;
    this.kbSteer += Math.max(-rate * dt, Math.min(rate * dt, target - this.kbSteer));
    this.pollPads();
  }

  pollPads() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    this.pads = [];
    for (const p of list) if (p && p.connected) this.pads.push(p);
    const p = this.pads[0];
    if (!p) return;
    const prev = this.padPrev.get(p.index) || [];
    const pressed = (i) => p.buttons[i] && p.buttons[i].pressed;
    const edge = (i) => pressed(i) && !prev[i];
    const now = performance.now();
    if (this.racing) {
      if (edge(3) || edge(4)) this.push(this.primarySlot, 'item'); // Y / LB
      if (edge(8)) this.push(this.primarySlot, 'camera');
      if (edge(11) || edge(10)) this.push(this.primarySlot, 'horn');
      if (edge(9)) this.onMenu?.('pause', 'pad');
    } else {
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      let dir = null;
      if (pressed(12) || ay < -0.6) dir = 'up';
      else if (pressed(13) || ay > 0.6) dir = 'down';
      else if (pressed(14) || ax < -0.6) dir = 'left';
      else if (pressed(15) || ax > 0.6) dir = 'right';
      if (dir && now - this.lastPadMenu > 180) { this.lastPadMenu = now; this.onMenu?.(dir, 'pad'); }
      if (!dir) this.lastPadMenu = 0;
      if (edge(0) || edge(9)) this.onMenu?.('ok', 'pad');
      if (edge(1)) this.onMenu?.('back', 'pad');
    }
    this.padPrev.set(p.index, p.buttons.map((b) => b.pressed));
  }

  /** On-screen touch buttons (single player on phones/tablets). */
  bindTouch(root) {
    const hold = (el, on) => {
      const key = el.dataset.touch;
      const ids = new Set();
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        ids.add(e.pointerId);
        this.touch[key] = true;
        el.classList.add('on');
        if (on) on();
      });
      const up = (e) => {
        if (!ids.delete(e.pointerId) || ids.size) return;
        this.touch[key] = false;
        el.classList.remove('on');
      };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up);
    };
    root.querySelectorAll('[data-touch]').forEach((el) => hold(el));
    root.querySelectorAll('[data-tbtn]').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const b = el.dataset.tbtn;
        if (b === 'pause') this.onMenu?.('pause', 'touch');
        else this.push(this.primarySlot, b);
        el.classList.add('on');
        setTimeout(() => el.classList.remove('on'), 120);
      });
    });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  releaseTouch() { for (const k in this.touch) this.touch[k] = false; }

  /** Analog state for a racer slot. Keyboard and first gamepad are merged into the primary slot. */
  get(slot) {
    const out = { steer: 0, throttle: 0, brake: false, drift: false };
    const ph = this.phones.get(slot);
    if (ph && this.connected(slot)) {
      out.steer = ph.steer; out.throttle = ph.throttle; out.brake = ph.brake; out.drift = ph.drift;
    }
    if (slot === this.primarySlot) {
      const k = this.keys;
      if (Math.abs(this.kbSteer) > Math.abs(out.steer)) out.steer = this.kbSteer;
      if (k.has('KeyW') || k.has('ArrowUp')) out.throttle = 1;
      if (k.has('KeyS') || k.has('ArrowDown')) out.brake = true;
      if (k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight')) out.drift = true;
      const t = this.touch;
      if (t.gas) out.throttle = 1;
      if (t.brake) out.brake = true;
      if (t.drift) out.drift = true;
      const p = this.pads[0];
      if (p) {
        const ax = p.axes[0] || 0;
        if (Math.abs(ax) > 0.12 && Math.abs(ax) > Math.abs(out.steer)) out.steer = Math.sign(ax) * (Math.abs(ax) - 0.12) / 0.88;
        if (p.buttons[14]?.pressed) out.steer = -1;
        if (p.buttons[15]?.pressed) out.steer = 1;
        const rt = p.buttons[7] ? p.buttons[7].value : 0;
        if (p.buttons[0]?.pressed || rt > 0.2) out.throttle = Math.max(out.throttle, p.buttons[0]?.pressed ? 1 : rt);
        if (p.buttons[1]?.pressed || (p.buttons[6] && p.buttons[6].value > 0.3)) out.brake = true;
        if (p.buttons[5]?.pressed || p.buttons[2]?.pressed) out.drift = true;
      }
    }
    return out;
  }
}

const EMPTY = [];
