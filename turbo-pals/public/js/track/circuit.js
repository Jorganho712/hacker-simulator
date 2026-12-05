// Builds a playable 3D circuit from a track definition and answers physics queries
// (ground height, surface, walls, lap progress) for karts, AI and projectiles.
import * as THREE from 'three';
import { catmullRom, resample, authored } from './spline.js';
import {
  roadTexture, stripeTexture, noiseTexture, diagonalStripes, checkerTexture, chevronTexture, textTexture, canvasTexture, rng,
} from '../engine/textures.js';
import { fbm, smoothstep } from '../engine/noise.js';
import { makeSky, makeLights } from '../engine/renderer.js';
import { buildScenery, buildObstacleMesh } from './scenery.js';

const STEP = 2;

function makeSpline(ctrl, closed, opts) {
  const dense = catmullRom(ctrl, closed, 32);
  const { points, length } = resample(dense, STEP, closed);
  const n = points.length;
  const pts = new Float32Array(n * 3), tan = new Float32Array(n * 2), cum = new Float32Array(n);
  points.forEach((p, i) => { pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2]; });
  for (let i = 1; i < n; i++) {
    cum[i] = cum[i - 1] + Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
  }
  for (let i = 0; i < n; i++) {
    const a = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const b = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    let tx = pts[b * 3] - pts[a * 3], tz = pts[b * 3 + 2] - pts[a * 3 + 2];
    const l = Math.hypot(tx, tz) || 1;
    tan[i * 2] = tx / l;
    tan[i * 2 + 1] = tz / l;
  }
  const total = closed ? length : cum[n - 1];
  return { pts, tan, cum, n, closed, length: total, hazards: [], boosts: [], ramps: [], ...opts };
}

const SURFACE_STYLE = {
  lava: { color: '#ff5a00', emissive: '#ff3a00', ei: 1.6, opacity: 1 },
  water: { color: '#2fa8ff', emissive: '#0a4b8a', ei: 0.4, opacity: 0.85 },
  mud: { color: '#5a3b1f', emissive: '#000000', ei: 0, opacity: 0.95 },
  choco: { color: '#4a2412', emissive: '#1a0800', ei: 0.3, opacity: 0.98 },
  oil: { color: '#120c1e', emissive: '#3a1a6b', ei: 0.4, opacity: 0.92 },
  ice: { color: '#bfe9ff', emissive: '#4fa8ff', ei: 0.25, opacity: 0.75 },
  goo: { color: '#7ae836', emissive: '#2a6a00', ei: 0.5, opacity: 0.9 },
};

const OFFROAD_NAME = { city: 'offroad', jungle: 'grass', candy: 'grass', volcano: 'ash', snow: 'snow', cyber: 'offroad' };

export class Circuit {
  constructor(def) {
    this.def = def;
    this.isArena = false;
    this.theme = def.theme;
    this.group = new THREE.Group();
    this.time = 0;
    this.animated = [];
    this.obstacles = [];
    this._cands = Array.from({ length: 24 }, () => ({ sp: null, i: 0, d2: 0, y: 0, excess: 0 }));

    const off = OFFROAD_NAME[def.theme.scenery] || 'offroad';
    this.main = makeSpline(authored(def.points), true, { W: def.width, S: def.shoulder, surface: 'road', shoulderSurface: off, isMain: true, id: 0 });
    this.length = this.main.length;
    this.splines = [this.main];

    // shortcuts
    for (const sc of def.shortcuts || []) {
      const ctrl = authored(sc.via);
      const sp = makeSpline(ctrl, false, {
        W: sc.width, S: sc.shoulder, surface: sc.surface || 'road', shoulderSurface: sc.shoulderSurface || off,
        isMain: false, id: this.splines.length, label: sc.label, def: sc,
      });
      sp.from = this.projectMain(ctrl[0][0], ctrl[0][1], ctrl[0][2]);
      sp.to = this.projectMain(ctrl[ctrl.length - 1][0], ctrl[ctrl.length - 1][1], ctrl[ctrl.length - 1][2]);
      if (sp.to < sp.from) sp.to += 1;
      if (sc.boost) sp.boosts.push({ s: sc.boost * sp.length, lat: 0 });
      this.splines.push(sp);
    }

    // features on the main spline (convert t -> metres)
    const L = this.length;
    for (const r of def.ramps || []) {
      const s0 = r.t * L;
      const gap = !!r.gap;
      const ramp = { s0, s1: s0 + 8, h: gap ? 1.7 : 2.1, w: gap ? def.width - 0.2 : 4.6, gap: r.gap };
      this.main.ramps.push(ramp);
      if (gap) this.main.hazards.push({ s0: ramp.s1 + 3, s1: ramp.s1 + 14, lat0: -def.width - def.shoulder, lat1: def.width + def.shoulder, type: r.gap, river: true });
    }
    for (const h of def.hazards || []) this.main.hazards.push({ s0: h.t0 * L, s1: h.t1 * L, lat0: h.lat0, lat1: h.lat1, type: h.type });
    for (const b of def.boosts || []) this.main.boosts.push({ s: b.t * L, lat: b.lat });

    this.buildVisuals();
  }

  // ---------------------------------------------------------------- geometry helpers
  sample(sp, i) {
    const p = sp.pts;
    return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  }

  /** main-spline t (0..1) of the closest point (used for shortcut endpoints). */
  projectMain(x, y, z) {
    const sp = this.main;
    let best = 0, bd = Infinity;
    for (let i = 0; i < sp.n; i++) {
      const dx = sp.pts[i * 3] - x, dz = sp.pts[i * 3 + 2] - z, dy = sp.pts[i * 3 + 1] - y;
      const d = dx * dx + dz * dz + dy * dy * 4;
      if (d < bd) { bd = d; best = i; }
    }
    return sp.cum[best] / sp.length;
  }

