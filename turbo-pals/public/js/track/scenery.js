// Themed decoration for each track (instanced for performance) + obstacle meshes.
import * as THREE from 'three';
import { Builder, G, toonMat, glowMat, glassMat } from '../models/builder.js';
import { windowsTexture, textTexture, stripeTexture, diagonalStripes, canvasTexture, rng } from '../engine/textures.js';

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const sc = new THREE.Vector3();

/** Turn a merged-prop group into instanced meshes placed at `list` [{x,y,z,ry,s,sy}] */
function instance(group, prop, list) {
  if (!list.length) return;
  prop.updateMatrixWorld(true);
  prop.traverse((child) => {
    if (!child.isMesh) return;
    const im = new THREE.InstancedMesh(child.geometry, child.material, list.length);
    list.forEach((t, i) => {
      m4.compose(v.set(t.x, t.y, t.z), q.setFromEuler(e.set(t.rx || 0, t.ry || 0, t.rz || 0)), sc.set(t.s, t.sy ?? t.s, t.s));
      m4.multiply(child.matrixWorld);
      im.setMatrixAt(i, m4);
    });
    im.castShadow = child.castShadow;
    im.receiveShadow = false;
    im.computeBoundingSphere();
    group.add(im);
  });
}

function scatter(c, count, minD, maxD, opts = {}) {
  const rand = rng(opts.seed || 1234);
  const out = [];
  const b = c.bounds;
  const margin = opts.margin ?? 200;
  let tries = 0;
  while (out.length < count && tries < count * 25) {
    tries++;
    const x = b.minX - margin + rand() * (b.maxX - b.minX + margin * 2);
    const z = b.minZ - margin + rand() * (b.maxZ - b.minZ + margin * 2);
    const td = c.trackDistance(x, z, 4);
    const d = td.d;
    if (d < minD || d > maxD) continue;
    if (opts.notOnRiver && c.rivers.some((rv) => Math.abs((x - rv.x) * rv.nx + (z - rv.z) * rv.nz) < rv.w + 4)) continue;
    const y = c.groundAt(x, z);
    if (opts.minY !== undefined && y < opts.minY) continue;
    out.push({ x, y, z, ry: rand() * Math.PI * 2, s: (opts.s0 ?? 1) + rand() * ((opts.s1 ?? 1) - (opts.s0 ?? 1)), r: rand() });
  }
  return out;
}

/** points along the track edge, every `every` metres, outside the walls. */
function alongTrack(c, every, offset, both = true, phase = 0) {
  const out = [];
  const sp = c.main;
  for (let s = phase; s < sp.length; s += every) {
    for (const sg of both ? [-1, 1] : [1]) {
      const p = c.pointOn(sp, s, sg * (sp.W + sp.S + offset));
      if (c.trackDistance(p.x, p.z, 2).d < offset - 1.5) continue; // too close to another part of the track
      out.push({ x: p.x, y: p.y, z: p.z, ry: p.heading + (sg < 0 ? Math.PI / 2 : -Math.PI / 2), s: 1, side: sg });
    }
  }
  return out;
}

// ---------------------------------------------------------------- props
function palmTree() {
  const b = new Builder();
  const trunk = toonMat('#8b5a2b');
  for (let i = 0; i < 6; i++) b.add(G.cylLo, trunk, { p: [i * i * 0.04, 1 + i * 1.6, 0], r: [0, 0, -0.06 * i], s: [0.5 - i * 0.03, 1.7, 0.5 - i * 0.03] });
  const leaf = toonMat('#2fa84f');
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    b.add(G.sphereLo, leaf, { p: [1.0 + Math.cos(a) * 1.8, 10.0, Math.sin(a) * 1.8], r: [0, -a, 0.45], s: [3.8, 0.25, 1.1] });
  }
  b.add(G.sphereLo, toonMat('#6b3e1e'), { p: [1.1, 9.4, 0], s: 0.6 });
  return b.build();
}

function broadTree(color = '#3c9a3a') {
  const b = new Builder();
  b.add(G.cylLo, toonMat('#6b4423'), { p: [0, 2.5, 0], s: [0.8, 5, 0.8] });
  const l = toonMat(color);
  b.add(G.sphereLo, l, { p: [0, 7, 0], s: [6, 5, 6] });
  b.add(G.sphereLo, l, { p: [2, 6, 1], s: [4, 3.5, 4] });
  b.add(G.sphereLo, l, { p: [-2, 6.3, -1], s: [4, 3.5, 4] });
  return b.build();
}

