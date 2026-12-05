// Chase camera with three distances, boost FOV kick, shake, intro fly-by and finish orbit.
import * as THREE from 'three';

const MODES = [
  { dist: 7.4, height: 3.1, look: 2.2, fov: 70, name: 'Chase' },
  { dist: 11.5, height: 5.4, look: 2.4, fov: 66, name: 'Far' },
  { dist: 4.8, height: 2.0, look: 1.6, fov: 78, name: 'Close' },
];

export class ChaseCam {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000);
    this.mode = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shakeT = 0;
    this.fov = 70;
    this.state = 'chase';
    this.t = 0;
    this.q = {};
    this.initialized = false;
    this.yaw = 0;
  }

  cycle() {
    this.mode = (this.mode + 1) % MODES.length;
    return MODES[this.mode].name;
  }

  shake(amount = 0.5) { this.shakeT = Math.max(this.shakeT, amount); }

  snap(kart) {
    this.initialized = false;
    this.update(1, kart, null);
  }

  update(dt, kart, track) {
    const m = MODES[this.mode];
    this.t += dt;
    const cam = this.camera;
    let targetYaw = kart.heading + kart.driftYaw * 0.45;
    if (!this.initialized) this.yaw = targetYaw;
    let dy = targetYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * (kart.spinT > 0 ? 1.5 : 7));
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);

    let desired = new THREE.Vector3();
    let lookAt = new THREE.Vector3();
    if (this.state === 'intro') {
      // orbit from the front of the kart to behind it
      const a = this.yaw + Math.PI * (1 - Math.min(1, this.t / 2.6));
      const r = 9 - Math.min(1, this.t / 2.6) * 1.6;
      desired.set(kart.pos.x + Math.sin(a) * -r, kart.pos.y + 2.2 + (1 - Math.min(1, this.t / 2.6)) * 2, kart.pos.z + Math.cos(a) * -r);
      lookAt.set(kart.pos.x, kart.pos.y + 1.2, kart.pos.z);
      this.pos.copy(desired);
    } else if (this.state === 'finish') {
      const a = this.t * 0.45;
      desired.set(kart.pos.x + Math.sin(a) * 9, kart.pos.y + 3.5, kart.pos.z + Math.cos(a) * 9);
      lookAt.set(kart.pos.x, kart.pos.y + 1.2, kart.pos.z);
      this.pos.lerp(desired, Math.min(1, dt * 2));
    } else {
      desired.set(kart.pos.x - fx * m.dist, kart.pos.y + m.height, kart.pos.z - fz * m.dist);
      lookAt.set(kart.pos.x + fx * m.look, kart.pos.y + 1.3, kart.pos.z + fz * m.look);
      if (!this.initialized) this.pos.copy(desired);
      const k = 1 - Math.exp(-dt * 10);
      this.pos.x += (desired.x - this.pos.x) * k;
      this.pos.z += (desired.z - this.pos.z) * k;
      this.pos.y += (desired.y - this.pos.y) * (1 - Math.exp(-dt * 5));
    }
    // keep camera above the ground
    if (track) {
      track.query(this.pos.x, Math.max(this.pos.y, kart.pos.y) + 1.5, this.pos.z, this.q, 0);
      const minY = (this.q.lost ? kart.pos.y : this.q.y) + 1.0;
      if (this.pos.y < minY) this.pos.y = minY;
    }
    if (!this.initialized) { this.look.copy(lookAt); this.initialized = true; }
    this.look.lerp(lookAt, Math.min(1, dt * 14));

    cam.position.copy(this.pos);
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const s = this.shakeT * 0.6;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
    }
    cam.lookAt(this.look);
    const speedF = Math.min(1, kart.speed / 35);
    const targetFov = m.fov + speedF * 6 + (kart.boostT > 0 ? 10 : 0);
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 4);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}

/** Free cinematic camera for attract mode and podium. */
export class CinemaCam {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.5, 2500);
    this.t = 0;
    this.shot = 0;
    this.shotT = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
  }

  update(dt, karts, track) {
    this.t += dt;
    this.shotT -= dt;
    if (this.shotT <= 0 || !this.subject || !karts.includes(this.subject)) {
      this.shotT = 5 + Math.random() * 3;
      this.shot = (this.shot + 1) % 4;
      this.subject = karts[Math.floor(Math.random() * karts.length)];
      this.side = Math.random() < 0.5 ? -1 : 1;
      this.fresh = true;
    }
    const k = this.subject;
    if (!k) return;
    const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
    const rx = -Math.cos(k.heading), rz = Math.sin(k.heading);
    const d = new THREE.Vector3();
    const l = new THREE.Vector3(k.pos.x, k.pos.y + 1.2, k.pos.z);
    switch (this.shot) {
      case 0: d.set(k.pos.x - fx * 9 + rx * 3 * this.side, k.pos.y + 3.2, k.pos.z - fz * 9 + rz * 3 * this.side); break;
      case 1: d.set(k.pos.x + fx * 10 + rx * 5 * this.side, k.pos.y + 1.6, k.pos.z + fz * 10 + rz * 5 * this.side); break;
      case 2: d.set(k.pos.x + rx * 10 * this.side, k.pos.y + 14, k.pos.z + rz * 10 * this.side); break;
      default: {
        const a = this.t * 0.25;
        d.set(k.pos.x + Math.sin(a) * 13, k.pos.y + 5, k.pos.z + Math.cos(a) * 13);
      }
    }
    if (this.fresh) { this.pos.copy(d); this.look.copy(l); this.fresh = false; }
    this.pos.lerp(d, Math.min(1, dt * 3));
    this.look.lerp(l, Math.min(1, dt * 6));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }
}
