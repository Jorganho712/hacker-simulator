// Procedural canvas textures (no image files needed).
import * as THREE from 'three';

const cache = new Map();

export function canvasTexture(key, w, h, draw, opts = {}) {
  if (key && cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (opts.nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  if (key) cache.set(key, t);
  return t;
}

// deterministic random
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function speckle(g, w, h, color, alpha, count, size, rand) {
  g.fillStyle = color;
  g.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    const r = rand() * size + 0.5;
    g.fillRect(rand() * w, rand() * h, r, r);
  }
  g.globalAlpha = 1;
}

export function roadTexture(theme) {
  const r = theme.road;
  return canvasTexture('road:' + r.base + r.line + theme.scenery, 256, 512, (g, w, h) => {
    const rand = rng(7);
    g.fillStyle = r.base;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, '#ffffff', 0.05, 2500, 2, rand);
    speckle(g, w, h, '#000000', 0.08, 2500, 2, rand);
    if (theme.scenery === 'cyber') {
      g.strokeStyle = r.line;
      g.globalAlpha = 0.35;
      g.lineWidth = 2;
      for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      g.globalAlpha = 1;
    }
    if (theme.scenery === 'jungle') {
      // tyre tracks in dirt
      g.fillStyle = 'rgba(60,40,20,.18)';
      g.fillRect(w * 0.27, 0, 18, h);
      g.fillRect(w * 0.67, 0, 18, h);
    }
    // edge lines
    g.fillStyle = r.edge ? r.edge[1] : '#fff';
    g.globalAlpha = 0.9;
    g.fillRect(6, 0, 6, h);
    g.fillRect(w - 12, 0, 6, h);
    g.globalAlpha = 1;
    // center dashes
    g.fillStyle = r.line;
    for (let y = 0; y < h; y += 128) g.fillRect(w / 2 - 4, y + 20, 8, 70);
  });
}

export function stripeTexture(colors, key, horizontal = false) {
  return canvasTexture('stripe:' + colors.join() + key + horizontal, 64, 64, (g, w, h) => {
    const n = colors.length;
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[i];
      if (horizontal) g.fillRect(0, (i * h) / n, w, h / n);
      else g.fillRect((i * w) / n, 0, w / n, h);
    }
  });
}

export function diagonalStripes(c1, c2) {
  return canvasTexture('diag:' + c1 + c2, 128, 128, (g, w, h) => {
    g.fillStyle = c1;
    g.fillRect(0, 0, w, h);
    g.fillStyle = c2;
    for (let i = -h; i < w + h; i += 32) {
      g.beginPath();
      g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - h, h); g.lineTo(i - h, h);
      g.fill();
    }
  });
}

export function noiseTexture(base, key, amount = 0.12, blotches = true) {
  return canvasTexture('noise:' + base + key, 256, 256, (g, w, h) => {
    const rand = rng(key.length * 31 + 3);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    if (blotches) {
      for (let i = 0; i < 60; i++) {
        g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${amount * 0.5})` : `rgba(0,0,0,${amount * 0.6})`;
        g.beginPath();
        g.arc(rand() * w, rand() * h, 8 + rand() * 30, 0, Math.PI * 2);
        g.fill();
      }
    }
    speckle(g, w, h, '#ffffff', amount, 3000, 2, rand);
    speckle(g, w, h, '#000000', amount, 3000, 2, rand);
  });
}

export function checkerTexture(a = '#ffffff', b = '#111111', n = 8) {
  return canvasTexture('check:' + a + b + n, 128, 128, (g, w, h) => {
    const s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? a : b;
      g.fillRect(x * s, y * s, s, s);
    }
  }, { nearest: true });
}

export function windowsTexture(lit = '#ffd27a', dark = '#1c1836', key = '') {
  return canvasTexture('win:' + lit + dark + key, 128, 256, (g, w, h) => {
    const rand = rng(99 + key.length);
    g.fillStyle = dark;
    g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 16) {
      for (let x = 8; x < w - 8; x += 16) {
        g.fillStyle = rand() < 0.45 ? lit : 'rgba(255,255,255,0.05)';
        g.fillRect(x, y, 9, 10);
      }
    }
  });
}

export function chevronTexture(color = '#00f5ff') {
  return canvasTexture('chev:' + color, 128, 256, (g, w, h) => {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = color;
    g.lineWidth = 18;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let y = 40; y < h; y += 90) {
      g.beginPath();
      g.moveTo(20, y + 30); g.lineTo(w / 2, y - 10); g.lineTo(w - 20, y + 30);
      g.stroke();
    }
  });
}

export function glowTexture() {
  return canvasTexture('glow', 128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, { clamp: true });
}

export function blobShadowTexture() {
  return canvasTexture('blob', 128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(0,0,0,.6)');
    gr.addColorStop(0.6, 'rgba(0,0,0,.35)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, { clamp: true });
}

export function textTexture(text, { color = '#fff', bg = 'rgba(0,0,0,0)', font = 'Bungee', size = 90, w = 512, h = 128, glow = null } = {}) {
  return canvasTexture('text:' + text + color + bg + w + h + glow, w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.font = `${size}px ${font}, Fredoka, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (glow) { g.shadowColor = glow; g.shadowBlur = 24; }
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2 + 4);
  }, { clamp: true });
}

export function itemBoxTexture() {
  return canvasTexture('itembox', 128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, 'rgba(255,120,220,.9)');
    gr.addColorStop(0.5, 'rgba(120,200,255,.9)');
    gr.addColorStop(1, 'rgba(255,230,120,.9)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    g.lineWidth = 10;
    g.strokeRect(5, 5, w - 10, h - 10);
    // original "pal badge": a four-point spark inside a ring
    g.shadowColor = 'rgba(0,0,0,.35)';
    g.shadowBlur = 8;
    g.strokeStyle = '#fff';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(w / 2, h / 2, 36, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#fff';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 30 : 9;
      g.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  }, { clamp: true });
}

let toonMap = null;
export function toonGradient() {
  if (toonMap) return toonMap;
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 235, 235, 235, 255, 255, 255, 255, 255]);
  toonMap = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  toonMap.magFilter = THREE.NearestFilter;
  toonMap.minFilter = THREE.NearestFilter;
  toonMap.generateMipmaps = false;
  toonMap.needsUpdate = true;
  return toonMap;
}