  /** Position on a spline at arc-length s with lateral offset. */
  pointOn(sp, s, lat = 0, out = {}) {
    const L = sp.length;
    if (sp.closed) s = ((s % L) + L) % L;
    else s = Math.max(0, Math.min(L, s));
    // binary search
    let lo = 0, hi = sp.n - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (sp.cum[mid] <= s) lo = mid; else hi = mid;
    }
    let a = lo, b = lo + 1;
    let segEnd;
    if (s >= sp.cum[sp.n - 1]) {
      a = sp.n - 1;
      b = sp.closed ? 0 : sp.n - 1;
      segEnd = sp.closed ? L : sp.cum[sp.n - 1];
    } else segEnd = sp.cum[b];
    const segLen = Math.max(1e-6, segEnd - sp.cum[a]);
    const f = Math.min(1, Math.max(0, (s - sp.cum[a]) / segLen));
    const P = sp.pts, T = sp.tan;
    const x = P[a * 3] + (P[b * 3] - P[a * 3]) * f;
    const y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * f;
    const z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * f;
    let tx = T[a * 2] + (T[b * 2] - T[a * 2]) * f, tz = T[a * 2 + 1] + (T[b * 2 + 1] - T[a * 2 + 1]) * f;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const rx = -tz, rz = tx;
    out.x = x + rx * lat; out.y = y; out.z = z + rz * lat;
    out.tx = tx; out.tz = tz; out.rx = rx; out.rz = rz;
    out.heading = Math.atan2(tx, tz);
    out.idx = a;
    return out;
  }

  /** Point on the main circuit at lap fraction t. */
  pointAt(t, lat = 0, out = {}) {
    return this.pointOn(this.main, t * this.length, lat, out);
  }

  /** Point used by AI/projectiles following a route (branch index or main). */
  routePoint(route, t, lat = 0, out = {}) {
    if (route > 0) {
      const sp = this.splines[route];
      let tt = t;
      if (tt < sp.from - 0.5) tt += 1;
      const f = (tt - sp.from) / (sp.to - sp.from);
      if (f >= 0 && f <= 1) return this.pointOn(sp, f * sp.length, lat * (sp.W / this.main.W), out);
    }
    return this.pointAt(t, lat, out);
  }

  // ---------------------------------------------------------------- physics query
  /**
   * Find the ground under (x,y,z). Fills `out` with:
   * y, lat, halfW, band, surface, progress, spline, wall, wallNx, wallNz, wallDepth,
   * tx,tz (track direction), rx,rz, boost, ramp, rampF
   */
  query(x, y, z, out, radius = 1.1) {
    let nc = 0;
    const cands = this._cands;
    for (const sp of this.splines) {
      const R = sp.W + sp.S + 6, R2 = R * R;
      const P = sp.pts, n = sp.n;
      let inRun = false, bi = -1, bd = Infinity;
      for (let i = 0; i <= n; i++) {
        let ok = false, d2 = 0;
        if (i < n) {
          const dx = x - P[i * 3], dz = z - P[i * 3 + 2];
          d2 = dx * dx + dz * dz;
          ok = d2 < R2 && P[i * 3 + 1] <= y + 3.2;
        }
        if (ok) {
          if (!inRun) { inRun = true; bi = -1; bd = Infinity; }
          if (d2 < bd) { bd = d2; bi = i; }
        } else if (inRun) {
          inRun = false;
          if (nc < cands.length) {
            const c = cands[nc++];
            c.sp = sp; c.i = bi; c.d2 = bd; c.y = P[bi * 3 + 1];
            const lat = (x - P[bi * 3]) * -sp.tan[bi * 2 + 1] + (z - P[bi * 3 + 2]) * sp.tan[bi * 2];
            c.excess = Math.abs(lat) - (sp.W + sp.S) + (sp.isMain ? 0 : 0.5);
          }
        }
      }
    }
    let chosen = null;
    if (nc > 0) {
      let maxY = -Infinity;
      for (let k = 0; k < nc; k++) maxY = Math.max(maxY, cands[k].y);
      for (let k = 0; k < nc; k++) {
        const c = cands[k];
        if (c.y < maxY - 3) continue;
        if (!chosen || c.excess < chosen.excess) chosen = c;
      }
      out.lost = false;
    } else {
      // fell outside every band: snap to the nearest main sample
      const sp = this.main;
      let bi = 0, bd = Infinity;
      for (let i = 0; i < sp.n; i++) {
        const dx = x - sp.pts[i * 3], dz = z - sp.pts[i * 3 + 2], dy = (y - sp.pts[i * 3 + 1]) * 0.5;
        const d = dx * dx + dz * dz + dy * dy;
        if (d < bd) { bd = d; bi = i; }
      }
      chosen = cands[0];
      chosen.sp = sp; chosen.i = bi;
      out.lost = true;
    }

    const sp = chosen.sp, P = sp.pts, T = sp.tan, n = sp.n;
    const i = chosen.i;
    const along = (x - P[i * 3]) * T[i * 2] + (z - P[i * 3 + 2]) * T[i * 2 + 1];
    let a, b, segLen;
    if (along >= 0) {
      a = i; b = sp.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    } else {
      b = i; a = sp.closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    }
    segLen = Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 2] - P[a * 3 + 2]) || 1;
    const along2 = (x - P[a * 3]) * T[a * 2] + (z - P[a * 3 + 2]) * T[a * 2 + 1];
    const f = a === b ? 0 : Math.max(0, Math.min(1, along2 / segLen));
    const cx = P[a * 3] + (P[b * 3] - P[a * 3]) * f;
    const cy = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * f;
    const cz = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * f;
    let tx = T[a * 2] + (T[b * 2] - T[a * 2]) * f, tz = T[a * 2 + 1] + (T[b * 2 + 1] - T[a * 2 + 1]) * f;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const rx = -tz, rz = tx;
    const lat = (x - cx) * rx + (z - cz) * rz;
    let s = sp.cum[a] + f * segLen;
    if (sp.closed) s = s % sp.length;

    out.spline = sp;
    out.tx = tx; out.tz = tz; out.rx = rx; out.rz = rz;
    out.lat = lat;
    out.s = s;
    out.halfW = sp.W;
    out.band = sp.W + sp.S;
    out.y = cy;
    out.progress = sp.isMain ? s / sp.length : (sp.from + (sp.to - sp.from) * (s / sp.length)) % 1;
    const al = Math.abs(lat);
    out.surface = al <= sp.W ? sp.surface : sp.shoulderSurface;
    out.onRoad = al <= sp.W;
    out.boost = false;
    out.ramp = null;
    out.rampF = 0;
    out.hazard = null;
    // walls
    const lim = sp.W + sp.S - radius;
    if (al > lim) {
      out.wall = true;
      const sg = Math.sign(lat);
      out.wallNx = -sg * rx;
      out.wallNz = -sg * rz;
      out.wallDepth = al - lim;
    } else out.wall = false;
    // ramps
    for (const r of sp.ramps) {
      if (s >= r.s0 && s <= r.s1 && al <= r.w) {
        const rf = (s - r.s0) / (r.s1 - r.s0);
        out.y += r.h * rf;
        out.ramp = r;
        out.rampF = rf;
      }
    }
    // hazards
    for (const h of sp.hazards) {
      if (s >= h.s0 && s <= h.s1 && lat >= h.lat0 && lat <= h.lat1) { out.surface = h.type; out.hazard = h; }
    }
    // boost pads
    for (const bp of sp.boosts) {
      if (Math.abs(s - bp.s) < 2.6 && Math.abs(lat - bp.lat) < 2.0) out.boost = true;
    }
    return out;
  }

  /** Grid positions behind the start line. */
  startGrid(count) {
    const out = [];
    for (let k = 0; k < count; k++) {
      const row = Math.floor(k / 2);
      const side = k % 2 === 0 ? -1 : 1;
      const s = -7 - row * 6.5 - (side > 0 ? 3 : 0);
      const p = this.pointOn(this.main, s, side * 3.6);
      out.push({ x: p.x, y: p.y, z: p.z, heading: p.heading });
    }
    return out;
  }

  /** Item box and bolt spawn spots. */
  itemSpots() {
    const spots = [];
    for (const t of this.def.itemRows || []) for (const lat of [-6, -2, 2, 6]) spots.push(this.pointAt(t, lat));
    // one on each shortcut middle
    for (const sp of this.splines.slice(1)) spots.push(this.pointOn(sp, sp.length * 0.62, 0));
    return spots;
  }

  boltSpots() {
    const spots = [];
    for (const b of this.def.bolts || []) {
      for (let k = 0; k < b.n; k++) spots.push(this.pointOn(this.main, b.t * this.length + k * 3.2, b.lat));
    }
    return spots;
  }

  // ---------------------------------------------------------------- terrain
  initDistanceGrid() {
    // spatial hash of coarse spline samples for fast "distance to track" lookups
    this.cell = 24;
    this.hash = new Map();
    for (const sp of this.splines) {
      for (let i = 0; i < sp.n; i += 1) {
        const x = sp.pts[i * 3], z = sp.pts[i * 3 + 2];
        const key = Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell);
        if (!this.hash.has(key)) this.hash.set(key, []);
        this.hash.get(key).push(sp, i);
      }
    }
  }

  /** distance (xz) to the nearest track centre-line sample, minus that spline's band. */
  trackDistance(x, z, maxCells = 3) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    let best = Infinity, bestY = 0, bestBand = 15;
    for (let dx = -maxCells; dx <= maxCells; dx++) {
      for (let dz = -maxCells; dz <= maxCells; dz++) {
        const list = this.hash.get(cx + dx + ',' + (cz + dz));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 2) {
          const sp = list[k], i = list[k + 1];
          const ddx = x - sp.pts[i * 3], ddz = z - sp.pts[i * 3 + 2];
          const d = Math.sqrt(ddx * ddx + ddz * ddz) - (sp.W + sp.S);
          if (d < best || (d < best + 2 && sp.pts[i * 3 + 1] < bestY)) {
            best = Math.min(best, d);
            bestY = sp.pts[i * 3 + 1];
            bestBand = sp.W + sp.S;
          }
        }
      }
    }
    return { d: best, y: bestY, band: bestBand };
  }

  isBridgeTheme() {
    return this.theme.scenery === 'city' || this.theme.scenery === 'cyber';
  }

  naturalHeight(x, z) {
    const sc = this.theme.scenery;
    const r = Math.hypot(x - this.center.x, z - this.center.z);
    const ring = smoothstep(this.radius + 70, this.radius + 260, r);
    const ang = Math.atan2(z - this.center.z, x - this.center.x);
    let h = 0;
    switch (sc) {
      case 'jungle': h = 5 * fbm(x / 55, z / 55, 3) + ring * (45 + 35 * fbm(ang * 3, 1, 5)); break;
      case 'candy': h = 4 * fbm(x / 45, z / 45, 7) + ring * (30 + 25 * fbm(ang * 4, 2, 9)); break;
      case 'volcano': h = 6 * fbm(x / 50, z / 50, 11) - 1.5 + ring * (55 + 40 * fbm(ang * 3, 3, 13)); break;
      case 'snow': h = 7 * fbm(x / 60, z / 60, 17) + 4 + ring * (90 + 70 * fbm(ang * 3.5, 4, 19)); break;
      default: h = 0;
    }
    return h;
  }

  terrainHeight(x, z) {
    if (this.isBridgeTheme()) return -0.4;
    const nat = this.naturalHeight(x, z);
    const t = this.trackDistance(x, z);
    if (t.d === Infinity) return nat;
    let h;
    if (t.d < 1.5) h = t.y - 0.45;
    else h = (t.y - 0.45) + (nat - (t.y - 0.45)) * smoothstep(1.5, 50, t.d);
    // rivers / lava channels
    for (const rv of this.rivers || []) {
      const d = Math.abs((x - rv.x) * rv.nx + (z - rv.z) * rv.nz);
      if (d < rv.w && t.d > 1) h = Math.min(h, rv.y - 1.2 - (1 - d / rv.w) * 2);
    }
    return h;
  }

  // ---------------------------------------------------------------- visuals
  buildVisuals() {
    const th = this.theme;
    const g = this.group;
    // bounds
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < this.main.n; i++) {
      minX = Math.min(minX, this.main.pts[i * 3]); maxX = Math.max(maxX, this.main.pts[i * 3]);
      minZ = Math.min(minZ, this.main.pts[i * 3 + 2]); maxZ = Math.max(maxZ, this.main.pts[i * 3 + 2]);
    }
    this.bounds = { minX, maxX, minZ, maxZ };
    this.center = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    this.radius = Math.max(maxX - minX, maxZ - minZ) / 2;
    this.initDistanceGrid();

    // rivers from gap hazards (perpendicular to the road)
    this.rivers = [];
    for (const h of this.main.hazards) {
      if (!h.river) continue;
      const p = this.pointOn(this.main, (h.s0 + h.s1) / 2, 0);
      this.rivers.push({ x: p.x, z: p.z, y: p.y, nx: p.tx, nz: p.tz, w: (h.s1 - h.s0) / 2 + 1, type: h.type, rx: p.rx, rz: p.rz });
    }

    // sky, fog, lights
    this.sky = makeSky(th.sky, th.sun.dir);
    g.add(this.sky);
    this.fog = new THREE.Fog(th.fog[0], th.fog[1], th.fog[2]);
    this.lights = makeLights(th);
    g.add(this.lights.group);

    this.buildTerrain();
    for (const sp of this.splines) this.buildSplineMeshes(sp);
    this.buildRamps();
    this.buildBoostPads();
    this.buildHazards();
    this.buildStart();
    this.buildObstacles();
    buildScenery(this);
  }

  ribbon(sp, latA, latB, yA, yB, vScale, uSpan, skip) {
    const pos = [], uv = [], idx = [];
    const n = sp.n;
    const segs = sp.closed ? n : n - 1;
    let vtx = 0;
    for (let k = 0; k < segs; k++) {
      const i = k, j = (k + 1) % n;
      if (skip && (skip(i) || skip(j))) continue;
      const si = sp.cum[i], sj = j === 0 && sp.closed ? sp.length : sp.cum[j];
      for (const [q, s] of [[i, si], [j, sj]]) {
        const x = sp.pts[q * 3], y = sp.pts[q * 3 + 1], z = sp.pts[q * 3 + 2];
        const rx = -sp.tan[q * 2 + 1], rz = sp.tan[q * 2];
        pos.push(x + rx * latA, y + yA, z + rz * latA, x + rx * latB, y + yB, z + rz * latB);
        uv.push(0, s / vScale, uSpan, s / vScale);
      }
      idx.push(vtx, vtx + 1, vtx + 2, vtx + 1, vtx + 3, vtx + 2); // counter-clockwise from above -> faces up
      vtx += 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /** true if the point sits on another spline's band at a similar height. */
  insideOther(sp, x, y, z, bandOnly = true) {
    for (const o of this.splines) {
      if (o === sp) continue;
      const P = o.pts;
      const lim = bandOnly ? o.W + o.S + 0.5 : o.W + 0.5;
      for (let i = 0; i < o.n; i++) {
        const dx = x - P[i * 3], dz = z - P[i * 3 + 2];
        if (dx * dx + dz * dz < lim * lim && Math.abs(P[i * 3 + 1] - y) < 3.5) {
          // check lateral (not only radial) distance
          const lat = Math.abs(dx * -o.tan[i * 2 + 1] + dz * o.tan[i * 2]);
          if (lat < lim) return true;
        }
      }
    }
    return false;
  }

  buildSplineMeshes(sp) {
    const th = this.theme;
    const g = this.group;
    const W = sp.W, S = sp.S;
    const side = (i, lat) => {
      const x = sp.pts[i * 3] + -sp.tan[i * 2 + 1] * lat, z = sp.pts[i * 3 + 2] + sp.tan[i * 2] * lat;
      return [x, sp.pts[i * 3 + 1], z];
    };
    // road
    let roadMat;
    if (sp.surface === 'ice') {
      roadMat = new THREE.MeshStandardMaterial({ map: noiseTexture('#cfeeff', 'ice', 0.06), roughness: 0.15, metalness: 0.1, color: '#e6f7ff' });
    } else if (sp.surface === 'dirt') {
      roadMat = new THREE.MeshLambertMaterial({ map: noiseTexture('#8a6a45', 'dirt', 0.16) });
    } else {
      const tex = roadTexture(th);
      roadMat = new THREE.MeshLambertMaterial({ map: tex });
      if (th.scenery === 'cyber') { roadMat.emissive = new THREE.Color('#ffffff'); roadMat.emissiveMap = tex; roadMat.emissiveIntensity = 0.55; }
      if (th.scenery === 'city') { roadMat.emissive = new THREE.Color('#ffffff'); roadMat.emissiveMap = tex; roadMat.emissiveIntensity = 0.12; }
    }
    const mainOther = !sp.isMain;
    const skipRoad = mainOther ? (i) => { const p = this.sample(sp, i); return this.insideOther(sp, p[0], p[1], p[2], false); } : null;
    const road = new THREE.Mesh(this.ribbon(sp, -W, W, 0, 0, W * 4, 1, skipRoad), roadMat);
    road.receiveShadow = true;
    if (mainOther) { roadMat.polygonOffset = true; roadMat.polygonOffsetFactor = -1; roadMat.polygonOffsetUnits = -1; }
    g.add(road);

    // curbs (main only)
    if (sp.isMain) {
      const curbTex = stripeTexture(th.road.edge, 'curb');
      const curbMat = new THREE.MeshLambertMaterial({ map: curbTex });
      for (const sgn of [-1, 1]) {
        const geo = this.ribbon(sp, sgn < 0 ? -W - 1.2 : W, sgn < 0 ? -W : W + 1.2, 0.03, 0.03, 4, 1);
        // rotate UVs so stripes run across the curb
        const uvA = geo.attributes.uv;
        for (let k = 0; k < uvA.count; k++) { const u = uvA.getX(k), v = uvA.getY(k); uvA.setXY(k, v, u); }
        const m = new THREE.Mesh(geo, curbMat);
        m.receiveShadow = true;
        g.add(m);
      }
    }

    // shoulders
    const shTex = sp.shoulderSurface === 'lava' ? null : noiseTexture(th.shoulder || '#5aa83a', 'sh' + th.scenery, 0.14);
    const shMat = sp.shoulderSurface === 'lava'
      ? new THREE.MeshBasicMaterial({ color: '#ff5a00', toneMapped: false, map: noiseTexture('#ff7a1a', 'lava', 0.25) })
      : new THREE.MeshLambertMaterial({ map: shTex });
    if (sp.shoulderSurface === 'lava') this.animated.push((t) => { shMat.map.offset.y = t * 0.1; });
    const skipSh = sp.isMain ? null : (i) => { const p = this.sample(sp, i); return this.insideOther(sp, p[0], p[1], p[2], true); };
    for (const sgn of [-1, 1]) {
      const a = sp.isMain ? W + 1.2 : W, b = W + S;
      const geo = this.ribbon(sp, sgn < 0 ? -b : a, sgn < 0 ? -a : b, -0.02, -0.02, 10, 1, skipSh);
      const m = new THREE.Mesh(geo, shMat);
      m.receiveShadow = true;
      g.add(m);
    }

    // walls (skip where another spline joins)
    const wallH = th.wall.style === 'rock' ? 1.8 : th.wall.style === 'snow' ? 1.5 : 1.3;
    const wallMat = this.wallMaterial(th.wall);
    for (const sgn of [-1, 1]) {
      const lat = sgn * (W + S);
      const skip = (i) => { const p = side(i, lat); return this.insideOther(sp, p[0], p[1], p[2], true); };
      const geo = this.ribbon(sp, lat, lat, 0, wallH, 6, 1, skip);
      // vertical ribbon: fix position for top edge (ribbon builds 2 points per sample; adjust second's lateral equal)
      const wall = new THREE.Mesh(geo, wallMat);
      wall.castShadow = true;
      wall.receiveShadow = true;
      g.add(wall);
      // glowing top rail for neon/cyber, wooden rail for fences
      const railColor = th.wall.colors[sgn < 0 ? 0 : 1];
      const railMat = (th.wall.style === 'neon' || th.wall.style === 'cyber' || th.wall.style === 'rock')
        ? new THREE.MeshBasicMaterial({ color: railColor, toneMapped: false })
        : new THREE.MeshLambertMaterial({ color: railColor });
      const rail = new THREE.Mesh(this.ribbon(sp, lat - 0.25, lat + 0.25, wallH, wallH, 6, 1, skip), railMat);
      g.add(rail);
      // deck skirt down from the road edge
      const skirtMat = new THREE.MeshLambertMaterial({ color: this.isBridgeTheme() ? '#3a3355' : th.shoulder || '#444' });
      const skirt = new THREE.Mesh(this.ribbon(sp, lat, lat, 0, -1.6, 6, 1), skirtMat);
      skirt.material.side = THREE.DoubleSide;
      g.add(skirt);
    }

    // pillars under elevated parts
    const pillarMat = new THREE.MeshLambertMaterial({ color: this.isBridgeTheme() ? '#463d6b' : '#5a4a40' });
    const pillarGeo = new THREE.CylinderGeometry(1.3, 1.6, 1, 10);
    for (let i = 0; i < sp.n; i += 9) {
      const p = this.sample(sp, i);
      const ground = this.terrainHeight(p[0], p[2]);
      const hgt = p[1] - 1.6 - ground;
      if (hgt < 2) continue;
      // don't put pillars on top of another road below
      let blocked = false;
      for (const o of this.splines) {
        for (let k = 0; k < o.n; k += 2) {
          const dx = p[0] - o.pts[k * 3], dz = p[2] - o.pts[k * 3 + 2];
          if (o.pts[k * 3 + 1] < p[1] - 4 && dx * dx + dz * dz < (o.W + o.S + 3) ** 2) { blocked = true; break; }
        }
        if (blocked) break;
      }
      if (blocked) continue;
      const m = new THREE.Mesh(pillarGeo, pillarMat);
      m.scale.y = hgt;
      m.position.set(p[0], ground + hgt / 2, p[2]);
      m.castShadow = true;
      g.add(m);
    }

    // fix vertical ribbons: ribbon() offsets laterally per vertex pair; for walls latA == latB so both points coincide in xz — correct.
  }

  wallMaterial(w) {
    switch (w.style) {
      case 'neon':
        return new THREE.MeshLambertMaterial({ map: stripeTexture(['#2a2244', '#3a2f5e'], 'neonwall'), side: THREE.DoubleSide });
      case 'fence':
        return new THREE.MeshLambertMaterial({
          side: THREE.DoubleSide,
          map: canvasTexture('fence', 128, 64, (gg, ww, hh) => {
            gg.fillStyle = '#8b5a2b'; gg.fillRect(0, 0, ww, hh);
            gg.fillStyle = '#6b4220';
            for (let x = 0; x < ww; x += 16) gg.fillRect(x, 0, 3, hh);
            gg.fillStyle = '#a8743d'; gg.fillRect(0, 8, ww, 6); gg.fillRect(0, hh - 16, ww, 6);
          }),
        });
      case 'candy':
        return new THREE.MeshLambertMaterial({ map: diagonalStripes(w.colors[0], w.colors[1]), side: THREE.DoubleSide });
      case 'rock':
        return new THREE.MeshLambertMaterial({ map: noiseTexture('#4a3530', 'rockwall', 0.25), side: THREE.DoubleSide });
      case 'snow':
        return new THREE.MeshLambertMaterial({ map: noiseTexture('#f4f9ff', 'snowwall', 0.06), side: THREE.DoubleSide });
      case 'cyber':
        return new THREE.MeshBasicMaterial({ color: '#00f5d4', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
      default:
        return new THREE.MeshLambertMaterial({ color: '#888', side: THREE.DoubleSide });
    }
  }

  buildTerrain() {
    const th = this.theme;
    if (this.isBridgeTheme()) {
      const size = 2400;
      const tex = th.scenery === 'cyber'
        ? canvasTexture('cybergrid', 256, 256, (gg, w, h) => {
          gg.fillStyle = '#07031a'; gg.fillRect(0, 0, w, h);
          gg.strokeStyle = '#ff00a8'; gg.globalAlpha = 0.55; gg.lineWidth = 3;
          gg.strokeRect(0, 0, w, h);
          gg.strokeStyle = '#00f5d4'; gg.globalAlpha = 0.25; gg.lineWidth = 1;
          gg.beginPath(); gg.moveTo(w / 2, 0); gg.lineTo(w / 2, h); gg.moveTo(0, h / 2); gg.lineTo(w, h / 2); gg.stroke();
        })
        : canvasTexture('cityground', 256, 256, (gg, w, h) => {
          gg.fillStyle = '#3b2f5c'; gg.fillRect(0, 0, w, h);
          gg.fillStyle = '#4a3c70'; gg.fillRect(8, 8, w - 16, h - 16);
          gg.fillStyle = '#56478a';
          for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) gg.fillRect(16 + i * 58, 16 + j * 58, 50, 50);
        });
      tex.repeat.set(size / 40, size / 40);
      const mat = new THREE.MeshLambertMaterial({ map: tex });
      if (th.scenery === 'cyber') { mat.emissive = new THREE.Color('#ffffff'); mat.emissiveMap = tex; mat.emissiveIntensity = 0.8; }
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(this.center.x, -0.45, this.center.z);
      ground.receiveShadow = true;
      this.group.add(ground);
      this.terrain = null;
      return;
    }
    const margin = 330;
    const minX = this.bounds.minX - margin, maxX = this.bounds.maxX + margin;
    const minZ = this.bounds.minZ - margin, maxZ = this.bounds.maxZ + margin;
    const cell = 5;
    const nx = Math.ceil((maxX - minX) / cell) + 1, nz = Math.ceil((maxZ - minZ) / cell) + 1;
    const heights = new Float32Array(nx * nz);
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const pal = {
      jungle: ['#2f6b22', '#4f9a31', '#6fbf3f', '#8a6a45'],
      candy: ['#ff9ccf', '#b5f0d8', '#ffd6ef', '#fff2a8'],
      volcano: ['#1e1210', '#3a2620', '#5a3a2c', '#ff5a00'],
      snow: ['#cfe3f5', '#eef6ff', '#ffffff', '#8fa3b8'],
    }[th.scenery] || ['#555', '#666', '#777', '#888'];
    const cols = pal.map((c) => new THREE.Color(c));
    const tmp = new THREE.Color();
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = minX + i * cell, z = minZ + j * cell;
        const h = this.terrainHeight(x, z);
        const k = j * nx + i;
        heights[k] = h;
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        const n = fbm(x / 30, z / 30, 99);
        tmp.copy(cols[0]).lerp(cols[1], smoothstep(-0.4, 0.4, n));
        if (th.scenery === 'snow') tmp.lerp(cols[3], smoothstep(30, 90, h) * 0.6);
        if (th.scenery === 'volcano' && h < -2.5) tmp.copy(cols[3]);
        if (th.scenery === 'candy') tmp.lerp(cols[2], smoothstep(0.2, 0.5, fbm(x / 18, z / 18, 5)));
        if (th.scenery === 'jungle') tmp.lerp(cols[2], smoothstep(10, 50, h) * 0.5);
        col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
      }
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.terrain = { minX, minZ, cell, nx, nz, heights };

    // lava lake / water level planes
    if (th.scenery === 'volcano') {
      const lavaTex = noiseTexture('#ff6a00', 'lavaplane', 0.3);
      lavaTex.repeat.set(30, 30);
      const lava = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), new THREE.MeshBasicMaterial({ map: lavaTex, color: '#ff7a2a', toneMapped: false }));
      lava.rotation.x = -Math.PI / 2;
      lava.position.set((minX + maxX) / 2, -3.2, (minZ + maxZ) / 2);
      this.group.add(lava);
      this.animated.push((t) => { lavaTex.offset.set(t * 0.01, t * 0.02); });
    }
  }

  /** bilinear terrain height (scenery placement). */
  groundAt(x, z) {
    const T = this.terrain;
    if (!T) return -0.4;
    const fx = (x - T.minX) / T.cell, fz = (z - T.minZ) / T.cell;
    const i = Math.max(0, Math.min(T.nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(T.nz - 2, Math.floor(fz)));
    const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j));
    const h = T.heights;
    const a = h[j * T.nx + i], b = h[j * T.nx + i + 1], c = h[(j + 1) * T.nx + i], d = h[(j + 1) * T.nx + i + 1];
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }

  buildRamps() {
    const mat = new THREE.MeshLambertMaterial({ map: diagonalStripes('#ffd23f', '#2b2d42') });
    const sideMat = new THREE.MeshLambertMaterial({ color: '#2b2d42' });
    for (const r of this.main.ramps) {
      const pos = [], uv = [], idx = [];
      const steps = 6;
      const pts = [];
      for (let k = 0; k <= steps; k++) {
        const s = r.s0 + ((r.s1 - r.s0) * k) / steps;
        const p = this.pointOn(this.main, s, 0);
        pts.push({ p, h: (r.h * k) / steps });
      }
      // top surface
      let v = 0;
      for (let k = 0; k < steps; k++) {
        const A = pts[k], B = pts[k + 1];
        for (const Q of [A, B]) {
          pos.push(Q.p.x - Q.p.rx * r.w, Q.p.y + Q.h + 0.02, Q.p.z - Q.p.rz * r.w, Q.p.x + Q.p.rx * r.w, Q.p.y + Q.h + 0.02, Q.p.z + Q.p.rz * r.w);
        }
        uv.push(0, k / 2, r.w / 2, k / 2, 0, (k + 1) / 2, r.w / 2, (k + 1) / 2);
        idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        v += 4;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.material.side = THREE.DoubleSide;
      m.receiveShadow = true;
      m.castShadow = true;
      this.group.add(m);
      // back face + sides
      const lip = pts[steps];
      const back = new THREE.Mesh(new THREE.PlaneGeometry(r.w * 2, r.h), sideMat);
      back.position.set(lip.p.x, lip.p.y + r.h / 2, lip.p.z);
      back.rotation.y = lip.p.heading;
      back.material.side = THREE.DoubleSide;
      this.group.add(back);
      for (const sg of [-1, 1]) {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0); shape.lineTo(r.s1 - r.s0, 0); shape.lineTo(r.s1 - r.s0, r.h); shape.lineTo(0, 0);
        const sgeo = new THREE.ShapeGeometry(shape);
        const sm = new THREE.Mesh(sgeo, sideMat);
        const p0 = pts[0].p;
        sm.position.set(p0.x + p0.rx * r.w * sg, p0.y + 0.02, p0.z + p0.rz * r.w * sg);
        sm.rotation.y = p0.heading - Math.PI / 2;
        sm.material.side = THREE.DoubleSide;
        this.group.add(sm);
      }
    }
  }

  buildBoostPads() {
    const tex = chevronTexture('#00f5ff');
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, color: '#7ffcff', depthWrite: false });
    this.animated.push((t) => { tex.offset.y = -t * 1.6; });
    const geo = new THREE.PlaneGeometry(3.6, 5.2);
    for (const sp of this.splines) {
      for (const b of sp.boosts) {
        const p = this.pointOn(sp, b.s, b.lat);
        const m = new THREE.Mesh(geo, mat);
        m.rotation.order = 'YXZ';
        m.rotation.y = p.heading;
        m.rotation.x = -Math.PI / 2;
        m.position.set(p.x, p.y + 0.06, p.z);
        m.renderOrder = 3;
        this.group.add(m);
      }
    }
  }

  buildHazards() {
    for (const sp of this.splines) {
      for (const h of sp.hazards) {
        const style = SURFACE_STYLE[h.type] || SURFACE_STYLE.mud;
        const tex = noiseTexture(style.color, 'hz' + h.type, 0.25);
        const mat = h.type === 'lava'
          ? new THREE.MeshBasicMaterial({ map: tex, color: '#ffb070', toneMapped: false })
          : new THREE.MeshStandardMaterial({ map: tex, color: style.color, emissive: style.emissive, emissiveIntensity: style.ei, transparent: style.opacity < 1, opacity: style.opacity, roughness: h.type === 'ice' || h.type === 'water' || h.type === 'oil' ? 0.1 : 0.8, metalness: 0.1 });
        if (h.type === 'lava' || h.type === 'water') this.animated.push((t) => { tex.offset.set(t * 0.05, t * 0.15); });
        // build a ribbon slice
        const pos = [], uv = [], idx = [];
        const steps = Math.max(2, Math.ceil((h.s1 - h.s0) / 1.5));
        let v = 0;
        for (let k = 0; k <= steps; k++) {
          const s = h.s0 + ((h.s1 - h.s0) * k) / steps;
          const pa = this.pointOn(sp, s, h.lat0), pb = this.pointOn(sp, s, h.lat1);
          pos.push(pa.x, pa.y + 0.05, pa.z, pb.x, pb.y + 0.05, pb.z);
          uv.push(0, s / 6, (h.lat1 - h.lat0) / 6, s / 6);
          if (k < steps) { idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
          v += 2;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, mat);
        m.material.side = THREE.DoubleSide;
        m.renderOrder = 2;
        m.material.polygonOffset = true;
        m.material.polygonOffsetFactor = -2;
        this.group.add(m);
      }
    }
    // rivers continuing beyond the road
    for (const rv of this.rivers) {
      const style = SURFACE_STYLE[rv.type] || SURFACE_STYLE.water;
      const tex = noiseTexture(style.color, 'river' + rv.type, 0.25);
      tex.repeat.set(1, 30);
      const mat = rv.type === 'lava' ? new THREE.MeshBasicMaterial({ map: tex, color: '#ff9a50', toneMapped: false })
        : new THREE.MeshStandardMaterial({ map: tex, color: style.color, emissive: style.emissive, emissiveIntensity: style.ei, roughness: 0.15, transparent: true, opacity: 0.9 });
      this.animated.push((t) => { tex.offset.y = -t * 0.3; });
      const len = 700;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(rv.w * 2 - 1, len), mat);
      m.rotation.order = 'YXZ';
      m.rotation.y = Math.atan2(rv.rx, rv.rz);
      m.rotation.x = -Math.PI / 2;
      m.position.set(rv.x, rv.y - 1.1, rv.z);
      this.group.add(m);
    }
  }

  buildStart() {
    const p = this.pointAt(0, 0);
    const W = this.main.W, S = this.main.S;
    // checkered line
    const line = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 2.4), new THREE.MeshLambertMaterial({ map: checkerTexture('#ffffff', '#111111', 8) }));
    line.material.map.repeat.set(W / 1.2, 1);
    line.rotation.order = 'YXZ';
    line.rotation.y = p.heading;
    line.rotation.x = -Math.PI / 2;
    line.position.set(p.x, p.y + 0.05, p.z);
    line.renderOrder = 2;
    this.group.add(line);
    // gantry arch
    const th = this.theme;
    const span = W + S + 1;
    const pillarMat = new THREE.MeshLambertMaterial({ color: '#2b2d42' });
    const g = new THREE.Group();
    for (const sg of [-1, 1]) {
      const pl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9, 1.2), pillarMat);
      pl.position.set(sg * span, 4.5, 0);
      pl.castShadow = true;
      g.add(pl);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 1.2, 2.4, 1.2), [
      pillarMat, pillarMat, pillarMat, pillarMat,
      new THREE.MeshBasicMaterial({ map: textTexture('TURBO PALS', { color: '#ffd23f', bg: '#1b0f3b', glow: '#ff7b00', w: 1024, h: 128, size: 92 }), toneMapped: false }),
      new THREE.MeshBasicMaterial({ map: textTexture('FINISH', { color: '#ffffff', bg: '#1b0f3b', glow: th.wall.colors[0], w: 1024, h: 128, size: 92 }), toneMapped: false }),
    ]);
    beam.position.y = 9;
    beam.castShadow = true;
    g.add(beam);
    const lights = new THREE.Mesh(new THREE.BoxGeometry(span * 2, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: th.wall.colors[0], toneMapped: false }));
    lights.position.y = 7.65;
    g.add(lights);
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.heading;
    this.group.add(g);
    this.gantry = g;
  }

  buildObstacles() {
    const add = (sp, s, lat, o) => {
      const p = this.pointOn(sp, s, lat);
      const mesh = buildObstacleMesh(o.type, this.theme);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = p.heading;
      this.group.add(mesh);
      this.obstacles.push({
        x: p.x, y: p.y, z: p.z, r: o.r, type: o.type, mesh,
        bx: p.x - p.rx * lat, bz: p.z - p.rz * lat, lat, rx: p.rx, rz: p.rz,
        move: o.move || null, phase: Math.random() * Math.PI * 2,
      });
    };
    for (const o of this.def.obstacles || []) add(this.main, o.t * this.length, o.lat, o);
    for (const sp of this.splines.slice(1)) for (const o of sp.def.obstacles || []) add(sp, o.f * sp.length, o.lat, o);
  }

  update(dt) {
    this.time += dt;
    for (const fn of this.animated) fn(this.time, dt);
    for (const o of this.obstacles) {
      if (o.move) {
        const lat = o.lat + Math.sin(this.time * o.move.speed + o.phase) * o.move.amp;
        o.x = o.bx + o.rx * lat;
        o.z = o.bz + o.rz * lat;
        o.mesh.position.x = o.x;
        o.mesh.position.z = o.z;
        if (o.type === 'snowball' || o.type === 'boulder') o.mesh.rotation.z = -lat * 0.6;
      }
      if (o.mesh.userData.spin) o.mesh.rotation.y += dt * o.mesh.userData.spin;
    }
  }

  /** 2D polylines for the minimap. */
  minimap() {
    const lines = this.splines.map((sp) => {
      const pts = [];
      for (let i = 0; i < sp.n; i += 2) pts.push([sp.pts[i * 3], sp.pts[i * 3 + 2]]);
      if (sp.closed) pts.push([sp.pts[0], sp.pts[2]]);
      return { pts, main: sp.isMain };
    });
    return { lines, bounds: this.bounds };
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    });
  }
}
