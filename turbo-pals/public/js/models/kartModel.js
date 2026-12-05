// Procedural karts: 12 body styles, 6 wheel sets, accessories and underglow.
// Kart faces +Z, origin on the ground at the kart centre.
import * as THREE from 'three';
import { Builder, G, toonMat, glowMat, glassMat } from './builder.js';
import { getKart, getWheels, getPaint, getTrail } from '../data/karts.js';
import { getCharacter } from '../data/characters.js';
import { buildCharacter } from './characterModel.js';
import { blobShadowTexture, glowTexture } from '../engine/textures.js';

const GREY = '#30343f';
const CHROME = '#d9dee8';
const SEAT = '#22202c';

function wheelMesh(w, paint) {
  const b = new Builder();
  const tire = toonMat('#1e1e24');
  const rim = w.glow ? glowMat(paint) : toonMat(w.id === 'whitewall' ? '#ffffff' : CHROME);
  b.add(G.cyl, tire, { r: [0, 0, Math.PI / 2], s: [w.radius * 2, w.width, w.radius * 2] });
  b.add(G.cyl, rim, { r: [0, 0, Math.PI / 2], s: [w.radius * 1.15, w.width + 0.02, w.radius * 1.15] });
  if (w.id === 'whitewall') b.add(G.cyl, toonMat('#c0392b'), { r: [0, 0, Math.PI / 2], s: [w.radius * 0.6, w.width + 0.04, w.radius * 0.6] });
  if (w.id === 'monster') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      b.add(G.box, tire, { p: [0, Math.cos(a) * w.radius, Math.sin(a) * w.radius], r: [a, 0, 0], s: [w.width + 0.04, 0.12, 0.2] });
    }
  }
  // spoke marker so rotation is visible
  b.add(G.box, toonMat(paint), { s: [w.width + 0.05, w.radius * 0.9, 0.1] });
  return b.build();
}

