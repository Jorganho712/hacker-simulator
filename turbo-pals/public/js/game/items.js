// World items: item boxes + roulette, collectible bolts, and every ability's behaviour/effects.
import * as THREE from 'three';
import { rollItem, ITEMS } from '../data/items.js';
import { itemBoxTexture, glowTexture } from '../engine/textures.js';
import { glowMat } from '../models/builder.js';

const BOX_RESPAWN = 2.5;
const BOLT_RESPAWN = 9;
const MAX_BOLTS = 10;

function boltGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0.1, 1); s.lineTo(-0.55, -0.05); s.lineTo(-0.05, -0.05); s.lineTo(-0.2, -1); s.lineTo(0.55, 0.15); s.lineTo(0.05, 0.15); s.lineTo(0.1, 1);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 });
  g.center();
  return g;
}

export class ItemSystem {
  constructor(race) {
    this.race = race;
    this.group = new THREE.Group();
    this.boxes = [];
    this.bolts = [];
    this.traps = [];
    this.orbs = [];
    this.waves = [];
    this.time = 0;
    const track = race.track;
    const enabled = race.mode !== 'timetrial';

    // item boxes
    if (enabled) {
      const boxGeo = new THREE.BoxGeometry(1.7, 1.7, 1.7);
      const boxMat = new THREE.MeshBasicMaterial({ map: itemBoxTexture(), transparent: true, opacity: 0.88, toneMapped: false });
      const coreMat = new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      for (const s of track.itemSpots()) {
        const g = new THREE.Group();
        const m = new THREE.Mesh(boxGeo, boxMat);
        g.add(m);
        const core = new THREE.Sprite(coreMat);
        core.scale.setScalar(2.6);
        g.add(core);
        g.position.set(s.x, s.y + 1.4, s.z);
        this.group.add(g);
        this.boxes.push({ x: s.x, y: s.y + 1.4, z: s.z, mesh: g, cube: m, t: 0, phase: Math.random() * 6 });
      }
    }

    // bolts (instanced)
    const spots = track.boltSpots();
    if (spots.length) {
      this.boltMesh = new THREE.InstancedMesh(boltGeometry(), new THREE.MeshToonMaterial({ color: '#ffd23f', emissive: '#ff9f1c', emissiveIntensity: 0.6 }), spots.length);
      this.boltMesh.castShadow = true;
      spots.forEach((s) => this.bolts.push({ x: s.x, y: s.y + 0.9, z: s.z, t: 0, home: { x: s.x, y: s.y + 0.9, z: s.z } }));
      this.group.add(this.boltMesh);
    }

    this.orbGeo = new THREE.SphereGeometry(0.75, 16, 12);
    this.orbMat = glowMat('#7df9ff');
    this.gooGeo = new THREE.CircleGeometry(2.0, 20);
    this.gooMat = new THREE.MeshToonMaterial({ color: '#7ae836', emissive: '#2a6a00', emissiveIntensity: 0.5, transparent: true, opacity: 0.92 });
    this.waveGeo = new THREE.TorusGeometry(1, 0.18, 8, 48);
    this.tmpQ = {};
  }

  // ------------------------------------------------------------ usage
  give(kart, item) {
    kart.item = item;
    kart.itemRoll = 0;
  }

  use(kart) {
    if (!kart.item || kart.itemRoll > 0 || kart.out) return false;
    const id = kart.item;
    // time trial: stack of turbos
    if (kart.turboStack > 0 && id === 'turbo') {
      kart.turboStack--;
      if (kart.turboStack <= 0) kart.item = null;
    } else kart.item = null;
    const race = this.race;
    const fx = Math.sin(kart.heading), fz = Math.cos(kart.heading);
    race.onItemUsed(kart, id);
    switch (id) {
      case 'turbo':
        kart.giveBoost(1.6, 1.12);
        break;
      case 'shield':
        kart.shieldT = 9;
        break;
      case 'ghost':
        kart.ghostT = 5;
        break;
      case 'magnet':
        kart.magnetT = 7;
        break;
      case 'goo': {
        const back = kart.input.steer !== 0 || true;
        const x = kart.pos.x - fx * 3.2 * (back ? 1 : -1), z = kart.pos.z - fz * 3.2;
        this.spawnGoo(x, kart.pos.y, z, kart);
        break;
      }
      case 'wave': {
        kart.giveBoost(0.7, 1.05);
        const mesh = new THREE.Mesh(this.waveGeo, glowMat('#ffd23f', 0.9));
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(kart.pos.x, kart.pos.y + 0.8, kart.pos.z);
        this.group.add(mesh);
        this.waves.push({ x: kart.pos.x, y: kart.pos.y, z: kart.pos.z, r: 1, max: 16, owner: kart, mesh, hit: new Set([kart]) });
        break;
      }
      case 'orb': {
        const mesh = new THREE.Mesh(this.orbGeo, this.orbMat);
        const spd = Math.max(kart.speed + 18, 50);
        const orb = {
          x: kart.pos.x + fx * 2.8, y: kart.pos.y + 1, z: kart.pos.z + fz * 2.8,
          vx: fx * spd, vz: fz * spd, speed: spd, owner: kart, life: 7, age: 0, mesh,
          target: this.pickTarget(kart), progress: kart.progress, route: kart.route,
        };
        mesh.position.set(orb.x, orb.y, orb.z);
        this.group.add(mesh);
        this.orbs.push(orb);
        break;
      }
    }
    return true;
  }

