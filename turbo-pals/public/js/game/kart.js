// Kart entity: arcade physics (accel, grip, drift + mini-turbo, hops, ramps, tricks),
// surface effects, hit reactions and all per-kart visual effects.
import * as THREE from 'three';
import { buildKart } from '../models/kartModel.js';
import { getCharacter } from '../data/characters.js';
import { computeStats, getWheels } from '../data/karts.js';
import { glowMat } from '../models/builder.js';

const GRAVITY = 32;
export const DRIFT_LEVELS = [0.85, 1.75, 2.7];
const DRIFT_BOOST = [0, 0.55, 1.0, 1.5];
const DRIFT_COLORS = [['#9fb4ff'], ['#3ec1ff', '#bdf3ff'], ['#ffb020', '#ffe08a'], ['#ff4dd8', '#ffd1f7', '#9b5de5']];

const SURFACE = {
  road: { speed: 1, grip: 1 },
  offroad: { speed: 0.55, grip: 0.8, dust: '#8a7a6a' },
  grass: { speed: 0.55, grip: 0.8, dust: '#5a9a3a' },
  ash: { speed: 0.55, grip: 0.8, dust: '#4a3a34' },
  snow: { speed: 0.55, grip: 0.7, dust: '#ffffff' },
  dirt: { speed: 0.8, grip: 0.9, dust: '#a07a50' },
  ice: { speed: 1.02, grip: 0.16, dust: '#dff6ff' },
  mud: { speed: 0.42, grip: 0.7, dust: '#5a3b1f' },
  choco: { speed: 0.42, grip: 0.7, dust: '#4a2412' },
  water: { speed: 0.5, grip: 0.8, dust: '#8fd3ff' },
  oil: { speed: 0.9, grip: 0.2, dust: '#3a2a5a' },
  lava: { speed: 0.4, grip: 0.8, dust: '#ff7a1a' },
};

let shieldGeo = null, magnetGeo = null;

export class Kart {
  constructor({ id, profile, name, color, human = false, slot = -1, classMult = 1, aiSkill = 1 }) {
    this.id = id;
    this.profile = profile;
    this.name = name;
    this.color = color;
    this.human = human;
    this.slot = slot;
    this.character = getCharacter(profile.character);
    this.stats = computeStats(this.character, profile);
    const st = this.stats;
    this.maxSpeed = (24.5 + st.speed * 1.55) * classMult;
    this.accelRate = (9 + st.accel * 2.4) * Math.sqrt(classMult);
    this.turnRate = 1.55 + st.handling * 0.16;
    this.grip = 8 + st.handling * 0.8;
    this.mass = 0.8 + st.weight * 0.2;
    this.offroadResist = getWheels(profile.wheels).offroad || 0;
    this.aiSkill = aiSkill;
    this.rubber = 1;

    this.model = buildKart(profile);
    this.root = this.model.root;
    this.radius = 1.25;

    // physics state
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.grounded = true;
    this.groundY = 0;
    this.q = {};
    this.input = { steer: 0, throttle: 0, brake: 0, drift: false, item: false };
    this.prevDrift = false;
    this.prevItem = false;

    // effect timers
    this.boostT = 0; this.boostPower = 1;
    this.spinT = 0; this.spinTotal = 0;
    this.slowT = 0;
    this.shieldT = 0;
    this.ghostT = 0;
    this.magnetT = 0;
    this.invulnT = 0;
    this.hazardCooldown = 0;
    this.bolts = 0;

    // drift
    this.drifting = false;
    this.driftDir = 0;
    this.driftCharge = 0;
    this.driftLevel = 0;
    this.hopPending = false;
    this.hopDir = 0;

    // air / ramps
    this.fromRamp = false;
    this.trick = false;
    this.trickT = 0;
    this.airTime = 0;

    // race bookkeeping (managed by Race)
    this.lap = 0;
    this.progress = 0;
    this.raceDist = 0;
    this.nextCheckpoint = 1;
    this.finished = false;
    this.finishTime = 0;
    this.place = 0;
    this.item = null;
    this.itemRoll = 0;
    this.lastSafe = { x: 0, y: 0, z: 0, heading: 0, progress: 0 };
    this.wrongWayT = 0;
    this.route = 0;
    this.events = [];
    this.stuckT = 0;
    this.hearts = 3;
    this.hits = 0;
    this.out = false;
    this.respawnT = 0;

    // visual state
    this.visSpin = 0;
    this.squash = 0;
    this.squashV = 0;
    this.lean = 0;
    this.driftYaw = 0;
    this.trickAngle = 0;
    this.speedVis = 0;
    this.engineLoad = 0;
    this.emitAcc = 0;

    this.buildEffects();
  }