function pineTree() {
  const b = new Builder();
  b.add(G.cylLo, toonMat('#5a3a1e'), { p: [0, 1.2, 0], s: [0.7, 2.4, 0.7] });
  const green = toonMat('#1f5e43');
  const snow = toonMat('#ffffff');
  for (let i = 0; i < 3; i++) {
    b.add(G.coneLo, green, { p: [0, 3.5 + i * 2.4, 0], s: [5.5 - i * 1.4, 4, 5.5 - i * 1.4] });
    b.add(G.coneLo, snow, { p: [0, 4.6 + i * 2.4, 0], s: [2.6 - i * 0.6, 1.8, 2.6 - i * 0.6] });
  }
  return b.build();
}

function rock(color = '#7b7b85') {
  const b = new Builder();
  b.add(new THREE.DodecahedronGeometry(1, 0), toonMat(color), { p: [0, 0.6, 0], s: [1.6, 1.1, 1.3] });
  return b.build();
}

function bush(color = '#2f8f3a') {
  const b = new Builder();
  const m = toonMat(color);
  b.add(G.sphereLo, m, { p: [0, 0.8, 0], s: [2.4, 1.8, 2.4] });
  b.add(G.sphereLo, m, { p: [1.1, 0.6, 0.3], s: [1.6, 1.3, 1.6] });
  return b.build();
}

function flower() {
  const b = new Builder();
  b.add(G.cylLo, toonMat('#2f8f3a'), { p: [0, 2, 0], s: [0.2, 4, 0.2] });
  const petal = toonMat('#ff5db1');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.add(G.sphereLo, petal, { p: [Math.cos(a) * 0.9, 4.2, Math.sin(a) * 0.9], s: [1.2, 0.3, 1.2] });
  }
  b.add(G.sphereLo, toonMat('#ffd23f'), { p: [0, 4.3, 0], s: 0.8 });
  return b.build();
}

function ruinPillar() {
  const b = new Builder();
  const stone = toonMat('#9c9a7a');
  b.add(G.box, stone, { p: [0, 0.4, 0], s: [2.4, 0.8, 2.4] });
  b.add(G.cylLo, stone, { p: [0, 4, 0], s: [1.5, 6.5, 1.5] });
  b.add(G.box, toonMat('#7f7d60'), { p: [0, 7.5, 0], s: [2.2, 0.6, 2.2] });
  b.add(G.sphereLo, toonMat('#3c8f3a'), { p: [0.6, 6.5, 0.6], s: [1.2, 1, 1.2] });
  return b.build();
}

function lollipop(color) {
  const b = new Builder();
  b.add(G.cylLo, toonMat('#ffffff'), { p: [0, 3, 0], s: [0.35, 6, 0.35] });
  const swirl = new THREE.MeshToonMaterial({ map: canvasTexture('swirl' + color, 128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = color; g.lineWidth = 12;
    g.beginPath();
    for (let a = 0; a < Math.PI * 8; a += 0.1) { const r = a * 2.4; g.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
    g.stroke();
  }) });
  b.add(G.cyl, swirl, { p: [0, 7.5, 0], r: [Math.PI / 2, 0, 0], s: [4, 0.6, 4] });
  return b.build();
}

function candyCane() {
  const b = new Builder();
  const m = new THREE.MeshToonMaterial({ map: diagonalStripes('#ff3b6b', '#ffffff') });
  b.add(G.cyl, m, { p: [0, 3.5, 0], s: [0.7, 7, 0.7] });
  b.add(new THREE.TorusGeometry(1.2, 0.35, 8, 16, Math.PI), m, { p: [1.2, 7, 0], s: 1 });
  return b.build();
}

function cupcake(color) {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(1.6, 1.2, 1.8, 12), toonMat('#ffd6a5'), { p: [0, 0.9, 0], s: 1 });
  b.add(G.hemi, toonMat(color), { p: [0, 1.7, 0], s: [3.6, 2.6, 3.6] });
  b.add(G.sphereLo, toonMat('#ff2d55'), { p: [0, 3.1, 0], s: 0.6 });
  return b.build();
}