  spawnGoo(x, y, z, owner) {
    const q = this.race.track.query(x, y + 1, z, this.tmpQ);
    const mesh = new THREE.Mesh(this.gooGeo, this.gooMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, q.y + 0.07, z);
    mesh.scale.setScalar(0.1);
    mesh.renderOrder = 3;
    this.group.add(mesh);
    this.traps.push({ x, y: q.y, z, r: 1.9, owner, mesh, life: 35, age: 0 });
  }

  pickTarget(kart) {
    const race = this.race;
    const fx = Math.sin(kart.heading), fz = Math.cos(kart.heading);
    if (!race.isBattle) {
      // the racer directly ahead in the standings, if close enough
      const ahead = race.order[kart.place - 2];
      if (ahead && !ahead.finished && (ahead.raceDist - kart.raceDist) * race.track.length < 220) return ahead;
    }
    let best = null, bd = Infinity;
    for (const k of race.karts) {
      if (k === kart || k.out || k.finished) continue;
      const dx = k.pos.x - kart.pos.x, dz = k.pos.z - kart.pos.z;
      const d = Math.hypot(dx, dz);
      const dot = (dx * fx + dz * fz) / (d || 1);
      const score = d * (dot > 0.3 ? 1 : 4);
      if (score < bd && d < 140) { bd = score; best = k; }
    }
    return best;
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    this.time += dt;
    const race = this.race;
    const karts = race.karts;
    const P = race.particles;

    // boxes
    for (const b of this.boxes) {
      if (b.t > 0) {
        b.t -= dt;
        b.mesh.visible = b.t <= 0;
        if (b.t <= 0) b.mesh.scale.setScalar(0.1);
        continue;
      }
      const s = b.mesh.scale.x;
      if (s < 1) b.mesh.scale.setScalar(Math.min(1, s + dt * 3));
      b.cube.rotation.set(this.time * 0.9 + b.phase, this.time * 1.3 + b.phase, 0);
      b.mesh.position.y = b.y + Math.sin(this.time * 2.5 + b.phase) * 0.25;
      for (const k of karts) {
        if (k.out) continue;
        const dx = k.pos.x - b.x, dy = k.pos.y + 0.8 - b.y, dz = k.pos.z - b.z;
        if (dx * dx + dz * dz < 2.9 * 2.9 && Math.abs(dy) < 3) {
          b.t = BOX_RESPAWN;
          b.mesh.visible = false;
          P.emit({ pos: b.mesh.position, spread: 6, count: 24, colors: ['#ff7ad9', '#7fd3ff', '#ffe066', '#ffffff'], size: 0.6, life: 0.6, drag: 3 });
          if (!k.item && k.itemRoll <= 0) {
            const f = race.isBattle ? 0 : race.placeFraction(k);
            k.pendingItem = rollItem(f, race.isBattle);
            k.itemRoll = k.human ? 1.3 : 0.9;
            race.onBoxPickup(k);
          }
          break;
        }
      }
    }
    // item roulette
    for (const k of karts) {
      if (k.itemRoll > 0) {
        k.itemRoll -= dt;
        if (k.itemRoll <= 0) {
          k.itemRoll = 0;
          k.item = k.pendingItem;
          race.onItemReady(k);
        }
      }
    }

    // bolts
    if (this.boltMesh) {
      const m4 = this._m4 || (this._m4 = new THREE.Matrix4());
      const qq = this._q || (this._q = new THREE.Quaternion());
      const ey = this._ey || (this._ey = new THREE.Euler());
      const one = this._one || (this._one = new THREE.Vector3(1, 1, 1));
      const zero = this._zero || (this._zero = new THREE.Vector3(0, 0, 0));
      const pv = this._pv || (this._pv = new THREE.Vector3());
      this.bolts.forEach((b, i) => {
        if (b.t > 0) {
          b.t -= dt;
          m4.compose(pv.set(b.x, b.y, b.z), qq, zero);
          this.boltMesh.setMatrixAt(i, m4);
          return;
        }
        for (const k of karts) {
          if (k.out) continue;
          const dx = k.pos.x - b.x, dz = k.pos.z - b.z, dy = k.pos.y + 0.8 - b.y;
          const d2 = dx * dx + dz * dz;
          if (k.magnetT > 0 && d2 < 26 * 26 && Math.abs(dy) < 6) {
            const d = Math.sqrt(d2) || 1;
            const pull = Math.min(d, dt * 30);
            b.x += (dx / d) * pull; b.z += (dz / d) * pull; b.y += dy * Math.min(1, dt * 4);
          }
          if (d2 < 2.2 * 2.2 && Math.abs(dy) < 2.5) {
            b.t = BOLT_RESPAWN;
            if (b.home) { b.x = b.home.x; b.y = b.home.y; b.z = b.home.z; }
            if (k.bolts < MAX_BOLTS) k.bolts++;
            race.onBolt(k);
            P.emit({ pos: { x: b.x, y: b.y, z: b.z }, spread: 3, count: 8, colors: ['#ffe14d', '#ffffff'], size: 0.4, life: 0.4 });
            break;
          }
        }
        if (!b.home) b.home = { x: b.x, y: b.y, z: b.z };
        ey.set(0, this.time * 3 + i, 0);
        qq.setFromEuler(ey);
        m4.compose(pv.set(b.x, b.y + Math.sin(this.time * 3 + i) * 0.15, b.z), qq, one);
        this.boltMesh.setMatrixAt(i, m4);
      });
      this.boltMesh.instanceMatrix.needsUpdate = true;
    }

    // magnet tow toward the kart ahead
    for (const k of karts) {
      if (k.magnetT <= 0 || !k.grounded) continue;
      const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
      for (const o of karts) {
        if (o === k || o.out) continue;
        const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 32 && d > 4 && (dx * fx + dz * fz) / d > 0.7) {
          k.vel.x += (dx / d) * 7 * dt;
          k.vel.z += (dz / d) * 7 * dt;
          if (Math.random() < 0.3) P.emit({ pos: { x: k.pos.x + dx * Math.random(), y: k.pos.y + 1.2, z: k.pos.z + dz * Math.random() }, spread: 0.3, count: 1, colors: ['#ff3b6b', '#ffffff'], size: 0.35, life: 0.3 });
          break;
        }
      }
    }

