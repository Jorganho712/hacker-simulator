// Battle arena: a round neon colosseum with ramps, pillars, boost pads and item clusters.
// Implements the same query interface as Circuit so karts/physics work unchanged.
import * as THREE from 'three';
import { makeSky, makeLights } from '../engine/renderer.js';
import { canvasTexture, diagonalStripes, chevronTexture, textTexture } from '../engine/textures.js';
import { buildObstacleMesh } from './scenery.js';
import { G, toonMat, glowMat } from '../models/builder.js';

export class Arena {
  constructor(def) {
    this.def = def;
    this.isArena = true;
    this.theme = def.theme;
    this.R = def.radius;
    this.group = new THREE.Group();
    this.time = 0;
    this.animated = [];
    this.obstacles = [];
    this.length = 1;
    this.ramps = [];
    this.boosts = [];
    this.emitters = [];
    this.ambient = 'sparkles';
    this.bounds = { minX: -this.R, maxX: this.R, minZ: -this.R, maxZ: this.R };
    this.center = new THREE.Vector3();
    this.radius = this.R;
    this.build();
  }

  build() {
    const th = this.theme;
    const g = this.group;
    this.sky = makeSky(th.sky, th.sun.dir);
    g.add(this.sky);
    this.fog = new THREE.Fog(th.fog[0], th.fog[1], th.fog[2]);
    this.lights = makeLights(th);
    g.add(this.lights.group);

    // floor
    const tex = canvasTexture('arenafloor', 512, 512, (c, w, h) => {
      c.fillStyle = '#1b1240'; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,93,177,.35)'; c.lineWidth = 2;
      for (let i = 0; i <= w; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); }
      c.strokeStyle = 'rgba(62,193,255,.8)'; c.lineWidth = 6;
      c.beginPath(); c.arc(w / 2, h / 2, w * 0.18, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(w / 2, h / 2, w * 0.42, 0, Math.PI * 2); c.stroke();
    });
    const floorMat = new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.55 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(this.R + 2, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshLambertMaterial({ color: '#120a2e' }));
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.3;
    g.add(outer);