function gumdropProp(color) {
  const b = new Builder();
  b.add(G.hemi, toonMat(color, { emissive: color, ei: 0.15 }), { p: [0, 0, 0], s: [3, 3.6, 3] });
  return b.build();
}

function cottonTree(color) {
  const b = new Builder();
  b.add(G.cylLo, toonMat('#fff1d6'), { p: [0, 2.5, 0], s: [0.4, 5, 0.4] });
  const m = toonMat(color);
  b.add(G.sphereLo, m, { p: [0, 6.5, 0], s: 4.5 });
  b.add(G.sphereLo, m, { p: [1.6, 5.8, 0.5], s: 3 });
  b.add(G.sphereLo, m, { p: [-1.4, 6, -0.6], s: 3.2 });
  return b.build();
}

function donutArch() {
  const b = new Builder();
  b.add(new THREE.TorusGeometry(5, 1.6, 10, 24), toonMat('#e8a965'), { p: [0, 5, 0], s: 1 });
  b.add(new THREE.TorusGeometry(5, 1.65, 10, 24, Math.PI), toonMat('#ff7eb6'), { p: [0, 5, 0.1], s: 1 });
  return b.build();
}

function deadTree() {
  const b = new Builder();
  const m = toonMat('#2a1d18');
  b.add(G.cylLo, m, { p: [0, 2.5, 0], s: [0.5, 5, 0.5] });
  b.add(G.cylLo, m, { p: [0.8, 4.5, 0], r: [0, 0, -0.8], s: [0.25, 2.4, 0.25] });
  b.add(G.cylLo, m, { p: [-0.7, 3.8, 0.2], r: [0.2, 0, 0.9], s: [0.22, 2, 0.22] });
  return b.build();
}

function lavaCrystal() {
  const b = new Builder();
  b.add(new THREE.OctahedronGeometry(1, 0), glowMat('#ff7a1a'), { p: [0, 1.5, 0], s: [0.8, 2, 0.8] });
  b.add(new THREE.OctahedronGeometry(1, 0), glowMat('#ffb000'), { p: [0.9, 1, 0.3], r: [0, 0, -0.4], s: [0.5, 1.2, 0.5] });
  return b.build();
}

function iceCrystal() {
  const b = new Builder();
  const m = glassMat('#9fdcff', 0.55);
  b.add(new THREE.OctahedronGeometry(1, 0), m, { p: [0, 2, 0], s: [1, 2.6, 1] });
  b.add(new THREE.OctahedronGeometry(1, 0), m, { p: [1.1, 1.2, 0.3], r: [0, 0, -0.5], s: [0.6, 1.6, 0.6] });
  return b.build();
}

function snowman() {
  const b = new Builder();
  const w = toonMat('#ffffff');
  b.add(G.sphere, w, { p: [0, 1.2, 0], s: 2.4 });
  b.add(G.sphere, w, { p: [0, 2.9, 0], s: 1.7 });
  b.add(G.sphere, w, { p: [0, 4.1, 0], s: 1.2 });
  b.add(G.cone, toonMat('#ff8a1f'), { p: [0, 4.1, 0.75], r: [Math.PI / 2, 0, 0], s: [0.25, 0.7, 0.25] });
  b.add(G.cyl, toonMat('#1b1033'), { p: [0, 4.85, 0], s: [0.9, 0.7, 0.9] });
  b.add(G.cyl, toonMat('#1b1033'), { p: [0, 4.55, 0], s: [1.4, 0.08, 1.4] });
  b.add(G.torus, toonMat('#e63946'), { p: [0, 3.55, 0], r: [Math.PI / 2, 0, 0], s: [1.5, 1.5, 1.5] });
  return b.build();
}

function building(tex, color) {
  const b = new Builder();
  const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.9, color });
  b.add(G.box, mat, { p: [0, 0.5, 0], s: 1 });
  b.add(G.box, toonMat('#1b1530'), { p: [0, 1.02, 0], s: [1.04, 0.04, 1.04] });
  return b.build({ castShadow: false });
}

function streetLamp(color) {
  const b = new Builder();
  b.add(G.cylLo, toonMat('#2b2d42'), { p: [0, 3.5, 0], s: [0.25, 7, 0.25] });
  b.add(G.box, toonMat('#2b2d42'), { p: [0, 7, 1], s: [0.25, 0.25, 2] });
  b.add(G.sphereLo, glowMat(color), { p: [0, 6.8, 1.9], s: [0.7, 0.4, 0.7] });
  return b.build();
}