    // goo traps
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      t.age += dt;
      t.life -= dt;
      t.mesh.scale.setScalar(Math.min(1, t.age * 4) * (1 + Math.sin(this.time * 4 + i) * 0.04));
      let consumed = t.life <= 0;
      if (!consumed) {
        for (const k of karts) {
          if (k.out || (k === t.owner && t.age < 0.8)) continue;
          const dx = k.pos.x - t.x, dz = k.pos.z - t.z;
          if (dx * dx + dz * dz < (t.r + 0.9) ** 2 && Math.abs(k.pos.y - t.y) < 1.6) {
            if (k.ghostT > 0) continue;
            const landed = k.hit('goo');
            if (landed) { k.slowT = 1.4; race.onHit(k, t.owner, 'goo'); }
            P.emit({ pos: { x: t.x, y: t.y + 0.5, z: t.z }, vel: { x: 0, y: 5, z: 0 }, spread: 4, count: 26, colors: ['#7ae836', '#c8ff9e'], size: 0.7, life: 0.7, gravity: 14, additive: false });
            consumed = true;
            break;
          }
        }
        if (!consumed && Math.random() < dt * 3) P.emit({ pos: { x: t.x, y: t.y + 0.2, z: t.z }, vel: { x: 0, y: 1.5, z: 0 }, spread: 0.8, count: 1, colors: ['#c8ff9e'], size: 0.4, life: 0.5, jitter: 2.5 });
      }
      if (consumed) {
        this.group.remove(t.mesh);
        this.traps.splice(i, 1);
      }
    }

    // shock waves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += dt * 40;
      w.mesh.scale.setScalar(w.r);
      w.mesh.material.opacity = Math.max(0, 1 - w.r / w.max);
      for (const k of karts) {
        if (w.hit.has(k) || k.out) continue;
        const d = Math.hypot(k.pos.x - w.x, k.pos.z - w.z);
        if (d < w.r + 1 && Math.abs(k.pos.y - w.y) < 4) {
          w.hit.add(k);
          if (k.hit('wave')) race.onHit(k, w.owner, 'wave');
        }
      }
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        P.emit({ pos: { x: w.x + Math.cos(a) * w.r, y: w.y + 0.8, z: w.z + Math.sin(a) * w.r }, spread: 1, count: 2, colors: ['#ffd23f', '#ffffff'], size: 0.6, life: 0.3 });
      }
      if (w.r >= w.max) {
        this.group.remove(w.mesh);
        w.mesh.material.dispose();
        this.waves.splice(i, 1);
      }
    }

    // homing orbs
    const track = race.track;
    const q = this.tmpQ;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.age += dt;
      o.life -= dt;
      let tx, tz;
      const tgt = o.target && !o.target.out && !o.target.finished ? o.target : null;
      const dTarget = tgt ? Math.hypot(tgt.pos.x - o.x, tgt.pos.z - o.z) : Infinity;
      if (tgt && (dTarget < 45 || track.isArena)) {
        tx = tgt.pos.x; tz = tgt.pos.z;
      } else if (!track.isArena) {
        // follow the circuit
        track.query(o.x, o.y + 2, o.z, q);
        o.progress = q.progress;
        const p = track.pointAt((o.progress + 18 / track.length) % 1, 0, this._pp || (this._pp = {}));
        tx = p.x; tz = p.z;
      } else {
        tx = o.x + o.vx; tz = o.z + o.vz;
      }
      const dx = tx - o.x, dz = tz - o.z;
      const dl = Math.hypot(dx, dz) || 1;
      const turn = Math.min(1, dt * (tgt && dTarget < 45 ? 7 : 4));
      o.vx += ((dx / dl) * o.speed - o.vx) * turn;
      o.vz += ((dz / dl) * o.speed - o.vz) * turn;
      o.x += o.vx * dt;
      o.z += o.vz * dt;
      track.query(o.x, o.y + 2, o.z, q, 0.8);
      if (q.wall && track.isArena) {
        o.vx = -o.vx * 0.8; o.vz = -o.vz * 0.8;
        o.x += q.wallNx * q.wallDepth; o.z += q.wallNz * q.wallDepth;
      } else if (q.wall) {
        o.x += q.wallNx * q.wallDepth; o.z += q.wallNz * q.wallDepth;
      }
      o.y += (q.y + 1.0 - o.y) * Math.min(1, dt * 12);
      o.mesh.position.set(o.x, o.y + Math.sin(o.age * 20) * 0.12, o.z);
      o.mesh.scale.setScalar(1 + Math.sin(o.age * 30) * 0.12);
      P.emit({ pos: o.mesh.position, vel: { x: -o.vx * 0.05, y: 0.5, z: -o.vz * 0.05 }, spread: 1.4, count: 2, colors: ['#7df9ff', '#ffffff', '#00f5d4'], size: 0.55, life: 0.3 });
      let dead = o.life <= 0;
      for (const k of karts) {
        if (dead) break;
        if (k.out || (k === o.owner && o.age < 0.6) || k.finished) continue;
        const kd = Math.hypot(k.pos.x - o.x, k.pos.z - o.z);
        if (kd < 2.2 && Math.abs(k.pos.y + 0.8 - o.y) < 3) {
          if (k.hit('orb')) race.onHit(k, o.owner, 'orb');
          P.emit({ pos: o.mesh.position, spread: 9, count: 40, colors: ['#7df9ff', '#ffffff', '#00f5d4'], size: 0.8, life: 0.6, drag: 3 });
          race.audio.sfx('zap');
          dead = true;
        }
      }
      if (dead) {
        this.group.remove(o.mesh);
        this.orbs.splice(i, 1);
      }
    }
  }

  dispose() {
    this.group.clear();
  }
}

export { ITEMS };
