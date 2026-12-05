// Pooled GPU point particles (two layers: additive glow + regular alpha).
import * as THREE from 'three';
import { glowTexture } from './textures.js';

const tmpV4 = new THREE.Vector4();
const tmpColor = new THREE.Color();

class ParticleLayer {
  constructor(max, additive) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.a0 = new Float32Array(max);

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('color', this.aCol);
    geo.setAttribute('size', this.aSize);
    geo.setAttribute('alpha', this.aAlpha);
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.uniforms = { map: { value: glowTexture() }, viewH: { value: 800 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; uniform float viewH; varying vec3 vCol; varying float vA;
        void main(){ vCol = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          vA = alpha * smoothstep(1.5, 6.0, -mv.z); // fade out sprites right in front of the camera
          gl_PointSize = clamp(size * projectionMatrix[1][1] * viewH * 0.5 / max(0.1, -mv.z), 0.0, 160.0); }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vCol; varying float vA;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vCol, t.a * vA); if (gl_FragColor.a < 0.01) discard;
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 19;
    this.points.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(tmpV4);
      this.uniforms.viewH.value = tmpV4.w;
    };
  }

  spawn(x, y, z, vx, vy, vz, color, size, sizeEnd, life, gravity, drag, alpha) {
    let i = this.count;
    if (i >= this.max) i = Math.floor(Math.random() * this.max); // recycle
    else this.count++;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.s0[i] = size; this.s1[i] = sizeEnd; this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.grav[i] = gravity; this.drag[i] = drag;
    this.a0[i] = alpha; this.alpha[i] = alpha;
  }

  update(dt) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap with last
        n--;
        this.copy(n, i);
        i--;
        continue;
      }
      const i3 = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const f = 1 - this.life[i] / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * f;
      this.alpha[i] = this.a0[i] * (f < 0.15 ? f / 0.15 : 1 - (f - 0.15) / 0.85);
    }
    this.count = n;
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    if (n > 0) {
      this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
      this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, n * 3);
      this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, n * 3);
      this.aSize.clearUpdateRanges(); this.aSize.addUpdateRange(0, n);
      this.aAlpha.clearUpdateRanges(); this.aAlpha.addUpdateRange(0, n);
    }
  }

  copy(from, to) {
    const f3 = from * 3, t3 = to * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[t3 + k] = this.pos[f3 + k]; this.vel[t3 + k] = this.vel[f3 + k]; this.col[t3 + k] = this.col[f3 + k];
    }
    this.size[to] = this.size[from]; this.alpha[to] = this.alpha[from]; this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from]; this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from];
    this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from]; this.a0[to] = this.a0[from];
  }

  clear() { this.count = 0; this.points.geometry.setDrawRange(0, 0); }
}

export class Particles {
  constructor(max = 6000) {
    this.glow = new ParticleLayer(max, true);
    this.soft = new ParticleLayer(Math.floor(max / 2), false);
    this.group = new THREE.Group();
    this.group.add(this.glow.points, this.soft.points);
    this.density = 1;
  }

  /**
   * emit({ pos, vel, spread, count, colors, size, sizeEnd, life, gravity, drag, additive, alpha, jitter })
   */
  emit(o) {
    const layer = o.additive === false ? this.soft : this.glow;
    const count = Math.max(1, Math.round((o.count || 1) * this.density));
    const colors = o.colors || ['#ffffff'];
    const spread = o.spread ?? 1;
    const jitter = o.jitter ?? 0;
    for (let i = 0; i < count; i++) {
      tmpColor.set(colors[(Math.random() * colors.length) | 0]);
      const vx = (o.vel ? o.vel.x : 0) + (Math.random() - 0.5) * 2 * spread;
      const vy = (o.vel ? o.vel.y : 0) + (Math.random() - 0.5) * 2 * spread * (o.spreadY ?? 1);
      const vz = (o.vel ? o.vel.z : 0) + (Math.random() - 0.5) * 2 * spread;
      layer.spawn(
        o.pos.x + (Math.random() - 0.5) * jitter, o.pos.y + (Math.random() - 0.5) * jitter * 0.5, o.pos.z + (Math.random() - 0.5) * jitter,
        vx, vy, vz, tmpColor,
        (o.size ?? 1) * (0.7 + Math.random() * 0.6), o.sizeEnd ?? 0,
        (o.life ?? 0.6) * (0.7 + Math.random() * 0.6), o.gravity ?? 0, o.drag ?? 1, o.alpha ?? 1,
      );
    }
  }

  update(dt) {
    this.glow.update(dt);
    this.soft.update(dt);
  }

  clear() { this.glow.clear(); this.soft.clear(); }
}