function cyberTower(color) {
  const b = new Builder();
  b.add(G.box, toonMat('#0d0826'), { p: [0, 0.5, 0], s: 1 });
  const glow = glowMat(color);
  for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) b.add(G.box, glow, { p: [x, 0.5, z], s: [0.04, 1, 0.04] });
  b.add(G.box, glow, { p: [0, 1, 0], s: [1.02, 0.02, 1.02] });
  return b.build({ castShadow: false });
}

// ---------------------------------------------------------------- obstacles
export function buildObstacleMesh(type, theme) {
  const b = new Builder();
  let spin = 0;
  switch (type) {
    case 'cone':
      b.add(G.cone, toonMat('#ff7b00'), { p: [0, 0.8, 0], s: [1.3, 1.6, 1.3] });
      b.add(G.cyl, toonMat('#ffffff'), { p: [0, 0.9, 0], s: [0.85, 0.25, 0.85] });
      b.add(G.box, toonMat('#2b2d42'), { p: [0, 0.05, 0], s: [1.6, 0.1, 1.6] });
      break;
    case 'barrier': {
      const m = new THREE.MeshToonMaterial({ map: diagonalStripes('#ff3d7f', '#ffffff') });
      b.add(G.box, m, { p: [0, 1, 0], s: [3.4, 1.2, 0.8] });
      b.add(G.box, toonMat('#2b2d42'), { p: [-1.4, 0.3, 0], s: [0.3, 0.6, 1] });
      b.add(G.box, toonMat('#2b2d42'), { p: [1.4, 0.3, 0], s: [0.3, 0.6, 1] });
      b.add(G.sphereLo, glowMat('#ffd23f'), { p: [0, 1.8, 0], s: 0.4 });
      break;
    }
    case 'rock':
      b.add(new THREE.DodecahedronGeometry(1, 0), toonMat(theme.scenery === 'volcano' ? '#3a2620' : '#7b7b85'), { p: [0, 1, 0], s: [1.9, 1.6, 1.8] });
      break;
    case 'log':
      b.add(G.cyl, toonMat('#8b5a2b'), { p: [0, 0.9, 0], r: [0, 0, Math.PI / 2], s: [1.8, 4, 1.8] });
      b.add(G.cyl, toonMat('#d9a066'), { p: [2.01, 0.9, 0], r: [0, 0, Math.PI / 2], s: [1.5, 0.02, 1.5] });
      break;
    case 'gumdrop':
      b.add(G.hemi, toonMat(['#ff5db1', '#5cf08a', '#ffd23f', '#3ec1ff'][Math.floor(Math.random() * 4)]), { p: [0, 0, 0], s: [3.4, 3.4, 3.4] });
      break;
    case 'lollipop':
      return lollipop('#9b5de5');
    case 'boulder':
      b.add(new THREE.IcosahedronGeometry(1, 1), toonMat('#4a2f26', { emissive: '#ff3a00', ei: 0.15 }), { p: [0, 2, 0], s: 2 });
      break;
    case 'snowman':
      return snowman();
    case 'snowball':
      b.add(new THREE.IcosahedronGeometry(1, 2), toonMat('#ffffff'), { p: [0, 2, 0], s: 2 });
      break;
    case 'ice':
      return iceCrystal();
    case 'pylon':
      b.add(G.cyl, toonMat('#120a30'), { p: [0, 1.6, 0], s: [1.6, 3.2, 1.6] });
      b.add(G.torus, glowMat('#ff00a8'), { p: [0, 2.4, 0], r: [Math.PI / 2, 0, 0], s: [1.9, 1.9, 1.9] });
      b.add(G.torus, glowMat('#00f5d4'), { p: [0, 1.2, 0], r: [Math.PI / 2, 0, 0], s: [1.9, 1.9, 1.9] });
      spin = 1.5;
      break;
    default:
      b.add(G.box, toonMat('#888'), { p: [0, 1, 0], s: 2 });
  }
  const g = b.build();
  g.userData.spin = spin;
  return g;
}