    // wall + rail
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(this.R, this.R, 2.2, 96, 1, true), new THREE.MeshLambertMaterial({ map: diagonalStripes('#ff5db1', '#2a1f55'), side: THREE.DoubleSide }));
    wall.material.map.repeat.set(40, 1);
    wall.position.y = 1.1;
    g.add(wall);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(this.R, 0.3, 6, 128), glowMat('#3ec1ff'));
    rail.rotation.x = Math.PI / 2;
    rail.position.y = 2.25;
    g.add(rail);
    // stands with crowd
    for (let k = 0; k < 4; k++) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(this.R + 6 + k * 6, this.R + 6 + k * 6, 2.5, 64, 1, true), new THREE.MeshLambertMaterial({ color: k % 2 ? '#2a1f55' : '#352a6b', side: THREE.DoubleSide }));
      ring.position.y = 2 + k * 3;
      g.add(ring);
      const step = new THREE.Mesh(new THREE.RingGeometry(this.R + k * 6, this.R + 6 + k * 6, 64), new THREE.MeshLambertMaterial({ color: '#1f1745', side: THREE.DoubleSide }));
      step.rotation.x = -Math.PI / 2;
      step.position.y = 3.25 + k * 3;
      g.add(step);
    }
    const crowdN = 420;
    const crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.5, 0.8, 4, 8), new THREE.MeshLambertMaterial(), crowdN);
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    const palette = ['#ff5db1', '#3ec1ff', '#ffd23f', '#5cf08a', '#9b5de5', '#ff7b00'];
    this.crowd = [];
    for (let i = 0; i < crowdN; i++) {
      const k = i % 4;
      const a = Math.random() * Math.PI * 2;
      const r = this.R + 3 + k * 6;
      const p = { x: Math.cos(a) * r, y: 4.2 + k * 3, z: Math.sin(a) * r, ph: Math.random() * 6 };
      this.crowd.push(p);
      m4.makeTranslation(p.x, p.y, p.z);
      crowd.setMatrixAt(i, m4);
      crowd.setColorAt(i, col.set(palette[i % palette.length]));
    }
    g.add(crowd);
    this.crowdMesh = crowd;
    this.animated.push((t) => {
      for (let i = 0; i < crowdN; i++) {
        const p = this.crowd[i];
        m4.makeTranslation(p.x, p.y + Math.max(0, Math.sin(t * 6 + p.ph)) * 0.6, p.z);
        crowd.setMatrixAt(i, m4);
      }
      crowd.instanceMatrix.needsUpdate = true;
    });
    // big title hologram
    const holo = new THREE.Mesh(new THREE.PlaneGeometry(60, 12), new THREE.MeshBasicMaterial({ map: textTexture('BATTLE!', { color: '#ff5db1', glow: '#ffffff', size: 100 }), transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false }));
    holo.position.set(0, 34, 0);
    g.add(holo);
    this.animated.push((t) => { holo.rotation.y = t * 0.3; });

    // ramps
    const rampMat = new THREE.MeshLambertMaterial({ map: diagonalStripes('#ffd23f', '#2b2d42') });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const r0 = 40;
      const dir = { x: Math.cos(a), z: Math.sin(a) };
      const ramp = { x: dir.x * r0, z: dir.z * r0, dx: dir.x, dz: dir.z, len: 9, w: 3.5, h: 2.4 };
      this.ramps.push(ramp);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(ramp.len, 0); shape.lineTo(ramp.len, ramp.h); shape.lineTo(0, 0);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: ramp.w * 2, bevelEnabled: false });
      geo.translate(0, 0, -ramp.w);
      const mesh = new THREE.Mesh(geo, rampMat);
      mesh.position.set(ramp.x, 0, ramp.z);
      mesh.rotation.y = -a;
      mesh.castShadow = true;
      g.add(mesh);
    }
    // boost pads
    const btex = chevronTexture('#00f5ff');
    const bmat = new THREE.MeshBasicMaterial({ map: btex, transparent: true, toneMapped: false, depthWrite: false });
    this.animated.push((t) => { btex.offset.y = -t * 1.6; });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const b = { x: Math.cos(a) * 62, z: Math.sin(a) * 62, heading: Math.atan2(-Math.sin(a), Math.cos(a)) };
      // tangential boost (driving around the ring)
      const tx = -Math.sin(a), tz = Math.cos(a);
      b.heading = Math.atan2(tx, tz);
      this.boosts.push(b);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.2), bmat);
      pad.rotation.order = 'YXZ';
      pad.rotation.y = b.heading;
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(b.x, 0.05, b.z);
      g.add(pad);
    }
    // pillars
    const add = (x, z, type, r) => {
      const mesh = buildObstacleMesh(type, this.theme);
      mesh.position.set(x, 0, z);
      g.add(mesh);
      this.obstacles.push({ x, y: 0, z, r, type, mesh, move: null });
    };
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      add(Math.cos(a) * 22, Math.sin(a) * 22, 'pylon', 1.4);
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      add(Math.cos(a) * 75, Math.sin(a) * 75, 'pylon', 1.4);
    }
  }

  query(x, y, z, out, radius = 1.1) {
    const r = Math.hypot(x, z) || 1e-6;
    out.lost = false;
    out.spline = null;
    out.y = 0;
    out.surface = 'road';
    out.onRoad = true;
    out.progress = 0;
    out.s = 0;
    out.lat = 0;
    out.halfW = this.R;
    out.band = this.R;
    // tangent = counter-clockwise direction (used by AI as a fallback)
    out.tx = -z / r; out.tz = x / r;
    out.rx = -out.tz; out.rz = out.tx;
    out.ramp = null;
    out.rampF = 0;
    out.hazard = null;
    out.boost = false;
    const lim = this.R - radius - 0.3;
    if (r > lim) {
      out.wall = true;
      out.wallNx = -x / r;
      out.wallNz = -z / r;
      out.wallDepth = r - lim;
    } else out.wall = false;
    for (const rp of this.ramps) {
      const lx = x - rp.x, lz = z - rp.z;
      const along = lx * rp.dx + lz * rp.dz;
      const lat = lx * -rp.dz + lz * rp.dx;
      if (along >= 0 && along <= rp.len && Math.abs(lat) <= rp.w) {
        const f = along / rp.len;
        out.y = rp.h * f;
        out.ramp = rp;
        out.rampF = f;
      }
    }
    for (const b of this.boosts) {
      if ((x - b.x) ** 2 + (z - b.z) ** 2 < 2.6 * 2.6) out.boost = true;
    }
    return out;
  }

  startGrid(count) {
    const out = [];
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const x = Math.cos(a) * 55, z = Math.sin(a) * 55;
      out.push({ x, y: 0, z, heading: Math.atan2(-x, -z) });
    }
    return out;
  }

  itemSpots() {
    const spots = [];
    const ring = (r, n, off = 0) => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + off;
        spots.push({ x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r });
      }
    };
    ring(0.01, 1);
    ring(7, 4, Math.PI / 4);
    ring(52, 8, 0.4);
    ring(82, 6, 0.1);
    return spots;
  }

  boltSpots() { return []; }

  pointAt(t, lat = 0, out = {}) {
    const a = t * Math.PI * 2;
    const r = 60 + lat;
    out.x = Math.cos(a) * r; out.y = 0; out.z = Math.sin(a) * r;
    out.tx = -Math.sin(a); out.tz = Math.cos(a);
    out.rx = -out.tz; out.rz = out.tx;
    out.heading = Math.atan2(out.tx, out.tz);
    return out;
  }

  routePoint(route, t, lat, out) { return this.pointAt(t, lat, out); }

  update(dt) {
    this.time += dt;
    for (const fn of this.animated) fn(this.time, dt);
    for (const o of this.obstacles) if (o.mesh.userData.spin) o.mesh.rotation.y += dt * o.mesh.userData.spin;
  }

  minimap() {
    const pts = [];
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      pts.push([Math.cos(a) * this.R, Math.sin(a) * this.R]);
    }
    return { lines: [{ pts, main: true }], bounds: this.bounds, arena: true };
  }

  dispose() {
    this.group.traverse((o) => o.geometry && o.geometry.dispose());
  }
}
