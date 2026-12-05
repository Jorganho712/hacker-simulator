// Rotating 3D kart previews drawn on a transparent overlay canvas above the menu UI
// (lobby slots and the garage turntable). Each preview tracks a DOM element's rect.
import * as THREE from 'three';
import { buildKart } from '../models/kartModel.js';

const SPACING = 60;

export class Showroom {
  constructor(layer) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    layer.appendChild(this.canvas);
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.setClearColor(0x000000, 0);
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#5a4a8a', 1.6));
    const sun = new THREE.DirectionalLight('#fff3d6', 2.4);
    sun.position.set(4, 8, 6);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight('#8fd3ff', 1.2);
    rim.position.set(-6, 3, -6);
    this.scene.add(rim);
    this.items = new Map(); // key -> item
    this.nextIndex = 0;
    this.size = new THREE.Vector2();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.gl.setSize(w, h, false);
    this.size.set(w, h);
  }

  /** Show (or update) a preview for `key` inside DOM element `el`. */
  set(key, el, profile, opts = {}) {
    let it = this.items.get(key);
    const sig = JSON.stringify(profile);
    if (it && it.sig === sig && it.el === el) return it;
    if (it && it.sig !== sig) {
      it.holder.remove(it.model.root);
      it.model = buildKart(profile);
      it.holder.add(it.model.root);
      it.sig = sig;
      it.pop = 0.25;
      it.el = el;
      return it;
    }
    if (it) { it.el = el; return it; }
    const index = this.nextIndex++;
    const holder = new THREE.Group();
    holder.position.x = index * SPACING;
    const model = buildKart(profile);
    holder.add(model.root);
    // little turntable disc
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.25, 40), new THREE.MeshStandardMaterial({ color: opts.disc || '#2a1d5c', roughness: 0.6, metalness: 0.1 }));
    disc.position.y = -0.13;
    holder.add(disc);
    this.scene.add(holder);
    const cam = new THREE.PerspectiveCamera(opts.fov || 32, 1, 0.1, 100);
    it = { key, el, holder, model, cam, sig, rot: opts.rot ?? 0.6, auto: opts.auto ?? 0.5, drag: null, pop: 0.3, index, dist: opts.dist || 9.5, height: opts.height || 3.2 };
    this.items.set(key, it);
    if (opts.draggable) this.makeDraggable(it);
    return it;
  }

  makeDraggable(it) {
    const el = it.el;
    let last = 0;
    el.addEventListener('pointerdown', (e) => { it.drag = e.pointerId; last = e.clientX; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } });
    el.addEventListener('pointermove', (e) => {
      if (it.drag !== e.pointerId) return;
      it.rot += (e.clientX - last) * 0.012;
      it.spin = (e.clientX - last) * 0.012;
      last = e.clientX;
    });
    const end = (e) => { if (it.drag === e.pointerId) it.drag = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  remove(key) {
    const it = this.items.get(key);
    if (!it) return;
    this.scene.remove(it.holder);
    it.holder.traverse((o) => { if (o.geometry && o.geometry.type === 'CylinderGeometry') o.geometry.dispose(); });
    this.items.delete(key);
  }

  clear() {
    for (const k of [...this.items.keys()]) this.remove(k);
    this.nextIndex = 0;
    this.gl.clear();
  }

  render(dt) {
    const gl = this.gl;
    if (!this.items.size) {
      if (this.drawn) { gl.setScissorTest(false); gl.clear(); this.drawn = false; }
      return;
    }
    this.drawn = true;
    const H = this.size.y;
    gl.setScissorTest(false);
    gl.clear();
    gl.setScissorTest(true);
    const t = performance.now() / 1000;
    for (const it of this.items.values()) {
      if (!it.el.isConnected || it.el.offsetParent === null) continue;
      const r = it.el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      if (it.drag === null) {
        it.spin = (it.spin || 0) * 0.93;
        it.rot += it.auto * dt + it.spin;
      }
      it.pop = Math.max(0, it.pop - dt);
      const s = 1 + Math.sin((it.pop / 0.3) * Math.PI) * 0.12;
      it.holder.rotation.y = it.rot;
      it.holder.scale.setScalar(s);
      it.model.root.position.y = 0.05 + Math.sin(t * 2 + it.index) * 0.04;
      for (const w of it.model.wheels) w.mesh.rotation.x += dt * 4 * it.auto;
      const cx = it.index * SPACING;
      const aspect = r.width / r.height;
      // pull the camera back on narrow viewports so the kart always fits
      const dist = it.dist * Math.max(1, 1.25 / aspect);
      it.cam.position.set(cx, it.height, dist);
      it.cam.lookAt(cx, 0.9, 0);
      it.cam.aspect = aspect;
      it.cam.updateProjectionMatrix();
      const x = r.left, y = H - r.bottom;
      gl.setViewport(x, y, r.width, r.height);
      gl.setScissor(x, y, r.width, r.height);
      // render only this holder: hide the others
      for (const o of this.items.values()) o.holder.visible = o === it;
      gl.render(this.scene, it.cam);
    }
    gl.setScissorTest(false);
  }
}