  buildEffects() {
    if (!shieldGeo) {
      shieldGeo = new THREE.SphereGeometry(2.3, 24, 16);
      magnetGeo = new THREE.TorusGeometry(2.2, 0.08, 6, 32);
    }
    this.shieldMesh = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({ color: '#7fd3ff', transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
    this.shieldMesh.position.y = 1.1;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);
    this.magnetRings = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const r = new THREE.Mesh(magnetGeo, glowMat('#ff3b6b', 0.8));
      r.rotation.x = Math.PI / 2;
      r.position.y = 0.6 + i * 0.9;
      this.magnetRings.add(r);
    }
    this.magnetRings.visible = false;
    this.root.add(this.magnetRings);
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }
  get forwardSpeed() {
    return this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);
  }

  place3(x, y, z, heading) {
    this.pos.set(x, y, z);
    this.heading = heading;
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.drifting = false;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, heading, 0);
  }

  emit(type, data) {
    this.events.push({ type, ...data });
  }

  /** Apply a hit. Returns true if it landed. */
  hit(kind = 'orb', strength = 1) {
    if (this.ghostT > 0 || this.invulnT > 0 || this.respawnT > 0) return false;
    if (this.shieldT > 0) {
      this.shieldT = 0;
      this.emit('shieldpop');
      this.invulnT = 0.5;
      return false;
    }
    const dur = kind === 'wave' ? 0.9 : kind === 'goo' ? 1.0 : kind === 'lava' ? 1.0 : 1.3;
    this.spinT = dur * strength;
    this.spinTotal = this.spinT;
    this.invulnT = dur + 0.8;
    this.endDrift(false);
    this.boostT = 0;
    const f = kind === 'wave' ? 0.5 : 0.25;
    this.vel.x *= f; this.vel.z *= f;
    if (this.grounded && kind !== 'goo') { this.vel.y = 6; this.grounded = false; }
    const lost = Math.min(this.bolts, 3);
    this.bolts -= lost;
    this.emit('hit', { kind, lost });
    return true;
  }

  giveBoost(t, power = 1) {
    this.boostT = Math.max(this.boostT, t);
    this.boostPower = Math.max(power, this.boostT > t ? this.boostPower : power);
    this.emit('boost', { t });
  }

  endDrift(release = true) {
    if (!this.drifting) return;
    this.drifting = false;
    if (release && this.driftLevel > 0) {
      this.giveBoost(DRIFT_BOOST[this.driftLevel], 1 + this.driftLevel * 0.04);
      this.emit('miniturbo', { level: this.driftLevel });
    }
    this.driftLevel = 0;
    this.driftCharge = 0;
  }

  respawn(track) {
    const p = track.pointAt(this.lastSafe.progress - 0.004, 0);
    this.place3(p.x, p.y + 2.5, p.z, p.heading);
    this.grounded = false;
    this.respawnT = 1.0;
    this.invulnT = 2.0;
    this.spinT = 0;
    this.emit('respawn');
  }

  /** One fixed physics step. */
  step(dt, track) {
    const inp = this.input;
    const frozen = this.out;
    // timers
    this.boostT = Math.max(0, this.boostT - dt);
    this.spinT = Math.max(0, this.spinT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.ghostT = Math.max(0, this.ghostT - dt);
    this.magnetT = Math.max(0, this.magnetT - dt);
    this.invulnT = Math.max(0, this.invulnT - dt);
    this.respawnT = Math.max(0, this.respawnT - dt);
    this.hazardCooldown = Math.max(0, this.hazardCooldown - dt);

    const stunned = this.spinT > 0 || frozen;
    let steer = stunned ? 0 : Math.max(-1, Math.min(1, inp.steer));
    const throttle = stunned ? 0 : Math.max(0, Math.min(1, inp.throttle));
    const brake = stunned ? 0 : inp.brake;
    const driftHeld = !stunned && inp.drift;
    const driftPressed = driftHeld && !this.prevDrift;
    this.prevDrift = driftHeld;

    // ---------------- heading
    let h = this.heading;
    const sinH = Math.sin(h), cosH = Math.cos(h);
    let vf = this.vel.x * sinH + this.vel.z * cosH;
    const absVf = Math.abs(vf);
    const q = this.q;
    const surf = SURFACE[q.surface] || SURFACE.road;

    if (this.grounded) {
      const speedFactor = Math.min(1, absVf / 9) * (1 - 0.22 * Math.min(1, absVf / this.maxSpeed));
      let yawRate;
      if (this.drifting) {
        const s = steer * this.driftDir; // -1 (wide) .. 1 (tight)
        yawRate = -this.driftDir * this.turnRate * (0.72 + 0.42 * s) * Math.min(1, absVf / 12);
      } else {
        yawRate = -steer * this.turnRate * speedFactor * Math.sign(vf || 1);
      }
      h += yawRate * dt;
    } else {
      h += -steer * this.turnRate * 0.3 * dt;
      if (this.hopPending && Math.abs(steer) > 0.25) this.hopDir = Math.sign(steer);
    }
    this.heading = h;

    // ---------------- drift / hop / trick input
    if (driftPressed) {
      if (this.grounded && absVf > 7) {
        this.vel.y = 4.8;
        this.grounded = false;
        this.hopPending = true;
        this.hopDir = Math.abs(steer) > 0.25 ? Math.sign(steer) : 0;
        this.emit('hop');
      } else if (!this.grounded && this.fromRamp && !this.trick) {
        this.trick = true;
        this.trickT = 0.5;
        this.emit('trick');
      }
    }
    if (this.drifting) {
      if (!driftHeld || absVf < 6 || this.spinT > 0) this.endDrift(driftHeld ? false : true);
      else {
        const into = Math.max(0, steer * this.driftDir);
        this.driftCharge += dt * (0.75 + 0.75 * into);
        const lvl = this.driftCharge > DRIFT_LEVELS[2] ? 3 : this.driftCharge > DRIFT_LEVELS[1] ? 2 : this.driftCharge > DRIFT_LEVELS[0] ? 1 : 0;
        if (lvl > this.driftLevel) this.emit('driftlevel', { level: lvl });
        this.driftLevel = lvl;
      }
    }

    // ---------------- engine (in the new heading frame)
    const fx = Math.sin(h), fz = Math.cos(h);
    const rx = -Math.cos(h), rz = Math.sin(h);
    vf = this.vel.x * fx + this.vel.z * fz;
    let vr = this.vel.x * rx + this.vel.z * rz;

    if (this.grounded) {
      let surfSpeed = surf.speed;
      if (surfSpeed < 1) surfSpeed = Math.min(1, surfSpeed + this.offroadResist);
      if (this.boostT > 0 && surfSpeed < 1) surfSpeed = Math.max(surfSpeed, 0.92);
      let target = this.maxSpeed * surfSpeed * (1 + this.bolts * 0.011) * this.rubber;
      if (this.boostT > 0) target *= 1.33 * this.boostPower;
      if (this.ghostT > 0) target *= 1.06;
      if (this.magnetT > 0) target *= 1.04;
      if (this.slowT > 0) target *= 0.55;
      if (this.spinT > 0) target *= 0.25;
      if (throttle > 0 && vf > -0.5) {
        if (vf < target) vf += this.accelRate * throttle * (1 - 0.6 * Math.max(0, vf) / target) * dt;
      }
      if (this.boostT > 0 && vf < target) vf += this.accelRate * 2.2 * dt;
      if (vf > target) vf -= (vf - target) * (surfSpeed < 0.9 ? 3.2 : 1.6) * dt;
      if (brake) {
        if (vf > 1) vf -= 32 * dt;
        else vf = Math.max(vf - this.accelRate * 0.6 * dt, -this.maxSpeed * 0.35);
      } else if (throttle > 0 && vf < 0) {
        vf = Math.min(0, vf + 30 * dt);
      }
      if (!throttle && !brake && this.boostT <= 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 5.5 * dt);
      // lateral grip
      const g = this.drifting ? 2.4 : this.grip * surf.grip * (this.spinT > 0 ? 0.3 : 1);
      vr *= Math.exp(-g * dt);
      if (this.drifting) vr += this.driftDir * -absVf * 0.018; // gentle outward slide
    }
    this.vel.x = fx * vf + rx * vr;
    this.vel.z = fz * vf + rz * vr;

    // ---------------- integrate
    const prevGround = this.groundY;
    const wasOnRamp = !!q.ramp;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    if (!this.grounded) {
      this.vel.y -= GRAVITY * dt;
      this.airTime += dt;
    }
    this.pos.y += this.vel.y * dt;

    track.query(this.pos.x, this.pos.y, this.pos.z, q, this.radius);
    this.groundY = q.y;

    // ground contact
    if (this.grounded) {
      const drop = q.y - this.pos.y; // positive if ground is above
      if (drop > -0.5 - absVf * dt * 0.4 && !(wasOnRamp && !q.ramp)) {
        // stay glued to ground (following slopes)
        this.vel.y = (q.y - prevGround) / dt;
        if (this.vel.y < -40) this.vel.y = -40;
        this.pos.y = q.y;
      } else {
        this.grounded = false;
        this.airTime = 0;
        if (wasOnRamp && !q.ramp) {
          // ramp launch
          this.vel.y = Math.max(this.vel.y, 0) + 4.5 + absVf * 0.08;
          this.fromRamp = true;
          this.emit('launch');
        }
      }
    } else if (this.pos.y <= q.y) {
      // landing
      const impact = -this.vel.y;
      this.pos.y = q.y;
      this.vel.y = 0;
      this.grounded = true;
      this.squashV -= Math.min(10, impact * 0.35);
      if (this.hopPending) {
        this.hopPending = false;
        if (driftHeld && this.hopDir !== 0 && absVf > 7 && !this.drifting) {
          this.drifting = true;
          this.driftDir = this.hopDir;
          this.driftCharge = 0;
          this.driftLevel = 0;
          this.emit('driftstart');
        }
      }
      if (this.trick) {
        this.giveBoost(0.75, 1.05);
        this.emit('trickland');
      }
      this.trick = false;
      this.fromRamp = false;
      if (impact > 8) this.emit('land', { impact });
    }

    // walls
    if (q.wall) {
      this.pos.x += q.wallNx * q.wallDepth;
      this.pos.z += q.wallNz * q.wallDepth;
      const vn = this.vel.x * q.wallNx + this.vel.z * q.wallNz;
      if (vn < 0) {
        this.vel.x -= 1.3 * vn * q.wallNx;
        this.vel.z -= 1.3 * vn * q.wallNz;
        this.vel.x *= 0.9;
        this.vel.z *= 0.9;
        if (-vn > 6) this.emit('wall', { v: -vn });
        if (-vn > 10) this.endDrift(false);
      }
    }

    // surfaces & hazards
    if (this.grounded) {
      if (q.boost) { if (this.boostT < 0.9) this.emit('boostpad'); this.giveBoost(1.1, 1.05); }
      if (q.surface === 'lava' && this.hazardCooldown <= 0 && this.ghostT <= 0) {
        this.hazardCooldown = 1.2;
        if (this.shieldT > 0) { this.shieldT = 0; this.emit('shieldpop'); }
        else {
          this.spinT = 0.8; this.spinTotal = 0.8;
          this.vel.x *= 0.45; this.vel.z *= 0.45;
          this.vel.y = 10; this.grounded = false;
          this.emit('burn');
        }
      }
      if (q.surface === 'oil' && this.hazardCooldown <= 0 && this.ghostT <= 0 && absVf > 12) {
        this.hazardCooldown = 1.5;
        this.spinT = 0.6; this.spinTotal = 0.6;
        this.emit('slip');
      }
      if (q.surface === 'water' && absVf > 8) this.emit('splash');
      // remember a safe spot (on the main track, on the road)
      if (q.onRoad && q.spline && q.spline.isMain && !q.ramp && !q.hazard) {
        this.lastSafe.progress = q.progress;
      }
    }

    // fell / lost
    if (q.lost || this.pos.y < q.y - 25) this.respawn(track);

    this.speedVis = Math.hypot(this.vel.x, this.vel.z);
  }

  /** Visual update (once per rendered frame). */
  updateVisual(dt, particles) {
    const m = this.model;
    this.root.position.copy(this.pos);
    // spin-out animation
    if (this.spinT > 0) this.visSpin += dt * 15 * (0.4 + this.spinT / Math.max(0.1, this.spinTotal));
    else {
      const target = Math.round(this.visSpin / (Math.PI * 2)) * Math.PI * 2;
      this.visSpin += (target - this.visSpin) * Math.min(1, dt * 10);
      if (Math.abs(target - this.visSpin) < 0.001) this.visSpin = 0;
    }
    // drift visual yaw
    const targetDriftYaw = this.drifting ? this.driftDir * -0.42 : 0;
    this.driftYaw += (targetDriftYaw - this.driftYaw) * Math.min(1, dt * 8);
    this.root.rotation.set(0, this.heading + this.visSpin + this.driftYaw, 0);

    // body lean / pitch / squash
    const steer = this.spinT > 0 ? 0 : this.input.steer;
    const lean = (this.drifting ? this.driftDir * 0.14 : steer * 0.07) * Math.min(1, this.speedVis / 15);
    this.lean += (lean - this.lean) * Math.min(1, dt * 8);
    const pitch = this.grounded ? -Math.atan2(this.vel.y, Math.max(6, this.speedVis)) * 0.8 : Math.max(-0.4, Math.min(0.4, -this.vel.y * 0.025));
    this.squashV += (-this.squash * 120 - this.squashV * 10) * dt;
    this.squash += this.squashV * dt;
    if (this.trick) this.trickAngle += dt * 14; else this.trickAngle *= Math.max(0, 1 - dt * 12);
    m.body.rotation.set(pitch, 0, this.lean + (this.trick ? Math.sin(this.trickAngle) * 0.4 : 0), 'YXZ');
    if (this.trick) m.body.rotation.y = this.trickAngle;
    else m.body.rotation.y = 0;
    const sq = Math.max(-0.35, Math.min(0.35, this.squash));
    m.body.scale.set(1 - sq * 0.4, 1 + sq, 1 - sq * 0.4);
    // boost bob
    m.body.position.y = this.grounded ? Math.sin(performance.now() * 0.03) * 0.025 * Math.min(1, this.speedVis / 20) : 0;

    // wheels
    const fwd = this.forwardSpeed;
    for (const w of m.wheels) {
      w.mesh.rotation.x += (fwd / w.r) * dt;
      if (w.front) w.pivot.rotation.y = -this.input.steer * 0.45;
    }
    // driver
    const head = m.character.userData.head;
    if (head) {
      head.rotation.y = -this.input.steer * 0.35 * (this.spinT > 0 ? 0 : 1);
      head.rotation.z = this.spinT > 0 ? Math.sin(performance.now() * 0.02) * 0.4 : 0;
    }
    // shadow follows ground
    m.shadow.position.y = this.groundY - this.pos.y + 0.05;
    m.shadow.material.opacity = Math.max(0.2, 1 - (this.pos.y - this.groundY) * 0.12);
    if (m.glow) {
      m.glow.position.y = m.shadow.position.y + 0.02;
      m.glow.material.opacity = 0.6 + Math.sin(performance.now() * 0.006) * 0.25;
    }
    // shields / magnet / ghost
    this.shieldMesh.visible = this.shieldT > 0;
    if (this.shieldT > 0) {
      const s = 1 + Math.sin(performance.now() * 0.01) * 0.04;
      this.shieldMesh.scale.setScalar(s);
      this.shieldMesh.material.opacity = this.shieldT < 1.5 ? 0.12 + 0.16 * Math.abs(Math.sin(performance.now() * 0.02)) : 0.28;
    }
    this.magnetRings.visible = this.magnetT > 0;
    if (this.magnetT > 0) {
      this.magnetRings.children.forEach((r, i) => { r.scale.setScalar(1 + ((performance.now() * 0.002 + i * 0.5) % 1) * 0.8); });
    }
    const ghost = this.ghostT > 0;
    if (ghost !== this._ghostVis) { m.setGhost(ghost); this._ghostVis = ghost; }

    // particles
    if (particles) this.emitParticles(dt, particles);
  }

  emitParticles(dt, P) {
    const m = this.model;
    const h = this.heading + this.driftYaw;
    const s = Math.sin(h), c = Math.cos(h);
    const toWorld = (lx, ly, lz, out) => {
      out.x = this.pos.x + lx * -c + lz * s;
      out.y = this.pos.y + ly;
      out.z = this.pos.z + lx * s + lz * c;
      return out;
    };
    const tmp = this._tmp || (this._tmp = { x: 0, y: 0, z: 0 });
    const back = { x: -s * 4, y: 1.5, z: -c * 4 };
    this.emitAcc += dt;
    const tick = this.emitAcc > 1 / 50;
    if (!tick) return;
    this.emitAcc = 0;
    // drift sparks
    if (this.drifting && this.grounded) {
      const cols = DRIFT_COLORS[this.driftLevel];
      for (const sx of [-0.85, 0.85]) {
        toWorld(sx, 0.25, -1.0, tmp);
        P.emit({ pos: tmp, vel: { x: back.x + (Math.random() - 0.5) * 6, y: 2.5, z: back.z + (Math.random() - 0.5) * 6 }, spread: 1.5, count: this.driftLevel > 0 ? 2 : 1, colors: cols, size: this.driftLevel > 0 ? 0.45 : 0.25, life: 0.3, gravity: 18 });
      }
    }
    // boost flames / trail
    if (this.boostT > 0 || this.speedVis > this.maxSpeed * 0.97) {
      const strong = this.boostT > 0;
      const tcol = this.model.trail.colors;
      for (const e of m.exhausts) {
        toWorld(e.x, e.y + m.body.position.y, e.z, tmp);
        P.emit({ pos: tmp, vel: { x: back.x * (strong ? 2 : 1), y: 0.5, z: back.z * (strong ? 2 : 1) }, spread: strong ? 1.2 : 0.5, count: strong ? 3 : 1, colors: tcol, size: strong ? 1.0 : 0.5, sizeEnd: 0.1, life: strong ? 0.35 : 0.25, drag: 3 });
      }
      if (strong && this.model.trail.id !== 'flame') {
        toWorld(0, 0.6, -1.6, tmp);
        P.emit({ pos: tmp, vel: { x: back.x * 0.2, y: 0.4, z: back.z * 0.2 }, spread: 0.6, count: 2, colors: tcol, size: 0.6, sizeEnd: 0.2, life: 0.7, drag: 2, jitter: 1.2 });
      }
    }
    // offroad dust / splashes
    const surf = SURFACE[this.q.surface];
    if (this.grounded && surf && surf.dust && this.speedVis > 6 && this.q.surface !== 'road') {
      toWorld(0, 0.3, -1.2, tmp);
      P.emit({ pos: tmp, vel: { x: back.x * 0.5, y: 2, z: back.z * 0.5 }, spread: 2, count: 2, colors: [surf.dust], size: 1.1, sizeEnd: 1.8, life: 0.6, gravity: 2, drag: 2, additive: false, alpha: 0.7 });
    }
    // brake smoke
    if (this.grounded && this.input.brake && this.forwardSpeed > 10) {
      toWorld(0, 0.3, -1.1, tmp);
      P.emit({ pos: tmp, vel: { x: 0, y: 1.5, z: 0 }, spread: 1.2, count: 1, colors: ['#dddddd'], size: 0.9, sizeEnd: 2, life: 0.6, additive: false, alpha: 0.5 });
    }
    // spin stars
    if (this.spinT > 0) {
      toWorld(0, 2.4, 0, tmp);
      P.emit({ pos: tmp, vel: { x: 0, y: 1, z: 0 }, spread: 2.5, count: 1, colors: ['#ffe14d', '#ffffff'], size: 0.5, life: 0.5 });
    }
    // ghost shimmer
    if (this.ghostT > 0) {
      toWorld(0, 1, 0, tmp);
      P.emit({ pos: tmp, vel: { x: 0, y: 1.5, z: 0 }, spread: 1, count: 1, colors: ['#d9ccff', '#ffffff'], size: 0.5, life: 0.6, jitter: 2.5 });
    }
  }
}
