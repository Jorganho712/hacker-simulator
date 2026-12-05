// A race / battle / time-trial / attract session: builds the world, runs fixed-step
// physics, AI, items, lap + position logic, and routes events to audio, HUD and phones.
import * as THREE from 'three';
import { Circuit } from '../track/circuit.js';
import { Arena } from '../track/arena.js';
import { TRACK_BY_ID, ARENA } from '../data/tracks.js';
import { CHARACTERS } from '../data/characters.js';
import { KARTS, WHEELS, TRAILS, ACCESSORIES, PAINTS } from '../data/karts.js';
import { Kart } from './kart.js';
import { AIDriver } from './ai.js';
import { ItemSystem } from './items.js';
import { ChaseCam, CinemaCam } from './camera.js';
import { Particles } from '../engine/particles.js';
import { Renderer } from '../engine/renderer.js';
import { textTexture } from '../engine/textures.js';
import { Hud } from '../ui/hud.js';

const STEP = 1 / 60;
const SECTORS = 12;
const AI_NAMES = ['Blaze', 'Pipsqueak', 'Rumbo', 'Nova', 'Gumdrop', 'Yuki', 'Volta', 'Captain Kelp', 'Zuzu', 'Bramble', 'Torque', 'Duchess'];
const DIFFICULTY = { easy: { skill: 0.45, speed: 0.9 }, normal: { skill: 0.75, speed: 0.97 }, hard: { skill: 1.0, speed: 1.02 } };

export function randomProfile(charId, rand = Math.random) {
  const ch = CHARACTERS.find((c) => c.id === charId);
  const paint = PAINTS.findIndex((p) => p.hex.toLowerCase() === ch.colors.body.toLowerCase());
  return {
    character: charId,
    kart: KARTS[Math.floor(rand() * KARTS.length)].id,
    wheels: WHEELS[Math.floor(rand() * WHEELS.length)].id,
    color: paint >= 0 ? paint : Math.floor(rand() * PAINTS.length),
    trail: TRAILS[Math.floor(rand() * TRAILS.length)].id,
    accessory: ACCESSORIES[Math.floor(rand() * ACCESSORIES.length)].id,
    underglow: rand() < 0.4,
  };
}

export class Race {
  constructor(app, opts) {
    this.app = app;
    this.opts = opts;
    this.mode = opts.mode; // race | timetrial | battle | attract
    this.isBattle = opts.mode === 'battle';
    this.isAttract = opts.mode === 'attract';
    this.laps = opts.laps || 3;
    this.audio = app.audio;
    this.scene = new THREE.Scene();
    this.phase = 'loading';
    this.time = 0;
    this.raceTime = 0;
    this.acc = 0;
    this.finishOrder = [];
    this.eliminated = [];
    this.statusTimer = 0;
    this.endTimer = -1;
    this.humanDeadline = -1;
    this.paused = false;
    this.battleTime = 150;
    this.lapTimes = new Map();
  }

