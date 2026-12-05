// Helper that collects primitive parts and merges them per material to keep draw calls low.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonGradient } from '../engine/textures.js';

const matCache = new Map();

// Opaque, non-emissive toon / glow materials differ only by colour, so the Builder merges all of
// them into ONE mesh with per-vertex colours. A kart + driver drops from ~30 draw calls to ~8.
function vcBase(kind, side) {
  const key = `vc|${kind}|${side}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = kind === 'toon'
    ? new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonGradient(), vertexColors: true, side })
    : new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false, side });
  matCache.set(key, m);
  return m;
}

export function toonMat(color, opts = {}) {
  const key = `toon|${color}|${opts.emissive || ''}|${opts.ei || 0}|${opts.opacity ?? 1}|${opts.side || 0}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap: toonGradient(),
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0),
    emissiveIntensity: opts.ei ?? (opts.emissive ? 1 : 0),
    transparent: (opts.opacity ?? 1) < 1,
    opacity: opts.opacity ?? 1,
    side: opts.side || THREE.FrontSide,
  });
  if (!m.transparent && !opts.emissive) m.userData.vc = vcBase('toon', m.side);
  matCache.set(key, m);
  return m;
}

export function glowMat(color, opacity = 1) {
  const key = `glow|${color}|${opacity}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false });
  if (!m.transparent) m.userData.vc = vcBase('glow', m.side);
  matCache.set(key, m);
  return m;
}

export function glassMat(color = '#bfe9ff', opacity = 0.35) {
  const key = `glass|${color}|${opacity}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshPhongMaterial({ color, transparent: true, opacity, shininess: 120, specular: 0xffffff, depthWrite: false });
  matCache.set(key, m);
  return m;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();

export class Builder {
  constructor() {
    this.groups = new Map();
  }

  /**
   * Add a geometry. t = { p:[x,y,z], r:[rx,ry,rz], s:[sx,sy,sz] | number }
   * mat: material instance (parts sharing a material are merged).
   */
  add(geo, mat, t = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const p = t.p || [0, 0, 0];
    const r = t.r || [0, 0, 0];
    const s = typeof t.s === 'number' ? [t.s, t.s, t.s] : t.s || [1, 1, 1];
    tmpM.compose(tmpP.set(...p), tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2])), tmpS.set(...s));
    g.applyMatrix4(tmpM);
    let target = mat;
    if (mat.userData.vc) {
      // bake the material colour into the vertices and share one vertex-coloured material
      target = mat.userData.vc;
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3);
      const c = mat.color;
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    if (!this.groups.has(target)) this.groups.set(target, []);
    this.groups.get(target).push(g);
    return this;
  }

  build({ castShadow = true } = {}) {
    const group = new THREE.Group();
    for (const [mat, geos] of this.groups) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow && !mat.transparent;
      mesh.receiveShadow = false;
      group.add(mesh);
    }
    return group;
  }
}

// Shared primitive geometries
export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(0.5, 16, 12),
  sphereLo: new THREE.SphereGeometry(0.5, 10, 8),
  hemi: new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cylLo: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cone: new THREE.ConeGeometry(0.5, 1, 14),
  coneLo: new THREE.ConeGeometry(0.5, 1, 6),
  torus: new THREE.TorusGeometry(0.5, 0.12, 8, 20),
  capsule: new THREE.CapsuleGeometry(0.5, 1, 6, 12),
  rbox: roundedBox(1, 1, 1, 0.18),
};

export function roundedBox(w, h, d, r) {
  // Simple rounded box: box with chamfered edges via scaled sphere-ish lathe is heavy; use extrude.
  const shape = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.6, bevelSegments: 3, curveSegments: 6 });
  geo.translate(0, 0, -(d - r * 2) / 2);
  geo.computeVertexNormals();
  return geo;
}