// ---------------------------------------------------------------- per-theme scenery
export function buildScenery(c) {
  const g = new THREE.Group();
  c.group.add(g);
  const th = c.theme.scenery;
  c.ambient = null;
  c.emitters = [];

  if (th === 'city') {
    const variants = [
      windowsTexture('#ffd27a', '#241b45', 'a'), windowsTexture('#7ff6ff', '#1a1640', 'b'), windowsTexture('#ff9ad5', '#2a1440', 'c'),
    ];
    const spots = scatter(c, 260, 10, 230, { seed: 5, margin: 230 });
    variants.forEach((tex, k) => {
      const list = spots.filter((_, i) => i % 3 === k).map((s) => {
        const w = 10 + s.r * 14, h = 14 + Math.pow(s.r, 2) * 70 + (s.x % 7);
        return { x: s.x, y: -0.4, z: s.z, ry: Math.round(s.ry / (Math.PI / 2)) * (Math.PI / 2), s: w, sy: h };
      });
      tex.repeat.set(1, 3);
      instance(g, building(tex, ['#d9c8ff', '#c8f4ff', '#ffd1ee'][k]), list);
    });
    instance(g, streetLamp('#ffe7a8'), alongTrack(c, 26, 1.8));
    instance(g, palmTree(), scatter(c, 40, 3, 9, { seed: 8, s0: 0.8, s1: 1.1 }));
    const words = ['TURBO', 'ZOOM!', 'NITRO', 'PALS', 'DRIFT', 'GO GO'];
    const signs = alongTrack(c, 120, 6, false, 40);
    signs.forEach((p, i) => {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({
        map: textTexture(words[i % words.length], { color: ['#ff3d7f', '#33e1ff', '#ffd23f'][i % 3], bg: 'rgba(20,10,40,.85)', glow: '#ffffff', size: 84 }),
        toneMapped: false, side: THREE.DoubleSide,
      }));
      sign.position.set(p.x, p.y + 9, p.z);
      sign.rotation.y = p.ry + Math.PI / 2;
      g.add(sign);
      const pole = new THREE.Mesh(G.cylLo, toonMat('#2b2d42'));
      pole.scale.set(0.4, 8, 0.4);
      pole.position.set(p.x, p.y + 4, p.z);
      g.add(pole);
    });
    c.ambient = 'neon';
  }

  if (th === 'jungle') {
    instance(g, palmTree(), scatter(c, 90, 2, 120, { seed: 11, s0: 0.8, s1: 1.3, notOnRiver: true }));
    instance(g, broadTree('#3c9a3a'), scatter(c, 80, 6, 200, { seed: 12, s0: 0.9, s1: 1.6, notOnRiver: true }));
    instance(g, broadTree('#2a7a3a'), scatter(c, 60, 10, 220, { seed: 13, s0: 1, s1: 1.8, notOnRiver: true }));
    instance(g, bush('#2f8f3a'), scatter(c, 120, 0.5, 60, { seed: 14, s0: 0.7, s1: 1.3, notOnRiver: true }));
    instance(g, flower(), scatter(c, 40, 1, 30, { seed: 15, s0: 0.8, s1: 1.4, notOnRiver: true }));
    instance(g, rock('#8a8a7a'), scatter(c, 40, 1, 80, { seed: 16, s0: 0.8, s1: 2.2 }));
    instance(g, ruinPillar(), scatter(c, 18, 3, 40, { seed: 17, s0: 0.9, s1: 1.3, notOnRiver: true }));
    c.ambient = 'fireflies';
  }

  if (th === 'candy') {
    const cols = ['#ff5db1', '#3ec1ff', '#9b5de5', '#5cf08a'];
    cols.forEach((col, k) => instance(g, lollipop(col), scatter(c, 18, 2, 100, { seed: 20 + k, s0: 0.8, s1: 1.4 })));
    instance(g, candyCane(), scatter(c, 40, 1.5, 90, { seed: 25, s0: 0.8, s1: 1.4 }));
    ['#ffb3d9', '#fff2a8', '#b5f0d8'].forEach((col, k) => instance(g, cupcake(col), scatter(c, 20, 3, 150, { seed: 26 + k, s0: 1, s1: 2.6 })));
    ['#ff5db1', '#5cf08a', '#ffd23f', '#3ec1ff'].forEach((col, k) => instance(g, gumdropProp(col), scatter(c, 22, 1, 120, { seed: 30 + k, s0: 0.7, s1: 2 })));
    ['#ffc2e6', '#c2e8ff'].forEach((col, k) => instance(g, cottonTree(col), scatter(c, 35, 4, 200, { seed: 35 + k, s0: 0.9, s1: 1.7 })));
    // donut arches over the track
    for (const t of [0.2, 0.52, 0.87]) {
      const p = c.pointAt(t, 0);
      const arch = donutArch();
      arch.scale.setScalar(2.6);
      arch.position.set(p.x, p.y - 4, p.z);
      arch.rotation.y = p.heading + Math.PI / 2;
      g.add(arch);
    }
    c.ambient = 'sparkles';
  }

  if (th === 'volcano') {
    instance(g, rock('#3a2620'), scatter(c, 120, 1, 200, { seed: 40, s0: 0.8, s1: 3 }));
    instance(g, deadTree(), scatter(c, 50, 2, 120, { seed: 41, s0: 0.8, s1: 1.5, minY: -2 }));
    instance(g, lavaCrystal(), scatter(c, 40, 1, 80, { seed: 42, s0: 0.8, s1: 1.8 }));
    // the volcano
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(30, 160, 170, 24, 1, true), new THREE.MeshLambertMaterial({ color: '#2b1a17' }));
    const vp = new THREE.Vector3(c.center.x - c.radius - 240, 70, c.center.z + 120);
    cone.position.copy(vp);
    g.add(cone);
    const crater = new THREE.Mesh(new THREE.CircleGeometry(30, 24), new THREE.MeshBasicMaterial({ color: '#ff6a00', toneMapped: false }));
    crater.rotation.x = -Math.PI / 2;
    crater.position.set(vp.x, vp.y + 84, vp.z);
    g.add(crater);
    c.emitters.push({ type: 'smoke', x: vp.x, y: vp.y + 88, z: vp.z, rate: 6 });
    c.ambient = 'embers';
  }

  if (th === 'snow') {
    instance(g, pineTree(), scatter(c, 200, 1.5, 200, { seed: 50, s0: 0.8, s1: 1.7 }));
    instance(g, rock('#8fa3b8'), scatter(c, 50, 1, 100, { seed: 51, s0: 0.8, s1: 2 }));
    instance(g, iceCrystal(), scatter(c, 30, 1, 60, { seed: 52, s0: 0.8, s1: 1.6 }));
    instance(g, snowman(), scatter(c, 12, 2, 30, { seed: 53, s0: 0.9, s1: 1.2 }));
    c.ambient = 'snow';
  }

  if (th === 'cyber') {
    const cols = ['#00f5d4', '#ff00a8', '#7a5cff'];
    const spots = scatter(c, 180, 12, 240, { seed: 60, margin: 240 });
    cols.forEach((col, k) => {
      const list = spots.filter((_, i) => i % 3 === k).map((s) => ({ x: s.x, y: -0.4, z: s.z, ry: s.ry, s: 8 + s.r * 10, sy: 15 + Math.pow(s.r, 2) * 80 }));
      instance(g, cyberTower(col), list);
    });
    // holo rings over the track
    for (const t of [0.12, 0.3, 0.62, 0.9]) {
      const p = c.pointAt(t, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(14, 0.35, 8, 48), glowMat(cols[Math.floor(t * 10) % 3]));
      ring.position.set(p.x, p.y + 2, p.z);
      ring.rotation.y = p.heading;
      g.add(ring);
    }
    // floating cubes
    const cubes = scatter(c, 60, 4, 120, { seed: 61 });
    const cubeGeo = new THREE.BoxGeometry(3, 3, 3);
    const cubeMat = new THREE.MeshBasicMaterial({ color: '#ff00a8', wireframe: true, toneMapped: false });
    const im = new THREE.InstancedMesh(cubeGeo, cubeMat, cubes.length);
    cubes.forEach((s, i) => {
      m4.compose(v.set(s.x, s.y + 8 + s.r * 20, s.z), q.setFromEuler(e.set(s.r * 3, s.ry, 0)), sc.set(1, 1, 1));
      im.setMatrixAt(i, m4);
    });
    g.add(im);
    c.animated.push((t) => { im.rotation.y = Math.sin(t * 0.1) * 0.02; });
    c.ambient = 'data';
  }
}