  // ---------------------------------------------------------------- setup
  load() {
    const o = this.opts;
    this.track = this.isBattle ? new Arena(ARENA) : new Circuit(TRACK_BY_ID[o.trackId]);
    this.trackDef = this.isBattle ? ARENA : TRACK_BY_ID[o.trackId];
    this.scene.add(this.track.group);
    this.scene.fog = this.track.fog;
    this.scene.background = new THREE.Color(this.track.theme.sky[1]);

    this.particles = new Particles(this.app.settings.quality === 'low' ? 2500 : 6000);
    this.particles.density = this.app.settings.quality === 'low' ? 0.5 : 1;
    this.scene.add(this.particles.group);

    // karts
    const diff = DIFFICULTY[o.difficulty || 'normal'];
    const classMult = o.speedClass || 1;
    this.karts = [];
    this.humans = [];
    const humans = this.isAttract ? [] : o.humans;
    humans.forEach((h, i) => {
      const k = new Kart({ id: i, profile: h.profile, name: h.name, color: h.color, human: true, slot: h.slot, classMult });
      k.humanIndex = i;
      k.phone = !!h.phone;
      this.karts.push(k);
      this.humans.push(k);
    });
    let total = this.mode === 'timetrial' ? this.humans.length : Math.max(this.humans.length, o.racers || 8);
    if (this.isAttract) total = 7;
    const used = new Set(humans.map((h) => h.profile.character));
    const pool = CHARACTERS.map((c) => c.id).filter((id) => !used.has(id)).sort(() => Math.random() - 0.5);
    // a fixed AI roster (Grand Prix) keeps the same rivals across every race of a cup
    if (o.aiRoster && !this.isAttract) total = this.humans.length + o.aiRoster.length;
    for (let i = this.karts.length; i < total; i++) {
      const fixed = o.aiRoster && !this.isAttract ? o.aiRoster[i - this.humans.length] : null;
      const cid = fixed ? fixed.character : pool[(i - this.humans.length) % pool.length];
      const ch = CHARACTERS.find((c) => c.id === cid);
      const skill = diff.skill * (0.85 + Math.random() * 0.3);
      const k = new Kart({ id: i, profile: fixed ? fixed.profile : randomProfile(cid), name: ch.name, color: ch.colors.body, human: false, classMult: classMult * diff.speed * (0.97 + Math.random() * 0.05), aiSkill: skill });
      this.karts.push(k);
    }
    // the humans start at the back of the grid (classic party-racer style)
    const order = this.isBattle ? this.karts : [...this.karts.filter((k) => !k.human), ...this.humans];
    const grid = this.track.startGrid(order.length);
    order.forEach((k, i) => {
      const g = grid[i];
      k.place3(g.x, g.y, g.z, g.heading);
      this.track.query(g.x, g.y + 1, g.z, k.q, k.radius);
      k.groundY = k.q.y;
      k.pos.y = k.q.y;
      k.progress = this.isBattle ? 0 : k.q.progress;
      k.lap = 0;
      k.nextCheckpoint = 0;
      k.lastSafe.progress = k.progress;
      k.raceDist = k.progress - 1;
      this.scene.add(k.root);
    });
    this.drivers = new Map();
    for (const k of this.karts) this.drivers.set(k, new AIDriver(k, this, k.human ? 0.85 : k.aiSkill));

    this.items = new ItemSystem(this);
    this.scene.add(this.items.group);

    if (this.mode === 'timetrial') {
      const k = this.humans[0];
      k.item = 'turbo';
      k.turboStack = 3;
      this.ghostRec = [];
      this.loadGhost();
    }

    // cameras
    if (this.isAttract) {
      this.cine = new CinemaCam();
      this.views = [{ camera: this.cine.camera, rect: { x: 0, y: 0, w: 1, h: 1 } }];
    } else {
      const rects = Renderer.layout(this.humans.length);
      this.cams = this.humans.map((k, i) => {
        const c = new ChaseCam();
        c.camera.layers.enableAll();
        c.camera.layers.disable(1 + i);
        c.mode = this.app.settings.camMode || 0;
        return c;
      });
      this.views = this.humans.map((k, i) => ({
        camera: this.cams[i].camera,
        rect: rects[i],
        before: () => { if (!this.sharedShadow) this.track.lights.follow(k.pos); },
      }));
      this.shadowCenter = new THREE.Vector3();
      // name tags for split screen
      if (this.humans.length > 1) {
        this.humans.forEach((k, i) => {
          const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(`P${k.slot + 1}`, { color: '#ffffff', bg: k.color, w: 128, h: 64, size: 44 }), depthTest: false, transparent: true }));
          tag.scale.set(1.8, 0.9, 1);
          tag.position.y = 3.4;
          tag.layers.set(1 + i);
          tag.renderOrder = 50;
          k.root.add(tag);
        });
      }
      this.hud = new Hud(this.app.dom.hud, this, rects);
    }

    // engines
    this.engines = this.humans.map((k) => this.audio.createEngine(0.85 + (k.character.voice - 1) * 0.15));

    // ambient particles
    this.ambient = this.track.ambient;
    this.order = [...this.karts];
    this.updateOrder();
    this.phase = this.isAttract ? 'race' : 'intro';
    this.introT = 0;
    if (this.cams) this.cams.forEach((c, i) => { c.state = 'intro'; c.t = 0; c.update(0.016, this.humans[i], this.track); });
    this.audio.playMusic(this.trackDef.theme.music);
    if (this.hud) this.hud.showTitle(this.isBattle ? 'BATTLE ARENA' : this.trackDef.name, this.isBattle ? 'Pop everyone else\'s hearts!' : this.mode === 'timetrial' ? 'Time Trial — beat your best!' : `${this.laps} laps · ${this.karts.length} racers`);
    this.app.net.setPhase(this.isAttract ? 'menu' : 'countdown');
  }

  // ---------------------------------------------------------------- loop
  update(dt) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    if (this.paused) return;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 5) {
      this.fixedStep(STEP);
      this.acc -= STEP;
      steps++;
    }
    if (steps >= 5) this.acc = 0;

    this.track.update(dt);
    this.items.update(dt);
    for (const k of this.karts) k.updateVisual(dt, this.particles);
    this.ghostUpdate(dt);
    this.processEvents();
    this.ambientParticles(dt);
    this.particles.update(dt);

    // cameras
    if (this.cine) this.cine.update(dt, this.karts, this.track);
    if (this.cams) this.cams.forEach((c, i) => c.update(dt, this.humans[i], this.track));

    // engines
    this.humans.forEach((k, i) => {
      const e = this.engines[i];
      if (e) e.setState(k.speed, k.boostT > 0, (this.phase === 'race' || this.phase === 'countdown' || this.phase === 'finished' ? 1 : 0.4) / Math.sqrt(this.humans.length));
    });

    if (this.hud) this.hud.update(dt);
    this.statusTimer -= dt;
    if (this.statusTimer <= 0 && !this.isAttract) {
      this.statusTimer = 0.12;
      this.sendStatus();
    }
  }

  render(renderer) {
    // Split screen: when the players are close together one shadow map (covering all of them)
    // is shared by every view; otherwise each view refreshes the shadows around its own kart.
    this.sharedShadow = false;
    if (this.humans.length > 1 && this.shadowCenter) {
      const c = this.shadowCenter.set(0, 0, 0);
      for (const k of this.humans) c.add(k.pos);
      c.multiplyScalar(1 / this.humans.length);
      let r = 0;
      for (const k of this.humans) r = Math.max(r, Math.hypot(k.pos.x - c.x, k.pos.z - c.z));
      if (r < 55) {
        this.sharedShadow = true;
        this.track.lights.follow(c, 70 + r);
      }
    }
    renderer.renderViews(this.scene, this.views, this.track.theme.fog[0], this.sharedShadow);
  }

  fixedStep(h) {
    // phases
    if (this.phase === 'intro') {
      this.introT += h;
      if (this.introT > 2.6) {
        this.phase = 'countdown';
        this.countT = 3.0;
        this.lastCount = 4;
        if (this.cams) this.cams.forEach((c) => { c.state = 'chase'; c.initialized = false; });
        this.app.net.setPhase('countdown');
      }
      this.readInputs(h, false);
      return;
    }
    if (this.phase === 'countdown') {
      this.countT -= h;
      const n = Math.ceil(this.countT);
      if (n !== this.lastCount && n > 0) {
        this.lastCount = n;
        this.audio.sfx('count');
        if (this.hud) this.hud.countdown(String(n));
      }
      this.readInputs(h, true);
      // start-boost timing: throttle held during the last second = rocket start; held from the beginning = stall
      for (const k of this.humans) {
        if (k.input.throttle > 0.5) {
          if (k.startHold === undefined) k.startHold = this.countT;
        } else k.startHold = undefined;
      }
      if (this.countT <= 0) this.startRace();
      return;
    }
    if (this.phase === 'race' || this.phase === 'finished') {
      if (!this.isAttract) this.raceTime += h;
      this.readInputs(h, false);
      for (const k of this.karts) k.step(h, this.track);
      this.collide();
      if (this.isBattle) this.battleLogic(h);
      else if (!this.isAttract || true) this.raceLogic(h);
    }
  }

  startRace() {
    this.phase = 'race';
    this.audio.sfx('go');
    if (this.hud) this.hud.countdown('GO!', true);
    for (const k of this.humans) {
      if (k.startHold !== undefined) {
        if (k.startHold < 1.05 && k.startHold > 0.05) { k.giveBoost(1.1, 1.08); k.emit('rocketstart'); }
        else if (k.startHold >= 1.6) { k.spinT = 0.7; k.spinTotal = 0.7; k.emit('stall'); }
      }
    }
    for (const k of this.karts) if (!k.human) {
      if (Math.random() < k.aiSkill * 0.6) k.giveBoost(0.9, 1.05);
    }
    this.app.net.setPhase(this.isBattle ? 'battle' : 'race');
  }

  readInputs(h, countdownOnly) {
    const input = this.app.input;
    for (const k of this.karts) {
      const driver = this.drivers.get(k);
      if (!k.human) {
        if (countdownOnly) { k.input.throttle = 0; continue; }
        driver.update(h);
        continue;
      }
      const pad = input.get(k.slot);
      const auto = k.finished || (k.phone && !input.connected(k.slot)) || this.app.debugAutopilot;
      k.autopilot = auto && !k.finished;
      if (auto && !countdownOnly && this.phase !== 'intro') {
        driver.update(h);
        if (k.finished) { k.input.throttle *= 0.8; }
      } else {
        k.input.steer = pad.steer;
        k.input.throttle = pad.throttle;
        k.input.brake = pad.brake;
        k.input.drift = pad.drift;
      }
      // discrete buttons
      for (const b of input.consume(k.slot)) this.onButton(k, b, countdownOnly);
    }
  }

  onButton(k, b, countdownOnly) {
    const idx = k.humanIndex;
    if (b === 'item' && !countdownOnly && this.phase === 'race') this.items.use(k);
    else if (b === 'camera' && this.cams) {
      const name = this.cams[idx].cycle();
      this.app.settings.camMode = this.cams[idx].mode;
      this.hud.message(idx, `Camera: ${name}`, 'small', 1);
    } else if (b === 'horn') {
      this.audio.sfx('horn', { pitch: k.character.voice });
      this.particles.emit({ pos: { x: k.pos.x, y: k.pos.y + 2.5, z: k.pos.z }, vel: { x: 0, y: 4, z: 0 }, spread: 2, count: 6, colors: [k.color, '#ffffff'], size: 0.8, life: 0.8 });
      if (this.hud) this.hud.emote(idx, '📯');
    }
  }

  // ---------------------------------------------------------------- collisions
  collide() {
    const ks = this.karts;
    for (let i = 0; i < ks.length; i++) {
      const a = ks[i];
      if (a.out) continue;
      // obstacles
      for (const o of this.track.obstacles) {
        const dx = a.pos.x - o.x, dz = a.pos.z - o.z;
        const rr = o.r + a.radius * 0.85;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && Math.abs(a.pos.y - o.y) < 3.5 && a.ghostT <= 0) {
          const d = Math.sqrt(d2) || 0.01;
          const nx = dx / d, nz = dz / d;
          a.pos.x = o.x + nx * rr;
          a.pos.z = o.z + nz * rr;
          const vn = a.vel.x * nx + a.vel.z * nz;
          if (vn < 0) {
            a.vel.x -= 1.5 * vn * nx;
            a.vel.z -= 1.5 * vn * nz;
            a.vel.x *= 0.75; a.vel.z *= 0.75;
            if (-vn > 5) a.emit('wall', { v: -vn });
            a.endDrift(false);
          }
        }
      }
      for (let j = i + 1; j < ks.length; j++) {
        const b = ks[j];
        if (b.out || a.ghostT > 0 || b.ghostT > 0 || a.respawnT > 0 || b.respawnT > 0) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const r = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r || Math.abs(a.pos.y - b.pos.y) > 1.8) continue;
        const d = Math.sqrt(d2) || 0.01;
        const nx = dx / d, nz = dz / d;
        const overlap = r - d;
        const ma = a.mass, mb = b.mass;
        a.pos.x -= nx * overlap * (mb / (ma + mb));
        a.pos.z -= nz * overlap * (mb / (ma + mb));
        b.pos.x += nx * overlap * (ma / (ma + mb));
        b.pos.z += nz * overlap * (ma / (ma + mb));
        const vrel = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
        if (vrel < 0) {
          const j = (-(1.5) * vrel) / (1 / ma + 1 / mb);
          a.vel.x -= (nx * j) / ma; a.vel.z -= (nz * j) / ma;
          b.vel.x += (nx * j) / mb; b.vel.z += (nz * j) / mb;
          if (-vrel > 4) {
            a.emit('bump', { v: -vrel });
            b.emit('bump', { v: -vrel });
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- race rules
  raceLogic() {
    for (const k of this.karts) {
      const q = k.q;
      if (q.lost) continue;
      const p = q.progress;
      const prev = k.progress;
      if (prev > 0.8 && p < 0.2) {
        // crossed the line forwards
        if (k.nextCheckpoint === 0) {
          k.lap++;
          k.nextCheckpoint = 1;
          // only the first time a lap number is reached counts (jitter on the line can undo/redo a lap)
          if (k.lap > (k.lapReached || 1)) { k.lapReached = k.lap; this.onLap(k); }
        }
      } else if (prev < 0.2 && p > 0.8) {
        // crossed backwards
        if (k.lap > 0) k.lap--;
        k.nextCheckpoint = 0;
      }
      if (k.nextCheckpoint !== 0) {
        const sector = Math.floor(p * SECTORS);
        if (sector === k.nextCheckpoint || sector === k.nextCheckpoint + 1) {
          k.nextCheckpoint = sector + 1;
          if (k.nextCheckpoint >= SECTORS) k.nextCheckpoint = 0;
        }
      }
      k.progress = p;
      k.raceDist = k.lap === 0 ? p - 1 : k.lap - 1 + p;
      if (!this.isAttract && !k.finished && k.lap > this.laps) this.onFinish(k);
      // attract mode: loop forever
      if (this.isAttract && k.lap > 50) k.lap = 1;

      // wrong way detection
      if (k.human && !k.finished) {
        const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
        const dot = fx * q.tx + fz * q.tz;
        if (dot < -0.35 && k.speed > 4) k.wrongWayT += STEP; else k.wrongWayT = Math.max(0, k.wrongWayT - STEP * 2);
      }
    }
    this.updateOrder();

    // rubber-banding (gentle) relative to the best human
    if (this.humans.length && this.mode === 'race') {
      const lead = Math.max(...this.humans.map((h) => h.raceDist));
      const L = this.track.length;
      for (const k of this.karts) {
        if (k.human) continue;
        const gap = (k.raceDist - lead) * L;
        k.rubber = gap > 140 ? 0.93 : gap > 60 ? 0.97 : gap < -220 ? 1.1 : gap < -90 ? 1.05 : 1;
      }
    }

    // end conditions
    if (!this.isAttract && this.phase !== 'results') {
      const humansDone = this.humans.every((h) => h.finished);
      if (this.humanDeadline > 0) {
        this.humanDeadline -= STEP;
        if (this.humanDeadline <= 0) {
          for (const h of this.humans) if (!h.finished) this.onFinish(h, true);
        }
      }
      if (humansDone && this.endTimer < 0) this.endTimer = 4.0;
      if (this.endTimer > 0) {
        this.endTimer -= STEP;
        if (this.endTimer <= 0) this.finishRace();
      }
    }
  }

  updateOrder() {
    if (this.isBattle) {
      this.order = [...this.karts].sort((a, b) => (a.out - b.out) || (b.hearts - a.hearts) || (b.hits - a.hits));
    } else {
      this.order = [...this.karts].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.raceDist - a.raceDist;
      });
    }
    this.order.forEach((k, i) => { k.place = i + 1; });
  }

  placeFraction(k) {
    return this.karts.length > 1 ? (k.place - 1) / (this.karts.length - 1) : 0.5;
  }

  onLap(k) {
    const t = this.raceTime;
    if (!this.lapTimes.has(k)) this.lapTimes.set(k, []);
    const laps = this.lapTimes.get(k);
    const prevTotal = laps.reduce((s, x) => s + x, 0);
    laps.push(t - prevTotal);
    if (!k.human) return;
    if (k.lap === this.laps && this.laps > 1) {
      this.audio.sfx('finallap');
      this.hud.message(k.humanIndex, 'FINAL LAP!', 'big final', 2);
      this.app.net.event(k.slot, 'lap', { text: 'FINAL LAP!' });
    } else if (k.lap <= this.laps) {
      this.audio.sfx('lap');
      this.hud.message(k.humanIndex, `LAP ${k.lap}/${this.laps}`, 'big', 1.4);
      this.app.net.event(k.slot, 'lap', { text: `Lap ${k.lap}` });
    }
    if (this.mode === 'timetrial') this.hud.lapSplit(k.humanIndex, laps[laps.length - 1], this.bestLap);
  }

  onFinish(k, timeout = false) {
    k.finished = true;
    k.finishTime = timeout ? Infinity : this.raceTime;
    this.finishOrder.push(k);
    this.updateOrder();
    if (k.human) {
      const place = k.place;
      this.audio.sfx(place <= 3 && !timeout ? 'finish' : 'lose');
      const txt = timeout ? 'TIME UP' : this.mode === 'timetrial' ? formatTime(this.raceTime) : `${ordinal(place)}!`;
      this.hud.message(k.humanIndex, txt, 'huge finish', 3.5);
      this.app.net.event(k.slot, 'finish', { text: timeout ? 'Time up!' : `You finished ${ordinal(place)}!` });
      if (this.cams) { this.cams[k.humanIndex].state = 'finish'; this.cams[k.humanIndex].t = 0; }
      if (this.humanDeadline < 0 && this.humans.length > 1 && !timeout) {
        this.humanDeadline = 40;
        this.hud.deadline(40);
      }
      this.particles.emit({ pos: { x: k.pos.x, y: k.pos.y + 3, z: k.pos.z }, vel: { x: 0, y: 8, z: 0 }, spread: 8, count: 80, colors: ['#ff3b6b', '#ffd23f', '#3ec1ff', '#5cf08a', '#ffffff'], size: 0.6, life: 1.6, gravity: 10, additive: false });
    }
  }

  finishRace() {
    if (this.phase === 'results') return;
    this.phase = 'results';
    // estimate times for those still racing
    const L = this.track.length;
    const results = this.order.map((k, i) => {
      let time = k.finishTime;
      if (!k.finished || !isFinite(time)) {
        const remaining = Math.max(0, this.laps - Math.max(0, k.raceDist)) * L;
        time = this.raceTime + remaining / Math.max(10, k.maxSpeed * 0.85);
      }
      const laps = this.lapTimes.get(k) || [];
      return {
        place: i + 1, name: k.name, color: k.color, human: k.human, slot: k.slot, profile: k.profile,
        character: k.character, time, estimated: !k.finished, bestLap: laps.length ? Math.min(...laps) : null, bolts: k.bolts,
      };
    });
    if (this.mode === 'timetrial') this.saveTimeTrial(results[0]);
    this.app.onRaceComplete(this, results);
  }

  // ---------------------------------------------------------------- battle
  battleLogic(h) {
    if (this.phase !== 'race') return;
    this.battleTime -= h;
    for (const k of this.karts) {
      if (k.out) {
        k.vel.multiplyScalar(0.9);
        k.input.throttle = 0;
      }
    }
    this.updateOrder();
    const alive = this.karts.filter((k) => !k.out);
    const humansAlive = this.humans.filter((k) => !k.out);
    if (alive.length <= 1 || this.battleTime <= 0 || (this.humans.length && humansAlive.length === 0 && this.endTimer < 0)) {
      if (this.endTimer < 0) {
        this.endTimer = 3;
        const winner = this.order[0];
        for (const k of this.humans) this.hud.message(k.humanIndex, winner === k ? 'YOU WIN!' : this.battleTime <= 0 ? 'TIME!' : 'GAME SET', 'huge finish', 3);
        this.audio.sfx(this.humans.includes(winner) ? 'finish' : 'lose');
      }
    }
    if (this.endTimer > 0) {
      this.endTimer -= h;
      if (this.endTimer <= 0) {
        this.phase = 'results';
        const results = this.order.map((k, i) => ({
          place: i + 1, name: k.name, color: k.color, human: k.human, slot: k.slot, profile: k.profile, character: k.character,
          hearts: Math.max(0, k.hearts), hits: k.hits, out: k.out,
        }));
        this.app.onRaceComplete(this, results);
      }
    }
  }

  onHit(victim, attacker, kind) {
    if (!this.isBattle || victim.out) return;
    victim.hearts--;
    if (attacker && attacker !== victim) attacker.hits++;
    if (this.hud) this.hud.battleHit(victim, attacker);
    if (victim.hearts <= 0) {
      victim.out = true;
      victim.hearts = 0;
      this.eliminated.push(victim);
      victim.model.setGhost(true);
      victim._ghostVis = true;
      victim.ghostT = 9999;
      this.audio.sfx('eliminated');
      this.particles.emit({ pos: { x: victim.pos.x, y: victim.pos.y + 1.5, z: victim.pos.z }, spread: 10, count: 60, colors: ['#ff5db1', '#ffffff', '#ffd23f'], size: 0.8, life: 1, drag: 2 });
      if (victim.human) { this.hud.message(victim.humanIndex, 'ELIMINATED', 'huge', 3); }
    }
  }

  // ---------------------------------------------------------------- events -> audio / phones / particles
  nearestHumanDist(k) {
    if (!this.humans.length) return this.cine ? this.cine.camera.position.distanceTo(k.pos) : 999;
    let d = Infinity;
    for (const h of this.humans) d = Math.min(d, h.pos.distanceTo(k.pos));
    return d;
  }

  processEvents() {
    const P = this.particles;
    for (const k of this.karts) {
      if (!k.events.length) continue;
      const vol = k.human ? 1 : Math.max(0, 1 - this.nearestHumanDist(k) / 70) * (this.isAttract ? 0.3 : 0.7);
      const idx = k.humanIndex;
      for (const e of k.events) {
        switch (e.type) {
          case 'hit':
            if (vol > 0.05) this.audio.sfx('hit', { vol });
            P.emit({ pos: { x: k.pos.x, y: k.pos.y + 1.5, z: k.pos.z }, spread: 6, count: 30, colors: ['#ffe14d', '#ffffff', '#ff7b00'], size: 0.7, life: 0.7, drag: 2 });
            if (e.lost) this.spillBolts(k, e.lost);
            if (k.human) { this.cams[idx].shake(0.6); this.app.net.event(k.slot, 'hit'); this.hud.flash(idx, 'hit'); }
            break;
          case 'boostpad': if (vol > 0.05) this.audio.sfx('boost', { vol: vol * 0.8 }); if (k.human) this.app.net.event(k.slot, 'boost'); break;
          case 'miniturbo':
            if (vol > 0.05) this.audio.sfx('miniturbo', { vol, level: e.level });
            if (k.human) { this.app.net.event(k.slot, 'boost'); this.hud.message(idx, ['', 'MINI TURBO', 'SUPER TURBO', 'ULTRA TURBO!'][e.level], 'small turbo', 0.9); }
            break;
          case 'driftlevel': if (k.human) { this.audio.sfx('driftlevel', { level: e.level }); this.app.net.event(k.slot, 'drift'); } break;
          case 'hop': if (k.human) this.audio.sfx('hop', { vol: 0.6 }); break;
          case 'land':
            if (vol > 0.05) this.audio.sfx('land', { vol: vol * 0.7 });
            P.emit({ pos: { x: k.pos.x, y: k.pos.y + 0.3, z: k.pos.z }, spread: 4, spreadY: 0.3, count: 10, colors: ['#ffffff'], size: 1.2, sizeEnd: 2, life: 0.5, additive: false, alpha: 0.5 });
            break;
          case 'launch': if (vol > 0.05) this.audio.sfx('launch', { vol }); break;
          case 'trick':
            if (k.human) { this.audio.sfx('trick'); this.hud.message(idx, 'TRICK!', 'small turbo', 0.8); }
            P.emit({ pos: { x: k.pos.x, y: k.pos.y + 1.5, z: k.pos.z }, spread: 5, count: 16, colors: ['#ffe14d', '#ffffff', '#ff5db1'], size: 0.6, life: 0.6 });
            break;
          case 'trickland': if (k.human) this.audio.sfx('miniturbo', { level: 1 }); break;
          case 'wall':
            if (vol > 0.05) this.audio.sfx('wall', { vol: vol * Math.min(1, e.v / 15) });
            P.emit({ pos: { x: k.pos.x, y: k.pos.y + 0.8, z: k.pos.z }, spread: 6, count: 10, colors: ['#ffd23f', '#ffffff'], size: 0.35, life: 0.35, gravity: 20 });
            if (k.human) { this.cams[idx].shake(Math.min(0.5, e.v / 30)); this.app.net.event(k.slot, 'bump'); }
            break;
          case 'bump':
            if (vol > 0.05 && Math.random() < 0.5) this.audio.sfx('bump', { vol });
            if (k.human) { this.cams[idx].shake(0.3); this.app.net.event(k.slot, 'bump'); }
            break;
          case 'shieldpop':
            if (vol > 0.05) this.audio.sfx('shieldpop', { vol });
            P.emit({ pos: { x: k.pos.x, y: k.pos.y + 1.2, z: k.pos.z }, spread: 8, count: 40, colors: ['#7fd3ff', '#ffffff'], size: 0.6, life: 0.6, drag: 3 });
            break;
          case 'burn':
            if (vol > 0.05) this.audio.sfx('burn', { vol });
            P.emit({ pos: { x: k.pos.x, y: k.pos.y + 0.5, z: k.pos.z }, vel: { x: 0, y: 6, z: 0 }, spread: 3, count: 40, colors: ['#ff3a00', '#ffb000', '#ffe14d'], size: 1, sizeEnd: 0.2, life: 0.8, gravity: -2 });
            if (k.human) { this.app.net.event(k.slot, 'hit'); this.cams[idx].shake(0.5); this.hud.flash(idx, 'hit'); }
            break;
          case 'splash':
            if (Math.random() < 0.3) P.emit({ pos: { x: k.pos.x, y: k.pos.y + 0.4, z: k.pos.z }, vel: { x: 0, y: 5, z: 0 }, spread: 3, count: 4, colors: ['#bfe9ff', '#ffffff'], size: 0.6, life: 0.6, gravity: 18, additive: false });
            if (k.human && Math.random() < 0.08) this.audio.sfx('splash');
            break;
          case 'slip': if (vol > 0.05) this.audio.sfx('slip', { vol }); break;
          case 'respawn':
            if (k.human) this.audio.sfx('respawn');
            P.emit({ pos: { x: k.pos.x, y: k.pos.y, z: k.pos.z }, spread: 4, count: 30, colors: ['#ffffff', '#7fd3ff'], size: 0.6, life: 0.8 });
            break;
          case 'rocketstart':
            this.audio.sfx('boost');
            this.hud.message(idx, 'ROCKET START!', 'small turbo', 1.2);
            break;
          case 'stall':
            this.hud.message(idx, 'STALLED…', 'small', 1);
            break;
        }
      }
      k.events.length = 0;
    }
  }

  spillBolts(k, n) {
    for (let i = 0; i < n; i++) {
      this.particles.emit({ pos: { x: k.pos.x, y: k.pos.y + 1.2, z: k.pos.z }, vel: { x: 0, y: 7, z: 0 }, spread: 4, count: 3, colors: ['#ffe14d'], size: 0.7, life: 0.9, gravity: 20 });
    }
  }

  onItemUsed(k, id) {
    const vol = k.human ? 1 : Math.max(0, 1 - this.nearestHumanDist(k) / 70) * 0.7;
    const snd = { turbo: 'boost', shield: 'shield', goo: 'goo', wave: 'wave', magnet: 'magnet', ghost: 'ghost', orb: 'orb' }[id];
    if (vol > 0.05) this.audio.sfx(snd, { vol });
    if (id === 'wave') this.particles.emit({ pos: { x: k.pos.x, y: k.pos.y + 1, z: k.pos.z }, spread: 10, spreadY: 0.2, count: 40, colors: ['#ffd23f', '#ffffff'], size: 0.8, life: 0.5, drag: 2 });
    if (id === 'ghost' || id === 'shield' || id === 'magnet') this.particles.emit({ pos: { x: k.pos.x, y: k.pos.y + 1.2, z: k.pos.z }, spread: 5, count: 30, colors: id === 'ghost' ? ['#d9ccff', '#ffffff'] : id === 'shield' ? ['#7fd3ff', '#ffffff'] : ['#ff3b6b', '#ffffff'], size: 0.6, life: 0.6, drag: 3 });
    if (k.human) this.app.net.event(k.slot, 'item');
  }

  onBoxPickup(k) {
    if (k.human) this.audio.sfx('box');
  }

  onItemReady(k) {
    if (k.human) { this.audio.sfx('itemget'); this.app.net.event(k.slot, 'item'); }
  }

  onBolt(k) {
    if (k.human) this.audio.sfx('bolt');
  }

  // ---------------------------------------------------------------- ambient particles
  ambientParticles(dt) {
    const P = this.particles;
    const focus = this.humans.length ? this.humans : this.cine && this.cine.subject ? [this.cine.subject] : [];
    for (const k of focus) {
      const r = () => (Math.random() - 0.5) * 60;
      switch (this.ambient) {
        case 'snow':
          if (Math.random() < 0.9) P.emit({ pos: { x: k.pos.x + r(), y: k.pos.y + 14, z: k.pos.z + r() }, vel: { x: 1, y: -4, z: 0 }, spread: 0.8, count: 3, colors: ['#ffffff'], size: 0.35, life: 3, additive: false, alpha: 0.9 });
          break;
        case 'embers':
          if (Math.random() < 0.7) P.emit({ pos: { x: k.pos.x + r(), y: k.pos.y, z: k.pos.z + r() }, vel: { x: 0, y: 3, z: 0 }, spread: 1, count: 1, colors: ['#ff7a1a', '#ffb000'], size: 0.3, life: 2.5 });
          break;
        case 'fireflies':
          if (Math.random() < 0.3) P.emit({ pos: { x: k.pos.x + r(), y: k.pos.y + 2 + Math.random() * 4, z: k.pos.z + r() }, vel: { x: 0, y: 0.3, z: 0 }, spread: 0.6, count: 1, colors: ['#e8ff7a', '#ffffff'], size: 0.3, life: 2.5 });
          break;
        case 'sparkles':
          if (Math.random() < 0.3) P.emit({ pos: { x: k.pos.x + r(), y: k.pos.y + 1 + Math.random() * 6, z: k.pos.z + r() }, vel: { x: 0, y: 0.5, z: 0 }, spread: 0.3, count: 1, colors: ['#ffffff', '#ffc2e6', '#c2e8ff'], size: 0.3, life: 1.5 });
          break;
        case 'data':
          if (Math.random() < 0.5) P.emit({ pos: { x: k.pos.x + r(), y: k.pos.y + Math.random() * 3, z: k.pos.z + r() }, vel: { x: 0, y: 5, z: 0 }, spread: 0.1, count: 1, colors: ['#00f5d4', '#ff00a8'], size: 0.25, life: 1.5 });
          break;
        case 'neon':
          if (Math.random() < 0.15) P.emit({ pos: { x: k.pos.x + r(), y: k.pos.y + 3 + Math.random() * 6, z: k.pos.z + r() }, vel: { x: 0, y: 0.4, z: 0 }, spread: 0.4, count: 1, colors: ['#ff3d7f', '#33e1ff', '#ffd27a'], size: 0.25, life: 2 });
          break;
      }
    }
    for (const em of this.track.emitters || []) {
      if (Math.random() < dt * em.rate) P.emit({ pos: em, vel: { x: 2, y: 8, z: 0 }, spread: 3, count: 1, colors: ['#3a2a2a', '#5a4a4a'], size: 12, sizeEnd: 30, life: 6, additive: false, alpha: 0.6, drag: 0.2 });
    }
  }

  // ---------------------------------------------------------------- phone status
  sendStatus() {
    const list = this.humans.filter((k) => k.phone).map((k) => ({
      slot: k.slot,
      pos: k.place,
      total: this.karts.length,
      lap: Math.min(this.laps, Math.max(1, k.lap)),
      laps: this.laps,
      item: k.item,
      rolling: k.itemRoll > 0,
      finished: k.finished,
      drift: k.drifting ? k.driftLevel : 0,
      driftCharge: k.drifting ? Math.min(1, k.driftCharge / 2.7) : 0,
      battle: this.isBattle,
      hearts: k.hearts,
      hits: k.hits,
      out: k.out,
    }));
    if (list.length) this.app.net.sendStatus(list);
  }

  // ---------------------------------------------------------------- time trial ghost
  ghostKey() { return `tp_ghost_${this.opts.trackId}`; }

  loadGhost() {
    try {
      const raw = localStorage.getItem(this.ghostKey());
      if (!raw) return;
      const g = JSON.parse(raw);
      this.bestTotal = g.total;
      this.bestLap = g.bestLap;
      const kart = new Kart({ id: 99, profile: g.profile, name: 'Ghost', color: '#d9ccff' });
      kart.model.setGhost(true);
      kart._ghostVis = true;
      this.scene.add(kart.root);
      this.ghost = { kart, frames: g.frames, t: 0 };
    } catch { /* corrupted */ }
  }

  ghostUpdate(dt) {
    if (this.mode !== 'timetrial' || this.phase !== 'race' && this.phase !== 'finished') return;
    const k = this.humans[0];
    // record at 20 Hz
    this.ghostAcc = (this.ghostAcc || 0) + dt;
    if (this.ghostAcc >= 0.05 && !k.finished) {
      this.ghostAcc = 0;
      this.ghostRec.push([+k.pos.x.toFixed(2), +k.pos.y.toFixed(2), +k.pos.z.toFixed(2), +k.heading.toFixed(3)]);
    }
    if (this.ghost) {
      const g = this.ghost;
      const f = this.raceTime * 20;
      const i = Math.min(g.frames.length - 2, Math.floor(f));
      if (i >= 0) {
        const a = g.frames[i], b = g.frames[i + 1], t = Math.min(1, f - i);
        g.kart.root.position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
        let dh = b[3] - a[3];
        if (dh > Math.PI) dh -= Math.PI * 2; if (dh < -Math.PI) dh += Math.PI * 2;
        g.kart.root.rotation.y = a[3] + dh * t;
      }
    }
  }

  saveTimeTrial(r) {
    const laps = this.lapTimes.get(this.humans[0]) || [];
    const bestLap = laps.length ? Math.min(...laps) : null;
    this.newRecord = !this.bestTotal || r.time < this.bestTotal;
    r.newRecord = this.newRecord;
    r.prevBest = this.bestTotal || null;
    if (this.newRecord) {
      try {
        localStorage.setItem(this.ghostKey(), JSON.stringify({ total: r.time, bestLap, profile: this.humans[0].profile, frames: this.ghostRec }));
      } catch { /* storage full */ }
    }
  }

  // ---------------------------------------------------------------- teardown
  dispose() {
    this.engines.forEach((e) => e && e.stop());
    if (this.hud) this.hud.destroy();
    this.items.dispose();
    this.track.dispose();
    this.particles.clear();
    this.scene.clear();
  }
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function formatTime(t) {
  if (!isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
