// Results podium: top-3 karts on blocks, confetti and an orbiting camera.
import * as THREE from 'three';
import { buildKart } from '../models/kartModel.js';
import { toonMat } from '../models/builder.js';
import { Particles } from '../engine/particles.js';
import { textTexture } from '../engine/textures.js';

const BLOCKS = [
  { place: 1, x: 0, h: 2.4, color: '#ffd23f' },
  { place: 2, x: -4.2, h: 1.6, color: '#cfd8ea' },
  { place: 3, x: 4.2, h: 1.0, color: '#ff9f43' },
];

export class Podium {
  constructor(results) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2a1660');
    this.scene.fog = new THREE.Fog('#2a1660', 30, 90);
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 300);
    this.t = 0;
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#40206a', 1.5));
    const sun = new THREE.DirectionalLight('#fff0d0', 2.6);
    sun.position.set(6, 14, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
    this.scene.add(sun);

    // stage floor + backdrop rays
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), toonMat('#3b2380'));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(9, 9.6, 64), new THREE.MeshBasicMaterial({ color: '#ff4d9d' }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.scene.add(ring);
    this.rays = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(4, 60), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ff4d9d' : '#ffd23f', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
      ray.position.y = 30;
      ray.rotation.z = (i / 16) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.add(ray);
      pivot.rotation.z = (i / 16) * Math.PI * 2;
      this.rays.add(pivot);
    }
    this.rays.position.set(0, 4, -26);
    this.scene.add(this.rays);

    this.karts = [];
    for (const b of BLOCKS) {
      const r = results.find((x) => x.place === b.place);
      const block = new THREE.Mesh(new THREE.BoxGeometry(3.8, b.h, 3.6), toonMat(b.color));
      block.position.set(b.x, b.h / 2, 0);
      block.castShadow = block.receiveShadow = true;
      this.scene.add(block);
      const num = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: textTexture(String(b.place), { color: '#1b0f3b', w: 128, h: 128, size: 110 }), transparent: true }));
      num.position.set(b.x, b.h * 0.5, 1.81);
      this.scene.add(num);
      if (!r) continue;
      const m = buildKart(r.profile);
      m.root.position.set(b.x, b.h, 0);
      m.root.rotation.y = -b.x * 0.06;
      this.scene.add(m.root);
      if (r.human) {
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(r.name, { color: '#ffffff', bg: r.color, w: 256, h: 64, size: 40 }), depthTest: false, transparent: true }));
        tag.scale.set(3.2, 0.8, 1);
        tag.position.set(b.x, b.h + 3.4, 0);
        this.scene.add(tag);
      }
      this.karts.push({ m, place: b.place, baseY: b.h });
    }

    this.particles = new Particles(3000);
    this.scene.add(this.particles.group);
  }

  update(dt) {
    this.t += dt;
    const t = this.t;
    const a = Math.sin(t * 0.25) * 0.25;
    const d = 26 - Math.min(1, t / 2) * 4;
    // aim right of the podium so it sits on the left; the results card is on the right
    this.camera.position.set(7 + Math.sin(a) * d, 6 + Math.sin(t * 0.4) * 0.4, Math.cos(a) * d);
    this.camera.lookAt(7, 2.8, 0);
    this.rays.rotation.z += dt * 0.15;
    for (const k of this.karts) {
      const hop = k.place === 1 ? Math.abs(Math.sin(t * 4)) * 0.5 : Math.abs(Math.sin(t * 3 + k.place)) * 0.2;
      k.m.root.position.y = k.baseY + hop;
      k.m.character.rotation.y = Math.sin(t * 2 + k.place) * 0.3;
    }
    if (Math.random() < dt * 14) {
      this.particles.emit({ pos: { x: (Math.random() - 0.5) * 16, y: 13, z: (Math.random() - 0.5) * 6 }, vel: { x: 0, y: -2, z: 0 }, spread: 2, count: 4, colors: ['#ff3b6b', '#ffd23f', '#3ec1ff', '#5cf08a', '#ffffff', '#ff8fc8'], size: 0.35, life: 4, gravity: 2, drag: 0.6, additive: false });
    }
    if (t < 0.1) this.particles.emit({ pos: { x: 0, y: 4, z: 0 }, vel: { x: 0, y: 12, z: 0 }, spread: 12, count: 160, colors: ['#ff3b6b', '#ffd23f', '#3ec1ff', '#5cf08a'], size: 0.4, life: 3, gravity: 9, drag: 0.8, additive: false });
    this.particles.update(dt);
  }

  render(renderer) {
    renderer.renderViews(this.scene, [{ camera: this.camera, rect: { x: 0, y: 0, w: 1, h: 1 } }], '#2a1660');
  }

  dispose() {
    this.particles.clear();
    this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.scene.clear();
  }
}