/** Body builders by style. Each receives a Builder and material palette. */
const STYLES = {
  wedge(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.55, 0], s: [1.45, 0.4, 2.3] });
    b.add(G.box, P.paint, { p: [0, 0.5, 1.35], r: [0.35, 0, 0], s: [1.2, 0.25, 0.8] });
    b.add(G.box, P.dark, { p: [0, 0.4, 1.75], s: [1.5, 0.12, 0.3] });
    for (const sx of [-1, 1]) b.add(G.rbox, P.accent, { p: [sx * 0.78, 0.5, -0.1], s: [0.25, 0.3, 1.5] });
    b.add(G.rbox, P.dark, { p: [0, 0.78, -0.75], s: [1.0, 0.35, 0.7] });
    b.add(G.cyl, P.chrome, { p: [-0.3, 0.6, -1.25], r: [Math.PI / 2, 0, 0], s: [0.22, 0.4, 0.22] });
    b.add(G.cyl, P.chrome, { p: [0.3, 0.6, -1.25], r: [Math.PI / 2, 0, 0], s: [0.22, 0.4, 0.22] });
    return { seatZ: -0.15, seatY: 0.62, wheelBase: [1.05, -0.95], track: 0.85, exhaust: [[-0.3, 0.6, -1.45], [0.3, 0.6, -1.45]] };
  },
  scooter(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.42, 0], s: [0.8, 0.25, 2.1] });
    b.add(G.rbox, P.paint, { p: [0, 0.75, -0.65], s: [0.85, 0.45, 0.8] });
    b.add(G.cyl, P.chrome, { p: [0, 0.9, 0.85], r: [-0.35, 0, 0], s: [0.1, 1.0, 0.1] });
    b.add(G.rbox, P.accent, { p: [0, 0.75, 1.05], s: [0.7, 0.45, 0.25] });
    b.add(G.sphere, P.glow, { p: [0, 0.82, 1.2], s: [0.25, 0.2, 0.1] });
    return { seatZ: -0.25, seatY: 0.6, wheelBase: [0.95, -0.85], track: 0.6, exhaust: [[0.3, 0.5, -1.1]], noWheel: true };
  },
  block(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.75, 0], s: [1.8, 0.7, 2.4] });
    b.add(G.box, P.dark, { p: [0, 0.55, 1.35], s: [1.9, 0.35, 0.25] });
    for (let i = -2; i <= 2; i++) b.add(G.box, P.chrome, { p: [i * 0.35, 0.7, 1.5], s: [0.1, 0.5, 0.1] });
    b.add(G.box, P.accent, { p: [0, 1.12, 0.6], s: [1.6, 0.06, 0.8] });
    b.add(G.cyl, P.chrome, { p: [0.75, 1.25, -0.9], s: [0.18, 0.9, 0.18] });
    return { seatZ: -0.2, seatY: 0.95, wheelBase: [1.1, -1.0], track: 1.0, exhaust: [[0.75, 1.7, -0.9]], bigWheels: true };
  },
  blade(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.55, 0.1], s: [1.1, 0.35, 2.6] });
    b.add(G.cone, P.paint, { p: [0, 0.55, 1.65], r: [Math.PI / 2, 0, 0], s: [0.9, 0.9, 0.35] });
    for (const sx of [-1, 1]) {
      b.add(G.box, P.accent, { p: [sx * 0.95, 0.5, 0], r: [0, sx * 0.08, 0], s: [0.5, 0.08, 2.0] });
      b.add(G.box, P.glow, { p: [sx * 1.2, 0.5, 0], s: [0.05, 0.1, 1.8] });
      b.add(G.box, P.paint, { p: [sx * 0.45, 0.95, -1.0], r: [0, 0, sx * 0.4], s: [0.08, 0.6, 0.6] });
    }
    return { seatZ: -0.2, seatY: 0.65, wheelBase: [1.05, -0.95], track: 0.9, exhaust: [[0, 0.55, -1.25]] };
  },
  pod(b, P) {
    b.add(G.sphere, P.paint, { p: [0, 0.6, 0], s: [1.7, 0.95, 2.3] });
    b.add(G.box, P.dark, { p: [0, 0.35, 0], s: [1.5, 0.15, 2.0] });
    b.add(G.sphere, P.glow, { p: [-0.45, 0.65, 1.1], s: 0.2 });
    b.add(G.sphere, P.glow, { p: [0.45, 0.65, 1.1], s: 0.2 });
    b.add(G.torus, P.accent, { p: [0, 0.6, 0], r: [Math.PI / 2, 0, 0], s: [3.1, 4.2, 1.2] });
    return { seatZ: -0.2, seatY: 0.75, wheelBase: [0.85, -0.85], track: 0.85, exhaust: [[0, 0.5, -1.15]], dome: true };
  },
  buggy(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.6, 0.2], s: [1.3, 0.35, 2.0] });
    const bar = P.dark;
    for (const sx of [-1, 1]) {
      b.add(G.cylLo, bar, { p: [sx * 0.6, 1.2, -0.3], r: [0.3, 0, 0], s: [0.08, 1.2, 0.08] });
      b.add(G.cylLo, bar, { p: [sx * 0.6, 1.2, -0.9], r: [-0.4, 0, 0], s: [0.08, 1.2, 0.08] });
    }
    b.add(G.cylLo, bar, { p: [0, 1.72, -0.55], r: [0, 0, Math.PI / 2], s: [0.08, 1.25, 0.08] });
    b.add(G.cylLo, P.accent, { p: [0, 1.0, 1.25], r: [0, 0, Math.PI / 2], s: [0.12, 1.4, 0.12] });
    b.add(G.sphere, P.glow, { p: [-0.4, 1.05, 1.35], s: 0.18 });
    b.add(G.sphere, P.glow, { p: [0.4, 1.05, 1.35], s: 0.18 });
    return { seatZ: -0.25, seatY: 0.7, wheelBase: [1.0, -0.9], track: 0.95, exhaust: [[0.4, 0.5, -1.0]], bigWheels: true };
  },
  formula(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.5, -0.1], s: [0.85, 0.4, 2.0] });
    b.add(G.cone, P.paint, { p: [0, 0.45, 1.45], r: [Math.PI / 2, 0, 0], s: [0.6, 1.2, 0.35] });
    b.add(G.box, P.accent, { p: [0, 0.3, 2.0], s: [2.0, 0.06, 0.4] });
    b.add(G.box, P.accent, { p: [0, 1.1, -1.25], s: [1.9, 0.08, 0.45] });
    for (const sx of [-1, 1]) {
      b.add(G.box, P.dark, { p: [sx * 0.5, 0.85, -1.2], s: [0.06, 0.6, 0.3] });
      b.add(G.rbox, P.paint, { p: [sx * 0.6, 0.45, -0.2], s: [0.35, 0.3, 1.0] });
    }
    return { seatZ: -0.2, seatY: 0.5, wheelBase: [1.25, -1.0], track: 0.95, exhaust: [[0, 0.55, -1.25]] };
  },
  hotrod(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.6, -0.3], s: [1.35, 0.45, 1.6] });
    b.add(G.rbox, P.paint, { p: [0, 0.55, 0.95], s: [1.0, 0.4, 1.1] });
    b.add(G.rbox, P.chrome, { p: [0, 1.0, 0.95], s: [0.75, 0.45, 0.8] });
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) {
      b.add(G.cylLo, P.chrome, { p: [sx * 0.7, 0.65, 0.6 + i * 0.3], r: [0, 0, sx * 1.2], s: [0.12, 0.5, 0.12] });
    }
    b.add(G.cyl, P.dark, { p: [0, 1.35, 1.0], s: [0.5, 0.2, 0.5] });
    b.add(G.box, P.accent, { p: [0, 0.4, 1.55], s: [1.3, 0.2, 0.15] });
    return { seatZ: -0.45, seatY: 0.68, wheelBase: [1.05, -0.95], track: 0.95, exhaust: [[-0.95, 0.5, 0.2], [0.95, 0.5, 0.2]], bigRear: true };
  },
  tub(b, P) {
    b.add(G.capsule, P.paint, { p: [0, 0.75, 0], r: [Math.PI / 2, 0, 0], s: [1.45, 1.2, 1.0] });
    b.add(G.capsule, toonMat('#bfe9ff'), { p: [0, 0.96, 0], r: [Math.PI / 2, 0, 0], s: [1.15, 1.05, 0.4] });
    b.add(G.cyl, P.chrome, { p: [0, 1.25, 1.1], r: [0.4, 0, 0], s: [0.08, 0.5, 0.08] });
    b.add(G.sphere, P.chrome, { p: [0, 1.45, 1.2], s: 0.16 });
    for (let i = 0; i < 4; i++) b.add(G.sphere, toonMat('#ffffff'), { p: [(i - 1.5) * 0.3, 1.2, -1.15 + Math.random() * 0.1], s: 0.22 });
    return { seatZ: -0.15, seatY: 0.72, wheelBase: [0.95, -0.95], track: 0.8, exhaust: [[0, 0.6, -1.4]] };
  },
  rocket(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 0.5, 0.3], s: [1.2, 0.35, 2.0] });
    b.add(G.cyl, P.accent, { p: [0, 0.95, -0.95], r: [Math.PI / 2, 0, 0], s: [0.9, 1.4, 0.9] });
    b.add(G.cone, P.dark, { p: [0, 0.95, -1.8], r: [-Math.PI / 2, 0, 0], s: [0.8, 0.4, 0.8] });
    b.add(G.cyl, P.glow, { p: [0, 0.95, -1.98], r: [Math.PI / 2, 0, 0], s: [0.5, 0.05, 0.5] });
    b.add(G.cone, P.paint, { p: [0, 0.5, 1.5], r: [Math.PI / 2, 0, 0], s: [0.8, 0.6, 0.35] });
    for (const sx of [-1, 1]) b.add(G.box, P.paint, { p: [sx * 0.6, 1.3, -1.2], r: [0, 0, sx * 0.6], s: [0.06, 0.6, 0.6] });
    return { seatZ: 0.15, seatY: 0.6, wheelBase: [1.05, -0.8], track: 0.9, exhaust: [[0, 0.95, -2.0]], bigExhaust: true };
  },
  monster(b, P) {
    b.add(G.rbox, P.paint, { p: [0, 1.15, 0], s: [1.7, 0.55, 2.3] });
    b.add(G.box, P.dark, { p: [0, 0.75, 0], s: [1.2, 0.3, 1.8] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.add(G.hemi, P.accent, { p: [sx * 0.95, 1.05, sz * 0.95], r: [0, 0, 0], s: [0.9, 0.5, 1.1] });
    }
    b.add(G.box, P.chrome, { p: [0, 1.0, 1.25], s: [1.6, 0.18, 0.18] });
    b.add(G.sphere, P.glow, { p: [-0.5, 1.2, 1.18], s: 0.22 });
    b.add(G.sphere, P.glow, { p: [0.5, 1.2, 1.18], s: 0.22 });
    return { seatZ: -0.25, seatY: 1.35, wheelBase: [1.0, -1.0], track: 1.05, exhaust: [[0.5, 1.0, -1.2]], bigWheels: true, lift: 0.3 };
  },
  retro(b, P) {
    b.add(G.capsule, P.paint, { p: [0, 0.6, 0], r: [Math.PI / 2, 0, 0], s: [1.2, 1.6, 0.75] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.add(G.sphere, P.paint, { p: [sx * 0.72, 0.6, sz * 0.98], s: [0.5, 0.55, 0.95] });
    }
    b.add(G.sphere, P.glow, { p: [-0.72, 0.68, 1.42], s: 0.2 });
    b.add(G.sphere, P.glow, { p: [0.72, 0.68, 1.42], s: 0.2 });
    b.add(G.box, P.chrome, { p: [0, 0.4, 1.6], s: [1.3, 0.12, 0.12] });
    b.add(G.box, P.chrome, { p: [0, 0.4, -1.55], s: [1.3, 0.12, 0.12] });
    return { seatZ: -0.25, seatY: 0.66, wheelBase: [0.98, -0.98], track: 0.82, exhaust: [[0.4, 0.4, -1.6]] };
  },
};

function accessory(b, id, P, info) {
  switch (id) {
    case 'spoiler':
      b.add(G.box, P.accent, { p: [0, 1.25, -1.25], s: [1.7, 0.08, 0.45] });
      for (const sx of [-1, 1]) b.add(G.box, P.dark, { p: [sx * 0.55, 1.0, -1.2], s: [0.07, 0.5, 0.25] });
      break;
    case 'flag':
      b.add(G.cylLo, P.chrome, { p: [-0.6, 1.4, -1.0], s: [0.04, 1.6, 0.04] });
      b.add(G.box, P.accent, { p: [-0.6, 2.0, -1.3], s: [0.03, 0.4, 0.6] });
      break;
    case 'antenna':
      b.add(G.cylLo, P.dark, { p: [0.55, 1.4, -1.0], s: [0.025, 1.6, 0.025] });
      b.add(G.sphere, P.accent, { p: [0.55, 2.25, -1.0], s: 0.24 });
      break;
    case 'horns':
      for (const sx of [-1, 1]) b.add(G.cone, toonMat('#fff6dd'), { p: [sx * 0.6, info.seatY + 0.35, 1.3], r: [Math.PI / 2 - 0.4, 0, -sx * 0.6], s: [0.16, 0.6, 0.16] });
      break;
    case 'duck':
      b.add(G.sphere, toonMat('#ffd23f'), { p: [0, info.seatY + 0.2, 1.2], s: [0.5, 0.4, 0.55] });
      b.add(G.sphere, toonMat('#ffd23f'), { p: [0, info.seatY + 0.5, 1.35], s: 0.32 });
      b.add(G.cone, toonMat('#ff8a1f'), { p: [0, info.seatY + 0.47, 1.55], r: [Math.PI / 2, 0, 0], s: [0.14, 0.2, 0.08] });
      b.add(G.sphere, toonMat('#111'), { p: [0.1, info.seatY + 0.56, 1.47], s: 0.05 });
      b.add(G.sphere, toonMat('#111'), { p: [-0.1, info.seatY + 0.56, 1.47], s: 0.05 });
      break;
    case 'jets':
      for (const sx of [-1, 1]) {
        b.add(G.cyl, P.dark, { p: [sx * 0.75, 0.95, -1.0], r: [Math.PI / 2, 0, 0], s: [0.3, 0.8, 0.3] });
        b.add(G.cyl, P.glow, { p: [sx * 0.75, 0.95, -1.42], r: [Math.PI / 2, 0, 0], s: [0.22, 0.04, 0.22] });
      }
      break;
  }
}

/**
 * Build a complete kart + driver.
 * Returns { root, body, wheels:[{pivot,mesh,front,r}], character, exhausts:[Vector3], info, setGhost(bool) }
 */
export function buildKart(profile) {
  const kartDef = getKart(profile.kart);
  const wheelDef = getWheels(profile.wheels);
  const paint = getPaint(profile.color).hex;
  const ch = getCharacter(profile.character);
  const P = {
    paint: toonMat(paint),
    accent: toonMat(ch.colors.accent === paint ? '#ffffff' : ch.colors.accent),
    dark: toonMat(GREY),
    chrome: toonMat(CHROME),
    glow: glowMat('#fff6c8'),
  };
  const root = new THREE.Group();
  const body = new THREE.Group(); // suspension / lean
  root.add(body);

  const b = new Builder();
  const info = STYLES[kartDef.style](b, P);
  // seat + steering wheel common to all karts
  b.add(G.rbox, toonMat(SEAT), { p: [0, info.seatY + 0.15, info.seatZ - 0.35], s: [0.75, 0.75, 0.2] });
  b.add(G.torus, toonMat(GREY), { p: [0, info.seatY + 0.5, info.seatZ + 0.72], r: [-0.9, 0, 0], s: [0.55, 0.55, 0.55] });
  accessory(b, profile.accessory, P, info);
  const shell = b.build();
  shell.position.y = info.lift || 0;
  body.add(shell);

  if (info.dome) {
    const dome = new THREE.Mesh(G.sphere, glassMat('#d8f3ff', 0.3));
    dome.scale.set(1.3, 1.25, 1.5);
    dome.position.set(0, info.seatY + 0.75, info.seatZ + 0.1);
    body.add(dome);
  }

  // driver
  const character = buildCharacter(ch);
  character.position.set(0, info.seatY + (info.lift || 0) - 0.05, info.seatZ);
  character.scale.setScalar(0.95);
  body.add(character);

  // wheels
  const wheels = [];
  const r = wheelDef.radius * (info.bigWheels ? 1.15 : 1);
  const wd = { ...wheelDef, radius: r };
  const positions = [];
  const [fz, rz] = info.wheelBase;
  if (info.noWheel) {
    positions.push([0, fz, true], [0, rz, false]);
  } else {
    positions.push([-info.track, fz, true], [info.track, fz, true], [-info.track, rz, false], [info.track, rz, false]);
  }
  for (const [x, z, front] of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(x + Math.sign(x) * wd.width * 0.3, r, z);
    const mesh = wheelMesh(info.bigRear && !front ? { ...wd, radius: r * 1.2 } : wd, paint);
    if (info.bigRear && !front) pivot.position.y = r * 1.2;
    pivot.add(mesh);
    root.add(pivot);
    wheels.push({ pivot, mesh, front, r: info.bigRear && !front ? r * 1.2 : r });
  }

  // blob shadow (always) – cheap contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 3.4),
    new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  shadow.renderOrder = 1;
  root.add(shadow);

  // underglow
  let glow = null;
  if (profile.underglow) {
    glow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 4.2),
      new THREE.MeshBasicMaterial({ map: glowTexture(), color: paint, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.06;
    glow.renderOrder = 2;
    root.add(glow);
  }

  const exhausts = (info.exhaust || []).map((e) => new THREE.Vector3(...e));
  root.traverse((o) => { if (o.isMesh && o !== shadow && o !== glow) o.castShadow = !o.material.transparent; });

  // ghost mode: swap every material for a translucent version
  const ghostMats = new Map();
  const origMats = new Map();
  function setGhost(on) {
    root.traverse((o) => {
      if (!o.isMesh || o === shadow || o === glow) return;
      if (on) {
        if (!origMats.has(o)) origMats.set(o, o.material);
        const base = origMats.get(o);
        if (!ghostMats.has(base)) {
          const gm = new THREE.MeshBasicMaterial({ color: '#d9ccff', transparent: true, opacity: 0.35, depthWrite: false });
          ghostMats.set(base, gm);
        }
        o.material = ghostMats.get(base);
      } else if (origMats.has(o)) {
        o.material = origMats.get(o);
      }
    });
  }

  return {
    root, body, wheels, character, exhausts, shadow, glow, info,
    paint, trail: getTrail(profile.trail), characterDef: ch, setGhost,
  };
}
