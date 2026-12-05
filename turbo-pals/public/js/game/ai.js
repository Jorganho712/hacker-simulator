// AI drivers for racing and battle. Also used as auto-pilot for disconnected phones
// and for karts that already crossed the finish line.
const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export class AIDriver {
  constructor(kart, race, skill = 0.8) {
    this.kart = kart;
    this.race = race;
    this.skill = skill;
    this.lane = (Math.random() - 0.5) * 8;
    this.laneTarget = this.lane;
    this.laneTimer = 0;
    this.itemTimer = 1 + Math.random() * 2;
    this.driftHold = 0;
    this.reverseT = 0;
    this.stuckT = 0;
    this.shortcutDecided = new Set();
    this.p = {};
    this.p2 = {};
    this.wanderT = 0;
    this.battleTarget = null;
  }

  update(dt) {
    const k = this.kart;
    if (this.race.isBattle) return this.updateBattle(dt);
    const race = this.race;
    const track = race.track;
    const inp = k.input;
    const speed = k.speed;
    const prog = k.progress;

    // ---------------- route choice (shortcuts)
    for (const sp of track.splines.slice(1)) {
      const from = sp.from % 1;
      const dist = (from - prog + 1) % 1;
      if (dist < 0.035 && dist > 0.002 && !this.shortcutDecided.has(sp.id)) {
        this.shortcutDecided.add(sp.id);
        const want = sp.surface === 'dirt' ? (k.item === 'turbo' || k.boostT > 0 ? 0.9 : 0.25) : 0.55;
        if (Math.random() < want * this.skill) k.route = sp.id;
      }
      if (k.route === sp.id) {
        let tt = prog;
        if (tt < sp.from - 0.5) tt += 1;
        if (tt > sp.to - 0.004 || tt < sp.from - 0.05) { k.route = 0; }
      }
      if (dist > 0.5) this.shortcutDecided.delete(sp.id);
    }

    // ---------------- lane wander + avoidance
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = 1.5 + Math.random() * 3;
      this.laneTarget = (Math.random() - 0.5) * 9;
    }
    const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
    const rx = -Math.cos(k.heading), rz = Math.sin(k.heading);
    let avoid = 0;
    const consider = (x, z, r, weight) => {
      const dx = x - k.pos.x, dz = z - k.pos.z;
      const ahead = dx * fx + dz * fz;
      if (ahead < 1 || ahead > 26) return;
      const side = dx * rx + dz * rz;
      if (Math.abs(side) < r + 3) avoid += (side > 0 ? -1 : 1) * weight * (1 - ahead / 26);
    };
    for (const o of track.obstacles) consider(o.x, o.z, o.r, 3.2);
    for (const t of race.items.traps) consider(t.x, t.z, t.r, 2);
    for (const o of race.karts) if (o !== k && !o.out) consider(o.pos.x, o.pos.z, 1.2, 0.6);
    const W = (k.q.halfW || 9) - 2;
    this.lane += (this.laneTarget + avoid * 4 - this.lane) * Math.min(1, dt * 3);
    this.lane = Math.max(-W, Math.min(W, this.lane));

    // ---------------- steering toward look-ahead point
    const look = 9 + speed * 0.5;
    const tgt = track.routePoint(k.route, (prog + look / track.length) % 1, this.lane, this.p);
    const dx = tgt.x - k.pos.x, dz = tgt.z - k.pos.z;
    const desired = Math.atan2(dx, dz);
    const diff = wrap(desired - k.heading);
    let steer = Math.max(-1, Math.min(1, -diff * 2.4));

    // curvature ahead (for braking + drifting)
    const far = track.routePoint(k.route, (prog + (look + 28) / track.length) % 1, 0, this.p2);
    const curve = wrap(Math.atan2(far.x - tgt.x, far.z - tgt.z) - Math.atan2(tgt.tx, tgt.tz));
    let throttle = 1, brake = 0;
    if (Math.abs(diff) > 0.75 && speed > 16) throttle = 0.4;
    if (Math.abs(diff) > 1.3 && speed > 12) { throttle = 0; brake = 1; }

    // drifting through long corners
    let drift = false;
    if (this.skill > 0.5 && speed > 17 && Math.abs(curve) > 0.45 && k.grounded) this.driftHold = Math.max(this.driftHold, 0.9 + Math.abs(curve));
    this.driftHold -= dt;
    if (this.driftHold > 0) {
      drift = true;
      if (!k.drifting && k.grounded && Math.abs(steer) < 0.3) steer = Math.sign(-curve) * 0.6; // commit into the turn
      if (k.drifting && k.driftLevel >= (this.skill > 0.85 ? 2 : 1) && Math.abs(curve) < 0.3) { drift = false; this.driftHold = 0; }
      if (k.drifting && Math.sign(-curve) !== k.driftDir && Math.abs(curve) > 0.2) { drift = false; this.driftHold = 0; }
    }
    // tricks off ramps
    if (!k.grounded && k.fromRamp && !k.trick && Math.random() < this.skill * 0.15) drift = !k.prevDrift;

    // ---------------- stuck / reverse recovery
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      throttle = 0; brake = 1; steer = -steer;
    } else if (speed < 2.5 && k.grounded && this.race.phase === 'race') {
      this.stuckT += dt;
      if (this.stuckT > 1.4) { this.reverseT = 0.9; this.stuckT = 0; this.stuckCount = (this.stuckCount || 0) + 1; }
      if (this.stuckCount > 3) { k.respawn(track); this.stuckCount = 0; }
    } else { this.stuckT = 0; if (speed > 10) this.stuckCount = 0; }

    inp.steer = steer;
    inp.throttle = throttle;
    inp.brake = brake;
    inp.drift = drift;

    // ---------------- items
    this.itemTimer -= dt;
    if (k.item && k.itemRoll <= 0 && this.itemTimer <= 0) {
      if (this.shouldUse(k)) {
        race.items.use(k);
        this.itemTimer = 1 + Math.random() * 2.5;
      } else this.itemTimer = 0.4;
    }
  }

  shouldUse(k) {
    const race = this.race;
    const behind = race.karts.some((o) => o !== k && !o.out && o.raceDist < k.raceDist && (k.raceDist - o.raceDist) * race.track.length < 18);
    const aheadClose = race.karts.some((o) => o !== k && !o.out && o.raceDist > k.raceDist && (o.raceDist - k.raceDist) * race.track.length < 60);
    const near = race.karts.some((o) => o !== k && !o.out && o.pos.distanceTo(k.pos) < 11);
    switch (k.item) {
      case 'turbo': return k.q.onRoad || k.route > 0 || Math.random() < 0.3;
      case 'shield': return behind || Math.random() < 0.25;
      case 'goo': return behind || Math.random() < 0.15;
      case 'wave': return near || Math.random() < 0.1;
      case 'orb': return aheadClose || Math.random() < 0.2;
      case 'magnet': return true;
      case 'ghost': return Math.random() < 0.35;
      default: return true;
    }
  }

  updateBattle(dt) {
    const k = this.kart;
    const race = this.race;
    const inp = k.input;
    if (k.out) { inp.throttle = 0; inp.steer = 0; inp.drift = false; return; }
    const R = race.track.R;
    // choose target
    this.wanderT -= dt;
    if (!this.battleTarget || this.battleTarget.out || this.wanderT <= 0) {
      this.wanderT = 3 + Math.random() * 3;
      let best = null, bd = Infinity;
      for (const o of race.karts) {
        if (o === k || o.out) continue;
        const d = o.pos.distanceTo(k.pos) * (0.7 + Math.random() * 0.6);
        if (d < bd) { bd = d; best = o; }
      }
      this.battleTarget = best;
    }
    let tx, tz;
    if (!k.item && k.itemRoll <= 0) {
      // go grab an item box
      let best = null, bd = Infinity;
      for (const b of race.items.boxes) {
        if (b.t > 0) continue;
        const d = Math.hypot(b.x - k.pos.x, b.z - k.pos.z);
        if (d < bd) { bd = d; best = b; }
      }
      if (best) { tx = best.x; tz = best.z; }
    }
    if (tx === undefined && this.battleTarget) {
      const t = this.battleTarget;
      tx = t.pos.x + t.vel.x * 0.4; tz = t.pos.z + t.vel.z * 0.4;
    }
    if (tx === undefined) { tx = 0; tz = 0; }
    // stay away from the walls
    const r = Math.hypot(k.pos.x, k.pos.z);
    if (r > R - 14) { tx = tx * 0.3; tz = tz * 0.3; }
    // avoid pillars
    const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
    let avoid = 0;
    for (const o of race.track.obstacles) {
      const dx = o.x - k.pos.x, dz = o.z - k.pos.z;
      const ahead = dx * fx + dz * fz;
      if (ahead < 0 || ahead > 14) continue;
      const side = dx * -Math.cos(k.heading) + dz * Math.sin(k.heading);
      if (Math.abs(side) < 3.5) avoid += side > 0 ? 0.8 : -0.8;
    }
    const desired = Math.atan2(tx - k.pos.x, tz - k.pos.z);
    const diff = wrap(desired - k.heading);
    let steer = Math.max(-1, Math.min(1, -diff * 2.2 + avoid));
    let throttle = 1, brake = 0;
    if (this.reverseT > 0) { this.reverseT -= dt; throttle = 0; brake = 1; steer = -steer; }
    else if (k.speed < 2 && race.phase === 'race') {
      this.stuckT += dt;
      if (this.stuckT > 1.2) { this.reverseT = 1; this.stuckT = 0; }
    } else this.stuckT = 0;
    inp.steer = steer;
    inp.throttle = throttle;
    inp.brake = brake;
    inp.drift = Math.abs(diff) > 1.2 && k.speed > 15;

    this.itemTimer -= dt;
    if (k.item && k.itemRoll <= 0 && this.itemTimer <= 0) {
      const t = this.battleTarget;
      let use = false;
      if (t) {
        const dx = t.pos.x - k.pos.x, dz = t.pos.z - k.pos.z;
        const d = Math.hypot(dx, dz);
        const facing = (dx * fx + dz * fz) / (d || 1);
        if (k.item === 'orb') use = d < 60 && facing > 0.7;
        else if (k.item === 'wave') use = d < 12;
        else if (k.item === 'goo') use = facing < -0.3 && d < 25;
        else use = true;
      }
      if (use || Math.random() < 0.05) { race.items.use(k); this.itemTimer = 0.8 + Math.random() * 1.5; }
      else this.itemTimer = 0.25;
    }
  }
}
