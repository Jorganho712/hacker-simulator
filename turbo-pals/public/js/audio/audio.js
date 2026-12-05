// Fully synthesized audio (WebAudio): sound effects, kart engines and a procedural
// music sequencer that gives every track its own tune, tempo, scale and instruments.
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function seeded(seed) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.55, sfx: 0.8 };
    this.music = null;
    this.engines = new Set();
    this.unlocked = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master.connect(this.comp).connect(c.destination);
    this.musicBus = c.createGain();
    this.sfxBus = c.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    // noise buffer
    const len = c.sampleRate;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // simple delay for music space
    this.delay = c.createDelay(1);
    this.delay.delayTime.value = 0.28;
    this.fb = c.createGain();
    this.fb.gain.value = 0.25;
    const wet = c.createGain();
    wet.gain.value = 0.22;
    this.delay.connect(this.fb).connect(this.delay);
    this.delay.connect(wet).connect(this.musicBus);
    this.applyVolumes();
    this.unlocked = true;
    if (this.pendingMusic) { const p = this.pendingMusic; this.pendingMusic = null; this.playMusic(p); }
  }

  setVolumes(v) {
    Object.assign(this.vol, v);
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
  }

  // ---------------------------------------------------------------- primitives
  tone({ type = 'square', f = 440, f2 = null, dur = 0.15, vol = 0.3, attack = 0.005, when = 0, bus = null, filter = null, detune = 0 }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const fl = c.createBiquadFilter();
      fl.type = filter.type || 'lowpass';
      fl.frequency.value = filter.f;
      fl.Q.value = filter.q || 1;
      o.connect(fl);
      node = fl;
    }
    node.connect(g).connect(bus || this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noiseBurst({ dur = 0.2, vol = 0.3, f = 2000, f2 = null, type = 'bandpass', q = 1, when = 0, bus = null }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    fl.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(bus || this.sfxBus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------------- sound effects
  sfx(name, opt = {}) {
    if (!this.ctx) return;
    const v = opt.vol ?? 1;
    switch (name) {
      case 'move': this.tone({ type: 'triangle', f: 660, f2: 880, dur: 0.06, vol: 0.12 * v }); break;
      case 'select':
        this.tone({ type: 'square', f: 523, dur: 0.08, vol: 0.12 * v, filter: { f: 3000 } });
        this.tone({ type: 'square', f: 784, dur: 0.12, vol: 0.12 * v, when: 0.07, filter: { f: 3000 } });
        break;
      case 'back': this.tone({ type: 'square', f: 440, f2: 260, dur: 0.12, vol: 0.12 * v, filter: { f: 2000 } }); break;
      case 'join':
        [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.18, vol: 0.18 * v, when: i * 0.07 }));
        break;
      case 'leave': [659, 440].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.2, vol: 0.15 * v, when: i * 0.1 })); break;
      case 'ready': this.tone({ type: 'square', f: 880, dur: 0.1, vol: 0.12 * v, filter: { f: 3500 } }); this.tone({ type: 'square', f: 1320, dur: 0.15, vol: 0.12 * v, when: 0.08, filter: { f: 3500 } }); break;
      case 'count': this.tone({ type: 'square', f: 440, dur: 0.35, vol: 0.25 * v, filter: { f: 2500 } }); break;
      case 'go': this.tone({ type: 'square', f: 880, dur: 0.7, vol: 0.28 * v, filter: { f: 3000 } }); this.tone({ type: 'sawtooth', f: 440, dur: 0.7, vol: 0.12 * v, filter: { f: 1500 } }); break;
      case 'box': this.noiseBurst({ dur: 0.25, vol: 0.25 * v, f: 3000, f2: 8000, type: 'bandpass', q: 2 }); this.tone({ type: 'triangle', f: 1200, f2: 1800, dur: 0.15, vol: 0.12 * v }); break;
      case 'roll': this.tone({ type: 'square', f: 900 + Math.random() * 400, dur: 0.03, vol: 0.05 * v, filter: { f: 4000 } }); break;
      case 'itemget': [784, 988, 1319].forEach((f, i) => this.tone({ type: 'square', f, dur: 0.1, vol: 0.12 * v, when: i * 0.05, filter: { f: 4000 } })); break;
      case 'bolt': this.tone({ type: 'triangle', f: 1568, f2: 2093, dur: 0.12, vol: 0.14 * v }); this.tone({ type: 'sine', f: 2637, dur: 0.15, vol: 0.08 * v, when: 0.05 }); break;
      case 'boost':
        this.noiseBurst({ dur: 0.7, vol: 0.35 * v, f: 500, f2: 2500, type: 'bandpass', q: 0.8 });
        this.tone({ type: 'sawtooth', f: 120, f2: 360, dur: 0.6, vol: 0.18 * v, filter: { f: 1200 } });
        break;
      case 'miniturbo': this.noiseBurst({ dur: 0.35, vol: 0.3 * v, f: 900, f2: 3000, q: 1 }); this.tone({ type: 'square', f: 300 + (opt.level || 1) * 120, f2: 900, dur: 0.25, vol: 0.1 * v, filter: { f: 2500 } }); break;
      case 'driftlevel': this.tone({ type: 'triangle', f: 800 + (opt.level || 1) * 250, dur: 0.1, vol: 0.12 * v }); break;
      case 'hop': this.tone({ type: 'triangle', f: 300, f2: 520, dur: 0.1, vol: 0.12 * v }); break;
      case 'land': this.noiseBurst({ dur: 0.18, vol: 0.25 * v, f: 300, type: 'lowpass' }); break;
      case 'launch': this.tone({ type: 'sawtooth', f: 200, f2: 600, dur: 0.3, vol: 0.12 * v, filter: { f: 1800 } }); break;
      case 'trick': [660, 990].forEach((f, i) => this.tone({ type: 'square', f, dur: 0.08, vol: 0.12 * v, when: i * 0.06, filter: { f: 3000 } })); break;
      case 'wall': this.noiseBurst({ dur: 0.2, vol: 0.35 * v, f: 400, type: 'lowpass' }); this.tone({ type: 'square', f: 90, f2: 50, dur: 0.15, vol: 0.18 * v }); break;
      case 'bump': this.noiseBurst({ dur: 0.15, vol: 0.3 * v, f: 600, type: 'lowpass' }); this.tone({ type: 'triangle', f: 160, f2: 90, dur: 0.12, vol: 0.2 * v }); break;
      case 'hit':
        this.noiseBurst({ dur: 0.5, vol: 0.4 * v, f: 1500, f2: 200, q: 1 });
        this.tone({ type: 'square', f: 600, f2: 120, dur: 0.5, vol: 0.18 * v, filter: { f: 2000 } });
        break;
      case 'zap': this.tone({ type: 'sawtooth', f: 1800, f2: 200, dur: 0.3, vol: 0.18 * v, filter: { f: 4000 } }); this.noiseBurst({ dur: 0.25, vol: 0.25 * v, f: 5000, q: 3 }); break;
      case 'shield': this.tone({ type: 'sine', f: 400, f2: 1200, dur: 0.4, vol: 0.2 * v }); this.tone({ type: 'triangle', f: 800, f2: 1600, dur: 0.4, vol: 0.1 * v, when: 0.05 }); break;
      case 'shieldpop': this.noiseBurst({ dur: 0.3, vol: 0.3 * v, f: 4000, q: 2 }); this.tone({ type: 'sine', f: 1500, f2: 300, dur: 0.3, vol: 0.15 * v }); break;
      case 'goo': this.tone({ type: 'sine', f: 300, f2: 80, dur: 0.35, vol: 0.3 * v }); this.noiseBurst({ dur: 0.25, vol: 0.15 * v, f: 500, type: 'lowpass' }); break;
      case 'wave': this.tone({ type: 'sine', f: 150, f2: 50, dur: 0.6, vol: 0.4 * v }); this.noiseBurst({ dur: 0.5, vol: 0.3 * v, f: 800, f2: 200, type: 'lowpass' }); break;
      case 'orb': this.tone({ type: 'sawtooth', f: 400, f2: 1200, dur: 0.25, vol: 0.14 * v, filter: { f: 3000 } }); break;
      case 'magnet': this.tone({ type: 'sine', f: 200, f2: 400, dur: 0.5, vol: 0.2 * v }); this.tone({ type: 'sine', f: 205, f2: 405, dur: 0.5, vol: 0.2 * v }); break;
      case 'ghost': this.tone({ type: 'sine', f: 900, f2: 300, dur: 0.8, vol: 0.18 * v, detune: 20 }); this.tone({ type: 'sine', f: 912, f2: 310, dur: 0.8, vol: 0.12 * v }); break;
      case 'burn': this.noiseBurst({ dur: 0.6, vol: 0.4 * v, f: 1200, f2: 300, q: 0.7 }); this.tone({ type: 'sawtooth', f: 300, f2: 80, dur: 0.5, vol: 0.15 * v }); break;
      case 'splash': this.noiseBurst({ dur: 0.25, vol: 0.15 * v, f: 2500, f2: 800, q: 0.7 }); break;
      case 'slip': this.tone({ type: 'sine', f: 1200, f2: 300, dur: 0.4, vol: 0.15 * v }); break;
      case 'lap': [784, 988, 1175].forEach((f, i) => this.tone({ type: 'square', f, dur: 0.12, vol: 0.15 * v, when: i * 0.09, filter: { f: 3500 } })); break;
      case 'finallap': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone({ type: 'square', f, dur: 0.14, vol: 0.16 * v, when: i * 0.11, filter: { f: 3500 } })); break;
      case 'finish':
        [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone({ type: 'square', f, dur: 0.25, vol: 0.16 * v, when: i * 0.1, filter: { f: 4000 } }));
        this.tone({ type: 'triangle', f: 262, dur: 1.2, vol: 0.2 * v, when: 0.5 });
        break;
      case 'lose': [392, 370, 349, 330].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.3, vol: 0.16 * v, when: i * 0.22 })); break;
      case 'horn': {
        const p = opt.pitch || 1;
        this.tone({ type: 'square', f: 392 * p, dur: 0.45, vol: 0.16 * v, filter: { f: 1800 } });
        this.tone({ type: 'square', f: 494 * p, dur: 0.45, vol: 0.12 * v, filter: { f: 1800 } });
        break;
      }
      case 'respawn': this.tone({ type: 'triangle', f: 400, f2: 900, dur: 0.4, vol: 0.12 * v }); break;
      case 'pause': this.tone({ type: 'triangle', f: 600, dur: 0.1, vol: 0.12 * v }); this.tone({ type: 'triangle', f: 400, dur: 0.1, vol: 0.12 * v, when: 0.08 }); break;
      case 'eliminated': this.tone({ type: 'sawtooth', f: 600, f2: 60, dur: 0.9, vol: 0.2 * v, filter: { f: 2000 } }); break;
    }
  }

  // ---------------------------------------------------------------- engines
  createEngine(pitch = 1) {
    if (!this.ctx) return null;
    const c = this.ctx;
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    const fl = c.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 700;
    fl.Q.value = 2;
    const g = c.createGain();
    g.gain.value = 0;
    o1.connect(fl);
    o2.connect(fl);
    fl.connect(g).connect(this.sfxBus);
    o1.start();
    o2.start();
    const eng = {
      setState: (speed, boost, volume = 1) => {
        const t = c.currentTime;
        const f = (48 + speed * 3.6 + (boost ? 30 : 0)) * pitch;
        o1.frequency.setTargetAtTime(f, t, 0.05);
        o2.frequency.setTargetAtTime(f * 0.501, t, 0.05);
        fl.frequency.setTargetAtTime(500 + speed * 40 + (boost ? 900 : 0), t, 0.06);
        g.gain.setTargetAtTime(0.045 * volume, t, 0.08);
      },
      stop: () => {
        try {
          g.gain.setTargetAtTime(0, c.currentTime, 0.05);
          o1.stop(c.currentTime + 0.3);
          o2.stop(c.currentTime + 0.3);
        } catch { /* already stopped */ }
        this.engines.delete(eng);
      },
    };
    this.engines.add(eng);
    return eng;
  }

  stopEngines() {
    for (const e of [...this.engines]) e.stop();
  }

  // ---------------------------------------------------------------- music
  playMusic(p) {
    if (!this.ctx) { this.pendingMusic = p; return; }
    if (this.music && this.music.key === JSON.stringify(p)) return;
    this.stopMusic();
    const c = this.ctx;
    const key = JSON.stringify(p);
    const scale = SCALES[p.scale] || SCALES.minor;
    const rand = seeded(p.seed || 1);
    const stepDur = 60 / p.bpm / 4; // 16th notes
    // generate a 4-bar melody (64 steps) + bass from the chord progression
    const melody = [];
    let deg = 7;
    for (let i = 0; i < 64; i++) {
      const strong = i % 4 === 0;
      const play = strong ? rand() < 0.85 : rand() < (p.vibe === 'arp' ? 0.75 : 0.38);
      if (play) {
        deg += Math.floor(rand() * 5) - 2;
        deg = Math.max(3, Math.min(13, deg));
        melody.push(deg);
      } else melody.push(null);
    }
    const out = c.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(1, c.currentTime, 0.4);
    out.connect(this.musicBus);
    out.connect(this.delay);
    const noteOf = (d, oct = 0) => {
      const o = Math.floor(d / 7);
      return p.root + 12 * (o + oct) + scale[((d % 7) + 7) % 7];
    };
    const music = { key, out, step: 0, next: c.currentTime + 0.1, timer: null, p };
    const schedule = () => {
      while (music.next < c.currentTime + 0.15) {
        const s = music.step % 64;
        const bar = Math.floor(s / 16);
        const chord = p.prog[bar % p.prog.length];
        const t = music.next - c.currentTime;
        // drums
        const kick = p.drums === 'four' ? s % 4 === 0 : p.drums === 'half' ? s % 8 === 0 : p.drums === 'break' ? [0, 6, 10].includes(s % 16) : p.drums === 'heavy' ? s % 4 === 0 || s % 16 === 14 : p.drums === 'bounce' ? s % 8 === 0 || s % 8 === 3 : s % 8 === 0;
        if (kick) this.tone({ type: 'sine', f: 150, f2: 45, dur: 0.22, vol: 0.5, when: t, bus: out });
        if (s % 8 === 4 && p.drums !== 'light') this.noiseBurst({ dur: 0.16, vol: 0.22, f: 1800, type: 'bandpass', q: 0.8, when: t, bus: out });
        if (s % 2 === 0) this.noiseBurst({ dur: 0.04, vol: p.drums === 'light' ? 0.05 : 0.08, f: 8000, type: 'highpass', when: t, bus: out });
        // bass
        if (s % 4 === 0 || (p.drums === 'heavy' && s % 2 === 0)) {
          this.tone({ type: p.bass, f: mtof(noteOf(chord, -1)), dur: stepDur * (p.drums === 'heavy' ? 1.8 : 3.2), vol: 0.16, when: t, bus: out, filter: { f: 900 } });
        }
        // pad / chord stabs
        if (s % 16 === 0) {
          for (const iv of [0, 2, 4]) this.tone({ type: 'triangle', f: mtof(noteOf(chord + iv, 0)), dur: stepDur * 14, vol: 0.035, attack: 0.08, when: t, bus: out });
        }
        // lead
        if (p.vibe === 'arp' && s % 2 === 0) {
          const arp = [0, 2, 4, 7][(s / 2) % 4];
          this.tone({ type: p.lead, f: mtof(noteOf(chord + arp, 1)), dur: stepDur * 1.6, vol: 0.05, when: t, bus: out, filter: { f: 2600 } });
        }
        const m = melody[s];
        if (m !== null && (music.step >= 64 || p.vibe !== 'arp')) {
          const vol = p.vibe === 'bells' ? 0.08 : p.vibe === 'marimba' ? 0.1 : 0.06;
          this.tone({ type: p.lead, f: mtof(noteOf(m + (chord % 2), 1)), dur: stepDur * (p.vibe === 'bells' ? 4 : 1.8), vol, when: t, bus: out, filter: { f: p.vibe === 'rock' ? 2200 : 3200 } });
        }
        music.step++;
        music.next += stepDur;
      }
    };
    music.timer = setInterval(schedule, 25);
    schedule();
    this.music = music;
  }

  stopMusic() {
    if (!this.music) return;
    const m = this.music;
    clearInterval(m.timer);
    if (this.ctx) {
      m.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      setTimeout(() => m.out.disconnect(), 1200);
    }
    this.music = null;
    this.pendingMusic = null;
  }
}

export const MENU_MUSIC = { bpm: 116, root: 53, scale: 'mixolydian', lead: 'square', bass: 'triangle', prog: [0, 3, 4, 3], seed: 3, drums: 'bounce', vibe: 'chip' };
export const RESULTS_MUSIC = { bpm: 100, root: 55, scale: 'major', lead: 'triangle', bass: 'triangle', prog: [0, 3, 4, 0], seed: 9, drums: 'light', vibe: 'bells' };
