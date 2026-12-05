// WebGL renderer wrapper: split-screen viewports, sky dome, lighting rig, quality presets.
import * as THREE from 'three';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.0;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    // shadow maps are refreshed explicitly (once per frame, or once per split-screen view)
    this.gl.shadowMap.autoUpdate = false;
    this.gl.setScissorTest(false);
    this.quality = 'high';
    this.scale = 1; // dynamic resolution factor (see adapt())
    this.size = new THREE.Vector2();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.quality = q;
    this.scale = 1;
    this.perf = { t: 0, n: 0, cool: 0, floor: 0.5 };
    this.gl.shadowMap.enabled = q !== 'low';
    this.applyPixelRatio();
  }

  basePixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    const q = this.quality;
    return q === 'high' ? Math.min(dpr, 1.5) : q === 'medium' ? Math.min(dpr, 1) : Math.min(dpr, 0.75);
  }

  applyPixelRatio() {
    const pr = Math.max(0.4, this.basePixelRatio() * this.scale);
    if (Math.abs(pr - this.gl.getPixelRatio()) < 0.01) return;
    this.gl.setPixelRatio(pr);
    this.resize();
  }

  /**
   * Dynamic resolution: called every frame with the real frame time. If the game runs below
   * ~50 fps the render resolution drops in small steps; when there is headroom it climbs back.
   */
  adapt(dt) {
    const p = this.perf;
    if (!p || dt <= 0 || dt > 0.25) return; // ignore hitches (tab switch, loading)
    p.t += dt; p.n++;
    if (p.cool > 0) { p.cool -= dt; if (p.t < 1) return; }
    if (p.t < 1) return;
    const avg = p.t / p.n;
    p.t = 0; p.n = 0;
    if (p.cool > 0) return;
    if (avg > 1 / 50 && this.scale > p.floor) {
      this.scale = Math.max(p.floor, this.scale - (avg > 1 / 30 ? 0.2 : 0.1));
      p.cool = 1.5;
      p.lastDrop = performance.now();
      this.applyPixelRatio();
    } else if (avg < 1 / 57 && this.scale < 1 && performance.now() - (p.lastDrop || 0) > 8000) {
      this.scale = Math.min(1, this.scale + 0.1);
      p.cool = 3;
      this.applyPixelRatio();
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.gl.setSize(w, h, false);
    this.size.set(w, h);
  }

  /** Split-screen layouts in normalized coordinates (origin top-left). */
  static layout(n) {
    if (n <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
    if (n === 2) return [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }];
    return [
      { x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ];
  }

  /**
   * Render one scene into several viewports.
   * views: [{ camera, rect:{x,y,w,h} (normalized, top-left origin), before?: fn }]
   */
  renderViews(scene, views, clearColor, sharedShadow = false) {
    const gl = this.gl;
    const W = this.size.x, H = this.size.y;
    gl.setScissorTest(true);
    if (clearColor !== undefined) {
      gl.setViewport(0, 0, W, H);
      gl.setScissor(0, 0, W, H);
      gl.setClearColor(clearColor, 1);
      gl.clear();
    }
    let first = true;
    for (const v of views) {
      const x = Math.floor(v.rect.x * W), y = Math.floor((1 - v.rect.y - v.rect.h) * H);
      const w = Math.ceil(v.rect.w * W), h = Math.ceil(v.rect.h * H);
      if (w < 2 || h < 2) continue;
      gl.setViewport(x, y, w, h);
      gl.setScissor(x, y, w, h);
      v.camera.aspect = w / h;
      v.camera.updateProjectionMatrix();
      if (v.before) v.before();
      if (first || !sharedShadow) gl.shadowMap.needsUpdate = true;
      first = false;
      gl.render(scene, v.camera);
    }
    gl.setScissorTest(false);
  }

  /** Render into pixel rects (used for lobby / garage previews over DOM boxes). */
  renderRects(scene, items) {
    const gl = this.gl;
    const H = this.size.y;
    gl.setScissorTest(true);
    for (const it of items) {
      const r = it.rect; // DOMRect in CSS pixels
      if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > H) continue;
      const x = r.left, y = H - r.bottom;
      gl.setViewport(x, y, r.width, r.height);
      gl.setScissor(x, y, r.width, r.height);
      it.camera.aspect = r.width / r.height;
      it.camera.updateProjectionMatrix();
      gl.clearDepth();
      if (it.before) it.before();
      gl.shadowMap.needsUpdate = true;
      gl.render(scene, it.camera);
    }
    gl.setScissorTest(false);
  }
}

// ------------------------------------------------------------------ sky dome
export function makeSky(colors, sunDir) {
  const geo = new THREE.SphereGeometry(900, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(colors[0]) },
      mid: { value: new THREE.Color(colors[1]) },
      bot: { value: new THREE.Color(colors[2]) },
      sunDir: { value: new THREE.Vector3(...sunDir).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sunDir; varying vec3 vDir;
      void main(){
        float h = vDir.y;
        vec3 c = h > 0.0 ? mix(bot, mix(mid, top, smoothstep(0.08, 0.6, h)), smoothstep(-0.02, 0.08, h)) : bot;
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        c += vec3(1.0, 0.85, 0.6) * (pow(s, 64.0) * 0.9 + pow(s, 8.0) * 0.18);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

// ------------------------------------------------------------------ lighting rig
export function makeLights(theme) {
  const group = new THREE.Group();
  const hemi = new THREE.HemisphereLight(theme.hemi[0], theme.hemi[1], theme.hemi[2]);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
  const d = new THREE.Vector3(...theme.sun.dir).normalize();
  sun.userData.dir = d;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = 70;
  sun.shadow.camera.left = -s;
  sun.shadow.camera.right = s;
  sun.shadow.camera.top = s;
  sun.shadow.camera.bottom = -s;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 400;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  group.add(sun);
  group.add(sun.target);
  const amb = new THREE.AmbientLight(0xffffff, 0.18);
  group.add(amb);
  let extent = s;
  return { group, sun, hemi, amb, follow(target, half = s) {
    if (half !== extent) {
      extent = half;
      const c = sun.shadow.camera;
      c.left = -half; c.right = half; c.top = half; c.bottom = -half;
      c.updateProjectionMatrix();
    }
    sun.position.copy(target).addScaledVector(d, 160);
    sun.target.position.copy(target);
    sun.target.updateMatrixWorld();
  } };
}
