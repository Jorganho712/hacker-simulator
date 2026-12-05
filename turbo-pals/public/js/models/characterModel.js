// Procedural 3D characters built from primitives. Facing +Z, seated at origin.
import * as THREE from 'three';
import { Builder, G, toonMat, glowMat, glassMat } from './builder.js';

const DARK = '#1b1033';
const WHITE = '#ffffff';

export function buildCharacter(ch) {
  const m = ch.model;
  const c = ch.colors;
  const body = toonMat(c.body);
  const belly = toonMat(c.belly);
  const accent = toonMat(c.accent);
  const extra = toonMat(c.extra);
  const dark = toonMat(DARK);
  const white = toonMat(WHITE);

  const root = new THREE.Group();
  root.name = 'character';

  // ---------------- torso + arms (static relative to kart)
  const tb = new Builder();
  if (m.head !== 'blob') {
    tb.add(G.sphere, body, { p: [0, 0.42, 0], s: [0.78, 0.82, 0.68] });
    tb.add(G.sphere, belly, { p: [0, 0.4, 0.16], s: [0.55, 0.6, 0.42] });
    // arms reaching to the steering wheel
    tb.add(G.capsule, body, { p: [-0.33, 0.48, 0.32], r: [1.15, 0, 0.25], s: [0.15, 0.32, 0.15] });
    tb.add(G.capsule, body, { p: [0.33, 0.48, 0.32], r: [1.15, 0, -0.25], s: [0.15, 0.32, 0.15] });
    tb.add(G.sphere, belly, { p: [-0.22, 0.56, 0.62], s: 0.17 });
    tb.add(G.sphere, belly, { p: [0.22, 0.56, 0.62], s: 0.17 });
  } else {
    tb.add(G.sphere, body, { p: [0, 0.55, 0], s: [1.05, 1.0, 0.95] });
    tb.add(G.sphere, body, { p: [-0.28, 0.5, 0.42], s: 0.2 });
    tb.add(G.sphere, body, { p: [0.28, 0.5, 0.42], s: 0.2 });
  }
  if (m.tentacles) {
    for (let i = 0; i < 4; i++) {
      const sx = i < 2 ? -1 : 1;
      const z = i % 2 ? -0.25 : 0.1;
      tb.add(G.capsule, body, { p: [sx * 0.55, 0.15, z], r: [0, 0, sx * 0.9], s: [0.13, 0.35, 0.13] });
      tb.add(G.sphere, belly, { p: [sx * 0.8, -0.05, z], s: 0.14 });
    }
  }
  if (m.tail === 'fox') tb.add(G.cone, body, { p: [0, 0.35, -0.55], r: [-2.2, 0, 0], s: [0.35, 0.8, 0.35] }).add(G.sphere, belly, { p: [0, 0.14, -0.86], s: 0.2 });
  if (m.tail === 'puff') tb.add(G.sphere, white, { p: [0, 0.25, -0.42], s: 0.28 });
  if (m.tail === 'thin' || m.tail === 'cat') tb.add(G.capsule, body, { p: [0, 0.45, -0.55], r: [-0.6, 0, 0], s: [0.06, 0.5, 0.06] });
  const torso = tb.build();
  root.add(torso);

  // ---------------- head group (animated: bob, look into turns)
  const head = new THREE.Group();
  head.position.set(0, m.head === 'blob' ? 0.75 : 1.02, 0.02);
  const hb = new Builder();
  const H = { r: 0.46 };
  switch (m.head) {
    case 'box': hb.add(G.rbox, body, { s: [0.82, 0.72, 0.72] }); H.r = 0.4; break;
    case 'wide': hb.add(G.sphere, body, { s: [1.12, 0.72, 0.9] }); H.r = 0.42; break;
    case 'blob': H.r = 0.45; break;
    case 'dome': hb.add(G.sphere, body, { p: [0, 0.08, 0], s: [0.9, 1.05, 0.88] }); break;
    case 'fluffy':
      hb.add(G.sphere, body, { s: 0.92 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        hb.add(G.sphereLo, body, { p: [Math.cos(a) * 0.4, Math.sin(a) * 0.36 + 0.05, -0.08], s: 0.3 });
      }
      break;
    default: hb.add(G.sphere, body, { s: 0.92 });
  }

  // face: eyes
  const fz = m.head === 'wide' ? 0.36 : m.head === 'box' ? 0.37 : 0.38;
  if (m.eyes === 'visor') {
    hb.add(G.rbox, dark, { p: [0, 0.05, fz], s: [0.62, 0.2, 0.1] });
    hb.add(G.box, glowMat(c.accent), { p: [0, 0.05, fz + 0.055], s: [0.5, 0.07, 0.02] });
  } else if (m.eyes === 'top') {
    for (const sx of [-1, 1]) {
      hb.add(G.sphere, white, { p: [sx * 0.24, 0.3, 0.16], s: 0.3 });
      hb.add(G.sphere, dark, { p: [sx * 0.24, 0.32, 0.29], s: 0.13 });
    }
    hb.add(G.torus, dark, { p: [0, -0.08, 0.36], r: [0, 0, Math.PI], s: [0.4, 0.25, 0.4] });
  } else if (m.eyes === 'sleepy') {
    for (const sx of [-1, 1]) hb.add(G.capsule, dark, { p: [sx * 0.16, 0.02, fz], r: [0, 0, Math.PI / 2], s: [0.05, 0.12, 0.05] });
  } else {
    const er = m.eyes === 'small' ? 0.09 : 0.13;
    for (const sx of [-1, 1]) {
      hb.add(G.sphere, dark, { p: [sx * 0.16, 0.06, fz], s: [er * 1.1, er * 1.4, er * 0.8] });
      hb.add(G.sphere, white, { p: [sx * 0.16 + 0.03, 0.11, fz + 0.04], s: er * 0.45 });
    }
    if (m.eyes === 'lash') for (const sx of [-1, 1]) hb.add(G.box, dark, { p: [sx * 0.27, 0.2, fz - 0.03], r: [0, 0, sx * 0.6], s: [0.12, 0.03, 0.03] });
  }
  // snout
  if (m.snout === 'fox') {
    hb.add(G.cone, belly, { p: [0, -0.1, fz + 0.1], r: [Math.PI / 2, 0, 0], s: [0.3, 0.38, 0.24] });
    hb.add(G.sphere, dark, { p: [0, -0.08, fz + 0.3], s: 0.09 });
  } else if (m.snout === 'small' || m.snout === 'bear') {
    const s = m.snout === 'bear' ? 0.3 : 0.22;
    hb.add(G.sphere, belly, { p: [0, -0.12, fz + 0.02], s: [s * 1.3, s, s] });
    hb.add(G.sphere, dark, { p: [0, -0.07, fz + s * 0.5], s: 0.08 });
  } else if (m.snout === 'rhino') {
    hb.add(G.sphere, belly, { p: [0, -0.15, fz + 0.05], s: [0.5, 0.32, 0.36] });
    hb.add(G.cone, toonMat('#f4f1e8'), { p: [0, 0.05, fz + 0.2], r: [0.5, 0, 0], s: [0.14, 0.34, 0.14] });
  } else if (m.head !== 'wide') {
    hb.add(G.torus, dark, { p: [0, -0.14, fz - 0.02], r: [0, 0, Math.PI], s: [0.22, 0.16, 0.2] });
  }
  // ears
  const ey = m.head === 'box' ? 0.36 : 0.34;
  switch (m.ears) {
    case 'fox': case 'cat':
      for (const sx of [-1, 1]) {
        hb.add(G.cone, body, { p: [sx * 0.26, ey + 0.12, -0.02], r: [0, 0, -sx * 0.3], s: [0.26, 0.4, 0.14] });
        hb.add(G.cone, belly, { p: [sx * 0.26, ey + 0.1, 0.04], r: [0, 0, -sx * 0.3], s: [0.14, 0.26, 0.06] });
      }
      break;
    case 'mouse':
      for (const sx of [-1, 1]) {
        hb.add(G.cyl, body, { p: [sx * 0.36, ey + 0.08, -0.04], r: [Math.PI / 2, 0, sx * 0.3], s: [0.42, 0.06, 0.42] });
        hb.add(G.cyl, toonMat(c.belly), { p: [sx * 0.36, ey + 0.08, -0.005], r: [Math.PI / 2, 0, sx * 0.3], s: [0.26, 0.03, 0.26] });
      }
      break;
    case 'bear': case 'small':
      for (const sx of [-1, 1]) hb.add(G.sphere, body, { p: [sx * 0.32, ey, -0.04], s: m.ears === 'bear' ? 0.24 : 0.18 });
      break;
    case 'bunny':
      for (const sx of [-1, 1]) {
        hb.add(G.capsule, body, { p: [sx * 0.16, ey + 0.4, -0.06], r: [-0.15, 0, -sx * 0.15], s: [0.12, 0.42, 0.08] });
        hb.add(G.capsule, toonMat(c.accent), { p: [sx * 0.16, ey + 0.4, -0.01], r: [-0.15, 0, -sx * 0.15], s: [0.06, 0.32, 0.04] });
      }
      break;
    case 'bolts':
      for (const sx of [-1, 1]) hb.add(G.cyl, accent, { p: [sx * 0.46, 0, 0], r: [0, 0, Math.PI / 2], s: [0.16, 0.14, 0.16] });
      break;
  }
  if (m.horns) for (const sx of [-1, 1]) hb.add(G.cone, toonMat('#fff6dd'), { p: [sx * 0.34, 0.35, 0], r: [0, 0, -sx * 0.6], s: [0.1, 0.28, 0.1] });

  // hats
  const ht = m.head === 'box' ? 0.36 : 0.4;
  switch (m.hat) {
    case 'goggles':
      hb.add(G.torus, dark, { p: [0, 0.2, 0], r: [Math.PI / 2, 0, 0], s: [0.9, 0.9, 0.5] });
      for (const sx of [-1, 1]) {
        hb.add(G.cyl, dark, { p: [sx * 0.14, 0.27, 0.32], r: [Math.PI / 2 - 0.4, 0, 0], s: [0.2, 0.1, 0.2] });
        hb.add(G.cyl, glowMat(c.extra), { p: [sx * 0.14, 0.29, 0.37], r: [Math.PI / 2 - 0.4, 0, 0], s: [0.15, 0.02, 0.15] });
      }
      break;
    case 'cap':
      hb.add(G.hemi, accent, { p: [0, ht - 0.12, 0], s: [0.86, 0.6, 0.86] });
      hb.add(G.cyl, accent, { p: [0, ht - 0.1, 0.42], s: [0.5, 0.04, 0.4] });
      break;
    case 'helmet':
      hb.add(G.hemi, accent, { p: [0, 0.02, 0], s: [1.04, 1.04, 1.04] });
      hb.add(G.box, white, { p: [0, 0.3, 0], s: [0.1, 0.36, 1.0] });
      break;
    case 'astro':
      hb.add(G.cyl, toonMat('#dde3ee'), { p: [0, -0.3, 0], s: [0.85, 0.12, 0.85] });
      hb.add(G.cylLo, toonMat('#cccccc'), { p: [0.2, 0.55, -0.1], s: [0.03, 0.4, 0.03] });
      hb.add(G.sphereLo, glowMat(c.accent), { p: [0.2, 0.78, -0.1], s: 0.12 });
      break;
    case 'bow':
      for (const sx of [-1, 1]) hb.add(G.cone, accent, { p: [sx * 0.15, ht + 0.02, 0], r: [0, 0, sx * Math.PI / 2], s: [0.22, 0.28, 0.12] });
      hb.add(G.sphere, accent, { p: [0, ht + 0.02, 0], s: 0.12 });
      break;
    case 'beanie':
      hb.add(G.hemi, accent, { p: [0, 0.1, 0], s: [0.98, 0.9, 0.98] });
      hb.add(G.cyl, extra, { p: [0, 0.12, 0], s: [0.99, 0.1, 0.99] });
      hb.add(G.sphere, white, { p: [0, 0.55, 0], s: 0.18 });
      break;
    case 'antenna':
      hb.add(G.cylLo, dark, { p: [0, ht + 0.15, 0], s: [0.04, 0.35, 0.04] });
      hb.add(G.sphereLo, glowMat(c.extra), { p: [0, ht + 0.35, 0], s: 0.14 });
      break;
    case 'pirate':
      hb.add(G.cyl, dark, { p: [0, ht - 0.02, 0], s: [1.15, 0.05, 0.8] });
      hb.add(G.hemi, dark, { p: [0, ht - 0.02, 0], s: [0.7, 0.55, 0.6] });
      hb.add(G.sphere, white, { p: [0, ht + 0.12, 0.27], s: 0.1 });
      break;
    case 'headband':
      hb.add(G.torus, accent, { p: [0, 0.18, 0], r: [Math.PI / 2, 0, 0], s: [0.92, 0.92, 0.5] });
      break;
    case 'mushroom':
      hb.add(G.hemi, accent, { p: [0, 0.18, 0], s: [1.55, 0.95, 1.55] });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        hb.add(G.sphereLo, white, { p: [Math.cos(a) * 0.45, 0.42, Math.sin(a) * 0.45], s: [0.18, 0.08, 0.18] });
      }
      hb.add(G.sphereLo, white, { p: [0, 0.65, 0], s: [0.2, 0.08, 0.2] });
      break;
    case 'crown': {
      hb.add(G.cyl, toonMat(c.accent, { emissive: c.accent, ei: 0.25 }), { p: [0, ht + 0.02, 0], s: [0.46, 0.14, 0.46] });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        hb.add(G.coneLo, toonMat(c.accent, { emissive: c.accent, ei: 0.25 }), { p: [Math.cos(a) * 0.19, ht + 0.16, Math.sin(a) * 0.19], s: [0.09, 0.16, 0.09] });
      }
      hb.add(G.sphereLo, glowMat('#ff3b6b'), { p: [0, ht + 0.03, 0.22], s: 0.07 });
      break;
    }
  }
  const headMesh = hb.build();
  head.add(headMesh);
  if (m.hat === 'astro') {
    const dome = new THREE.Mesh(G.sphere, glassMat('#bfe9ff', 0.28));
    dome.scale.set(1.25, 1.15, 1.2);
    dome.position.y = 0.02;
    head.add(dome);
  }
  root.add(head);
  root.userData.head = head;
  root.userData.voice = ch.voice;
  return root;
}
