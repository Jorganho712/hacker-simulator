// TURBO PALS — host application: screens, menus, lobby, garage, settings, game flow.
import { Renderer } from './engine/renderer.js';
import { Audio, MENU_MUSIC, RESULTS_MUSIC } from './audio/audio.js';
import { InputManager } from './core/input.js';
import { loadSettings, saveSettings } from './core/settings.js';
import { HostNet } from './net/hostNet.js';
import { Race, formatTime, ordinal, randomProfile } from './game/race.js';
import { Showroom } from './game/showroom.js';
import { Podium } from './game/podium.js';
import { TRACKS, CUPS, TRACK_BY_ID } from './data/tracks.js';
import { CHARACTERS, getCharacter } from './data/characters.js';
import { KARTS, WHEELS, PAINTS, TRAILS, ACCESSORIES, getKart, getWheels, getPaint, getTrail, computeStats } from './data/karts.js';
import { avatarSVG } from './data/avatars.js';
import { catmullRom, authored } from './track/spline.js';
import { escapeHtml } from './ui/hud.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const POINTS = [15, 12, 10, 8, 6, 4, 3, 2, 1, 0, 0, 0];
// Web-only build (GitHub Pages): no Node server, so phones connect peer-to-peer (net/p2p.js).
const STATIC = window.TP_STATIC === true || typeof window.io !== 'function';
const KEYBOARD_COLOR = '#ff4d6d';
const KART_ICONS = { comet: '🏎️', zipper: '🛵', brickboss: '🧱', hoverblade: '🛸', bubblepod: '🫧', dune: '🏜️', formula: '🏁', hotrod: '🔥', tub: '🛁', rocket: '🚀', monster: '🦖', retro: '🚗' };
const ACC_ICONS = { none: '🚫', spoiler: '🪽', flag: '🚩', antenna: '📡', horns: '🐂', duck: '🦆', jets: '🚀' };
const WHEEL_ICONS = { standard: '⚙️', slick: '💨', monster: '🛞', roller: '🔘', neon: '💡', whitewall: '⚪' };
const TIPS = [
  'Hold DRIFT while turning: the longer you drift, the bigger the boost (blue → orange → pink).',
  'Press DRIFT in the air after a ramp to do a trick and get a landing boost.',
  'Hold the gas just as "1" appears in the countdown for a rocket start. Too early and you stall!',
  'Collect bolts ⚡ — each one makes your kart a little faster (max 10). Getting hit spills them.',
  'Shortcuts are marked with arrows. Some are bumpy — big tyres handle rough ground better.',
  'A Shield blocks one hit. Ghost Mode lets you pass through everything.',
  'The Magnet pulls you towards the racer ahead and steals their bolts.',
  'On phones: tap the ⚙ button to switch between tilt and joystick steering.',
  'Heavy karts push light karts around. Light karts accelerate faster.',
  'Lava, ice and oil spills change how your kart behaves — watch the road!',
];

const SETTINGS_DEF = [
  { head: 'Audio' },
  { key: 'master', label: 'Master volume', type: 'pct' },
  { key: 'music', label: 'Music', type: 'pct' },
  { key: 'sfx', label: 'Sound effects', type: 'pct' },
  { head: 'Racing' },
  { key: 'racers', label: 'Racers on track', options: [4, 6, 8, 10, 12], fmt: (v) => `${v} karts` },
  { key: 'difficulty', label: 'AI difficulty', options: ['easy', 'normal', 'hard'], fmt: (v) => ({ easy: 'Easy', normal: 'Normal', hard: 'Hard' })[v] },
  { key: 'laps', label: 'Laps per race', options: [1, 2, 3, 4, 5], fmt: (v) => `${v} lap${v > 1 ? 's' : ''}` },
  { key: 'speedClass', label: 'Speed class', options: [0.9, 1, 1.12], fmt: (v) => ({ 0.9: 'Chill', 1: 'Standard', 1.12: 'Turbo' })[v] },
  { key: 'camMode', label: 'Camera', options: [0, 1, 2], fmt: (v) => ['Chase', 'Far', 'Close'][v] },
  { head: 'Display & network' },
  { key: 'quality', label: 'Graphics quality', options: ['high', 'medium', 'low'], fmt: (v) => ({ high: 'High', medium: 'Medium', low: 'Low' })[v] },
  { key: 'showFps', label: 'Show FPS', options: [false, true], fmt: (v) => (v ? 'On' : 'Off') },
  { key: 'qrHttps', label: 'Phone link', options: [true, false], fmt: (v) => (v ? 'HTTPS (tilt)' : 'HTTP') },
  { key: '_records', label: 'Time trial records', action: true },
];

class App {
  constructor() {
    this.settings = loadSettings();
    this.renderer = new Renderer($('#gl'));
    this.renderer.setQuality(this.settings.quality);
    this.audio = new Audio();
    this.audio.setVolumes({ master: this.settings.master, music: this.settings.music, sfx: this.settings.sfx });
    this.input = new InputManager();
    this.input.onMenu = (a, src) => this.onMenu(a, src);
    this.net = new HostNet(this.input);
    this.showroom = new Showroom($('#preview-layer'));
    this.dom = { hud: $('#hud') };
    this.screen = null;
    this.history = [];
    this.focusEl = null;
    this.race = null;       // the session currently in play (or the attract demo)
    this.podium = null;
    this.multi = false;     // phones are the players
    this.ctx = null;        // { mode, trackId, cup, ... }
    this.gp = null;
    this.timeScale = 1;
    this.debugAutopilot = false;
    this.netInfo = null;
    this.fps = { n: 0, t: 0 };

    this.bindUI();
    this.isTouch = window.matchMedia('(pointer: coarse)').matches;
    document.body.classList.toggle('touch', this.isTouch);
    this.input.bindTouch($('#touch'));
    this.net.on('lobby', () => this.onLobby());
    this.net.on('status', () => { this.renderJoin(); this.onLobby(); });
    this.net.on('connection', (m) => this.onConnection(m));
    const unlock = () => this.audio.init();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    this.startAttract();
    this.show('s-splash', { replace: true });
    if (STATIC) {
      // web version: phones join over the internet (any network), no IP / certificate options
      $('.join-opts').style.display = 'none';
      $('#s-lobby .steps').innerHTML = `<li>Phones need <b>internet</b> (any Wi-Fi or mobile data).</li>
            <li>Scan the QR code with the phone camera.</li>
            <li>Pick your racer on the phone and press <b>READY</b>.</li>`;
    } else {
      fetch('./api/net').then((r) => r.json()).then((n) => { this.netInfo = n; this.renderJoin(); }).catch(() => {});
    }
    this.applyFpsSetting();

    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
    window.__game = this; // debug hooks (autopilot, timeScale) used for automated testing
  }

  // ================================================================ main loop
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const rawDt = (now - this.last) / 1000;
    const dt = Math.min(0.1, rawDt);
    this.last = now;
    this.input.update(dt);
    if (this.podium) {
      this.podium.update(dt);
      this.podium.render(this.renderer);
    } else if (this.race) {
      const n = this.race.isAttract ? 1 : Math.max(1, Math.round(this.timeScale));
      for (let i = 0; i < n && this.race; i++) this.race.update(dt);
      if (this.race) this.race.render(this.renderer);
    }
    if ((this.race || this.podium) && !document.hidden) this.renderer.adapt(rawDt);
    if (this.pendingResults) {
      const p = this.pendingResults;
      this.pendingResults = null;
      this.showResults(p.race, p.results);
    }
    this.showroom.render(dt);
    this.updateFps(dt);
  }

  updateFps(dt) {
    if (!this.settings.showFps) return;
    this.fps.n++;
    this.fps.t += dt;
    if (this.fps.t >= 0.5) {
      $('#fps').textContent = `${Math.round(this.fps.n / this.fps.t)} fps`;
      this.fps.n = 0;
      this.fps.t = 0;
    }
  }

  applyFpsSetting() { $('#fps').style.display = this.settings.showFps ? 'block' : 'none'; }

  save() { saveSettings(this.settings); }

  // ================================================================ screens & focus
  show(id, { replace = false, focus = null } = {}) {
    if (this.screen && !replace && this.screen !== id) this.history.push(this.screen);
    if (replace) this.history = [];
    for (const s of $$('.screen')) s.classList.toggle('active', s.id === id);
    const prev = this.screen;
    this.screen = id;
    if (prev !== id) this.onLeave(prev);
    this.onEnter(id);
    const el = $('#' + id);
    const target = focus || el.querySelector('[data-nav].primary:not([disabled])') || el.querySelector('[data-nav]:not([disabled]):not(.back)') || el.querySelector('[data-nav]:not([disabled])');
    this.setFocus(target);
    $('#ui').style.pointerEvents = '';
  }

  hideScreens() {
    for (const s of $$('.screen')) s.classList.remove('active');
    this.onLeave(this.screen);
    this.screen = null;
    this.setFocus(null);
  }

  back() {
    if (this.screen === 's-pause') return this.resume();
    if (this.screen === 's-results' || this.screen === 's-loading') return;
    if (this.screen === 's-splash') return;
    const prev = this.history.pop();
    if (!prev) return;
    this.audio.sfx('back');
    if (this.screen === 's-lobby') this.multi = false;
    this.show(prev, { replace: false });
    this.history.pop(); // show() pushed the screen we left; going back should not
  }

  onEnter(id) {
    const phaseFor = {
      's-lobby': ['lobby'],
      's-modes': ['select', { hint: 'Pick a mode on the big screen' }],
      's-cups': ['select', { hint: 'Pick a cup' }],
      's-tracks': ['select', { hint: 'Pick a track' }],
      's-results': ['results', { hint: 'Choose what is next' }],
      's-loading': ['loading'],
      's-pause': ['select', { hint: 'Game paused' }],
    };
    const ph = phaseFor[id] || ['menu'];
    this.net.setPhase(ph[0], ph[1] || {});
    $$('[data-opts]').forEach((e) => this.renderOpts(e));
    if (id === 's-menu') { this.updatePlayersChip(); this.audio.playMusic(MENU_MUSIC); }
    if (id === 's-lobby') this.enterLobby();
    if (id === 's-garage') this.enterGarage();
    if (id === 's-settings') this.renderSettings();
    if (id === 's-cups') this.renderCups();
    if (id === 's-tracks') this.renderTracks();
  }

  onLeave(id) {
    if (id === 's-lobby') for (let i = 0; i < 4; i++) this.showroom.remove('lobby' + i);
    if (id === 's-garage') this.showroom.remove('garage');
  }

  setFocus(el) {
    if (this.focusEl) this.focusEl.classList.remove('focus');
    this.focusEl = el;
    if (el) {
      el.classList.add('focus');
      if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  navigables() {
    const root = this.screen && $('#' + this.screen);
    if (!root) return [];
    return $$('[data-nav]', root).filter((e) => !e.disabled && e.offsetParent !== null);
  }

  moveFocus(dir) {
    const list = this.navigables();
    if (!list.length) return;
    const cur = this.focusEl && list.includes(this.focusEl) ? this.focusEl : null;
    if (!cur) return this.setFocus(list[0]);
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestScore = Infinity;
    for (const e of list) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      let main, cross;
      if (dir === 'up') { main = -dy; cross = dx; } else if (dir === 'down') { main = dy; cross = dx; } else if (dir === 'left') { main = -dx; cross = dy; } else { main = dx; cross = dy; }
      if (main <= 4) continue;
      // left/right only move within the same row (vertical ranges must overlap)
      if ((dir === 'left' || dir === 'right') && (b.bottom < a.top + 4 || b.top > a.bottom - 4)) continue;
      const score = main + Math.abs(cross) * 2.2;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best) { this.setFocus(best); this.audio.sfx('move'); }
  }

  onMenu(action, src) {
    if (this.screen === 's-splash') {
      if (action === 'ok' || src !== 'kb') this.action('start');
      return;
    }
    // in race
    if (!this.screen && this.race && !this.race.isAttract) {
      if (action === 'pause' || action === 'back') this.pause();
      return;
    }
    if (action === 'pause') {
      if (this.screen === 's-pause') this.resume();
      return;
    }
    if (!this.screen || this.screen === 's-loading') return;
    const f = this.focusEl;
    if (action === 'back') return this.back();
    if ((action === 'left' || action === 'right') && f) {
      if (f.dataset.set) { this.changeSetting(f.dataset.set, action === 'left' ? -1 : 1); return; }
      if (f.tagName === 'SELECT') {
        const n = f.options.length;
        f.selectedIndex = (f.selectedIndex + (action === 'left' ? n - 1 : 1)) % n;
        f.dispatchEvent(new Event('change'));
        return;
      }
    }
    if (action === 'ok') {
      if (f && f.tagName === 'INPUT') { f.focus(); return; }
      if (f) f.click();
      return;
    }
    if (['up', 'down', 'left', 'right'].includes(action)) this.moveFocus(action);
  }

  bindUI() {
    const ui = $('#ui');
    ui.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || el.disabled) return;
      this.audio.init();
      this.action(el.dataset.action, el);
    });
    ui.addEventListener('pointerover', (e) => {
      const el = e.target.closest('[data-nav]');
      if (el && el !== this.focusEl && !el.disabled) this.setFocus(el);
    });
    $('#ip-select').addEventListener('change', (e) => { this.settings.lanIp = e.target.value; this.save(); this.renderJoin(); });
    $('#garage-name').addEventListener('change', (e) => {
      this.settings.name = e.target.value.replace(/[^\p{L}\p{N} _\-!?.]/gu, '').trim().slice(0, 12) || 'Player';
      e.target.value = this.settings.name;
      this.save();
    });
    $('#garage-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  }

  toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ================================================================ actions
  action(name, el) {
    const sfx = () => this.audio.sfx('select');
    switch (name) {
      case 'start': sfx(); this.show('s-menu', { replace: true }); break;
      case 'gp': sfx(); this.ctx = { mode: 'race', gp: true }; this.show('s-cups'); break;
      case 'quick': sfx(); this.ctx = { mode: 'race' }; this.show('s-tracks'); break;
      case 'tracks': sfx(); this.ctx = { mode: 'race', browse: true }; this.show('s-tracks'); break;
      case 'tt':
        sfx();
        if (this.multi) return this.toast('Time Trial is single-player');
        this.ctx = { mode: 'timetrial' };
        this.show('s-tracks');
        break;
      case 'battle': sfx(); this.ctx = { mode: 'battle' }; this.startSession(); break;
      case 'multi':
        sfx(); this.net.start(); this.multi = true; this.show('s-lobby'); break;
      case 'garage': sfx(); this.show('s-garage'); break;
      case 'settings': sfx(); this.show('s-settings'); break;
      case 'back': this.back(); break;
      case 'cup': sfx(); this.startGP(CUPS.find((c) => c.id === el.dataset.cup)); break;
      case 'track': sfx(); this.ctx.trackId = el.dataset.track; this.startSession(); break;
      case 'proto':
        sfx();
        this.settings.qrHttps = !this.settings.qrHttps;
        this.save();
        this.renderJoin();
        break;
      case 'kick': this.net.kick(+el.dataset.slot); this.audio.sfx('leave'); break;
      case 'lobby-continue': {
        if (!this.lobbyReady()) { this.audio.sfx('back'); this.toast(this.lobbyStatusText()); return; }
        sfx();
        this.show('s-modes');
        break;
      }
      case 'set': this.changeSetting(el.dataset.set, 1); break;
      case 'pick': this.garagePick(el.dataset.key, el.dataset.val); break;
      case 'gtab': this.garageTab = el.dataset.tab; this.audio.sfx('move'); this.renderGarage(); break;
      case 'resume': this.resume(); break;
      case 'restart': sfx(); this.restart(); break;
      case 'quit': sfx(); this.quitToMenu(); break;
      case 'rematch': sfx(); this.restart(); break;
      case 'next-race': sfx(); this.gp.index++; this.startSession(); break;
      case 'gp-final': sfx(); this.showGPFinal(); break;
      case 'change-track': sfx(); this.endPodium(); this.show(this.ctx.gp ? 's-cups' : 's-tracks', { replace: true }); this.history = [this.multi ? 's-modes' : 's-menu']; break;
      case 'change-mode': sfx(); this.endPodium(); this.show('s-modes', { replace: true }); this.history = ['s-lobby']; break;
      case 'to-lobby': sfx(); this.endPodium(); this.net.resetReady(); this.show('s-lobby', { replace: true }); this.history = ['s-menu']; break;
      case 'menu': sfx(); this.quitToMenu(); break;
      default: console.warn('unknown action', name);
    }
  }

  renderOpts(el) {
    const s = this.settings;
    const cls = { 0.9: 'Chill', 1: 'Standard', 1.12: 'Turbo' }[s.speedClass];
    el.innerHTML = `<span class="chip">Racers <b>${s.racers}</b></span><span class="chip">AI <b>${s.difficulty}</b></span><span class="chip">Laps <b>${s.laps}</b></span><span class="chip">Class <b>${cls}</b></span>`;
  }

  updatePlayersChip() {
    const el = $('#menu-players');
    const players = this.net.players();
    if (players.length) {
      el.innerHTML = `📱 Room <b>${this.net.room || '····'}</b> ${players.map((p) => `<span class="pd" style="background:${p.connected ? p.color : '#555'}"></span>`).join('')}`;
    } else {
      el.innerHTML = `🎮 ${escapeHtml(this.settings.name)} · ${STATIC || this.net.online ? 'phones can join in Local Multiplayer' : 'offline'}`;
    }
  }

  // ================================================================ attract demo / sessions
  startAttract() {
    if (this.race) this.race.dispose();
    const tracks = TRACKS.map((t) => t.id);
    const trackId = tracks[Math.floor(Math.random() * tracks.length)];
    this.race = new Race(this, { mode: 'attract', trackId, humans: [], difficulty: 'normal' });
    this.race.load();
    this.audio.playMusic(MENU_MUSIC);
    document.body.classList.remove('racing');
  }

  humansForSession() {
    if (this.multi) {
      const list = this.net.players().map((p) => ({ slot: p.slot, name: p.name, color: p.color, profile: p.profile, phone: true }));
      this.input.primarySlot = list.length ? list[0].slot : 0;
      return list;
    }
    this.input.primarySlot = 0;
    return [{ slot: 0, name: this.settings.name, color: KEYBOARD_COLOR, profile: { ...this.settings.profile }, phone: false }];
  }

  startGP(cup) {
    const humans = this.humansForSession();
    const used = new Set(humans.map((h) => h.profile.character));
    const pool = CHARACTERS.filter((c) => !used.has(c.id)).sort(() => Math.random() - 0.5);
    const total = Math.max(humans.length, this.settings.racers);
    const roster = pool.slice(0, total - humans.length).map((c) => ({ character: c.id, profile: randomProfile(c.id) }));
    this.gp = { cup, index: 0, roster, standings: new Map() };
    this.ctx = { mode: 'race', gp: true };
    this.startSession();
  }

  sessionOptions() {
    const s = this.settings;
    const c = this.ctx;
    const humans = this.humansForSession();
    const o = { mode: c.mode, humans, laps: s.laps, racers: s.racers, difficulty: s.difficulty, speedClass: s.speedClass };
    if (c.gp) { o.trackId = this.gp.cup.tracks[this.gp.index]; o.aiRoster = this.gp.roster; }
    else if (c.mode !== 'battle') o.trackId = c.trackId;
    return o;
  }

  startSession() {
    if (this.multi && !this.net.players().length) { this.toast('No phones connected'); return; }
    const opts = this.sessionOptions();
    this.endPodium();
    this.show('s-loading', { replace: true });
    const name = opts.mode === 'battle' ? 'Battle Arena' : TRACK_BY_ID[opts.trackId].name;
    $('#loading-text').textContent = this.ctx.gp ? `${this.gp.cup.name} · Race ${this.gp.index + 1}/${this.gp.cup.tracks.length} — ${name}` : name;
    $('#loading-tip').textContent = '💡 ' + TIPS[Math.floor(Math.random() * TIPS.length)];
    this.audio.stopMusic();
    // give the loading screen a frame to paint before the (synchronous) world build
    setTimeout(() => {
      if (this.race) this.race.dispose();
      this.race = null;
      try {
        const race = new Race(this, opts);
        race.load();
        this.race = race;
        this.lastOpts = opts;
        this.hideScreens();
        this.input.racing = true;
        this.input.clearQueues();
        this.input.releaseTouch();
        document.body.classList.add('racing');
      } catch (err) {
        console.error(err);
        this.toast('Could not start: ' + err.message, 5000);
        this.startAttract();
        this.show('s-menu', { replace: true });
      }
    }, 60);
  }

  restart() {
    if (this.gp && this.ctx.gp && this.screen === 's-results' && this.gpFinished) {
      // play the whole cup again
      this.startGP(this.gp.cup);
      return;
    }
    // otherwise (including mid-cup from the pause menu) replay the current race
    this.startSession();
  }

  pause() {
    if (!this.race || this.race.isAttract || this.race.phase === 'results') return;
    this.race.paused = true;
    this.input.racing = false;
    this.input.releaseTouch();
    this.audio.sfx('pause');
    this.show('s-pause', { replace: true });
  }

  resume() {
    if (!this.race) return;
    this.hideScreens();
    this.race.paused = false;
    this.input.racing = true;
    this.input.clearQueues();
    const ph = this.race.phase;
    this.net.setPhase(ph === 'race' || ph === 'finished' ? (this.race.isBattle ? 'battle' : 'race') : 'countdown');
  }

  quitToMenu() {
    this.endPodium();
    this.gp = null;
    this.input.racing = false;
    this.startAttract();
    if (this.multi) { this.net.resetReady(); this.show('s-lobby', { replace: true }); this.history = ['s-menu']; }
    else this.show('s-menu', { replace: true });
  }

  endPodium() {
    if (this.podium) { this.podium.dispose(); this.podium = null; }
  }

  // called by Race from inside its update; handled on the next frame
  onRaceComplete(race, results) {
    this.pendingResults = { race, results };
  }

  // ================================================================ results
  showResults(race, results) {
    const ctx = this.ctx;
    const trackName = race.isBattle ? 'Battle Arena' : race.trackDef.name;
    this.lastResults = results;
    this.gpFinished = false;
    let gpRows = null;
    if (ctx.gp && this.gp) {
      for (const r of results) {
        const key = r.human ? 'h' + r.slot : 'ai:' + r.profile.character;
        const st = this.gp.standings.get(key) || { ...r, points: 0 };
        r.gained = POINTS[r.place - 1] || 0;
        st.points += r.gained;
        st.name = r.name; st.profile = r.profile; st.character = r.character; st.color = r.color;
        this.gp.standings.set(key, st);
        r.total = st.points;
      }
      gpRows = true;
      this.gpFinished = this.gp.index >= this.gp.cup.tracks.length - 1;
    }
    // tear down the race, show the podium
    race.dispose();
    this.race = null;
    this.input.racing = false;
    document.body.classList.remove('racing');
    this.podium = new Podium(results);
    this.audio.playMusic(RESULTS_MUSIC);

    const title = race.isBattle ? 'Battle Results' : race.mode === 'timetrial' ? 'Time Trial' : ctx.gp ? `${this.gp.cup.name} — Race ${this.gp.index + 1}/${this.gp.cup.tracks.length}` : 'Race Results';
    $('#results-title').textContent = title;
    let sub = trackName;
    if (race.mode === 'timetrial') {
      const r = results[0];
      sub += r.newRecord ? ' · <span class="record">NEW RECORD!</span>' : r.prevBest ? ` · Best ${formatTime(r.prevBest)}` : '';
    }
    $('#results-sub').innerHTML = sub;
    $('#results-table').innerHTML = results.map((r, i) => this.resultRow(r, i, race, gpRows)).join('');

    const acts = [];
    if (ctx.gp) {
      if (this.gpFinished) acts.push(['gp-final', 'Final standings ▶', true]);
      else acts.push(['next-race', `Next: ${TRACK_BY_ID[this.gp.cup.tracks[this.gp.index + 1]].name} ▶`, true]);
      acts.push(['menu', 'Quit cup']);
    } else if (race.mode === 'timetrial') {
      acts.push(['rematch', 'Retry ↻', true], ['change-track', 'Change track'], ['menu', 'Menu']);
    } else if (race.isBattle) {
      acts.push(['rematch', 'Rematch ↻', true]);
      if (this.multi) acts.push(['change-mode', 'Change mode']);
      acts.push(['menu', this.multi ? 'Lobby' : 'Menu']);
    } else {
      acts.push(['rematch', 'Rematch ↻', true], ['change-track', 'Change track']);
      if (this.multi) acts.push(['change-mode', 'Change mode']);
      acts.push(['menu', this.multi ? 'Lobby' : 'Menu']);
    }
    $('#results-actions').innerHTML = acts.map(([a, label, p]) => `<button class="btn${p ? ' primary' : ''}" data-nav data-action="${a}">${label}</button>`).join('');
    this.show('s-results', { replace: true });
    // tell each phone how it did
    for (const r of results) if (r.human) this.net.event(r.slot, 'result', { text: race.isBattle ? `${ordinal(r.place)} — ${r.hits} hits` : `You finished ${ordinal(r.place)}` });
  }

  resultRow(r, i, race, gp) {
    const ch = getCharacter(r.profile.character);
    let info = '';
    if (race.isBattle) info = `${'❤'.repeat(r.hearts)}${r.out ? ' out' : ''} · ${r.hits} hit${r.hits === 1 ? '' : 's'}`;
    else info = `${r.estimated ? '~' : ''}${formatTime(r.time)}${r.bestLap ? ` · lap ${formatTime(r.bestLap)}` : ''}`;
    const tag = r.human ? `<span class="tag">${this.multi ? 'P' + (r.slot + 1) : 'YOU'}</span>` : '';
    const pts = gp ? `<div class="pts">${r.total}<small>+${r.gained}</small></div>` : '<div></div>';
    return `<div class="rrow${r.human ? ' human' : ''}" style="--pc:${r.color};animation-delay:${i * 0.06}s"><div class="place">${r.place}</div>${avatarSVG(ch, 40)}<div class="nm">${escapeHtml(r.name)} ${tag}</div><div class="tm">${info}</div>${pts}</div>`;
  }

  showGPFinal() {
    const rows = [...this.gp.standings.values()].sort((a, b) => b.points - a.points);
    rows.forEach((r, i) => { r.place = i + 1; });
    this.endPodium();
    this.podium = new Podium(rows);
    this.audio.sfx('finish');
    $('#results-title').textContent = `${this.gp.cup.name} — Final Standings`;
    const champ = rows[0];
    $('#results-sub').innerHTML = champ.human ? `🏆 ${escapeHtml(champ.name)} wins the cup!` : `🏆 ${escapeHtml(champ.name)} takes the trophy`;
    $('#results-table').innerHTML = rows.map((r, i) => {
      const ch = getCharacter(r.profile.character);
      const tag = r.human ? `<span class="tag">${this.multi ? 'P' + (r.slot + 1) : 'YOU'}</span>` : '';
      return `<div class="rrow${r.human ? ' human' : ''}" style="--pc:${r.color};animation-delay:${i * 0.06}s"><div class="place">${r.place}</div>${avatarSVG(ch, 40)}<div class="nm">${escapeHtml(r.name)} ${tag}</div><div class="tm">${ch.name === r.name ? '' : ch.name}</div><div class="pts">${r.points}</div></div>`;
    }).join('');
    $('#results-actions').innerHTML = `<button class="btn primary" data-nav data-action="rematch">Play cup again ↻</button><button class="btn" data-nav data-action="change-track">Other cup</button><button class="btn" data-nav data-action="menu">${this.multi ? 'Lobby' : 'Menu'}</button>`;
    this.setFocus($('#results-actions [data-nav]'));
    for (const r of rows) if (r.human) this.net.event(r.slot, 'result', { text: `Cup: ${ordinal(r.place)} place` });
  }

  // ================================================================ cups & tracks
  renderCups() {
    $('#cups').innerHTML = CUPS.map((c) => `
      <button class="btn cup" data-nav data-action="cup" data-cup="${c.id}" style="border-color:${c.color}">
        <div class="trophy">🏆</div><b style="color:${c.color}">${c.name}</b>
        <div class="cup-tracks">${c.tracks.map((t) => `<span>${TRACK_BY_ID[t].name}</span>`).join('')}</div>
      </button>`).join('');
  }

  renderTracks() {
    const c = this.ctx || { mode: 'race' };
    $('#tracks-title').textContent = c.mode === 'timetrial' ? 'Time Trial — choose a track' : c.browse ? 'Tracks' : 'Choose a track';
    $('#tracks').innerHTML = TRACKS.map((t, i) => {
      const best = this.bestTime(t.id);
      const sky = t.theme.sky;
      return `<button class="btn track-card" data-nav data-action="track" data-track="${t.id}">
        <div class="art" style="background:linear-gradient(160deg, ${sky[0]}, ${sky[1]} 60%, ${sky[2]})"><span class="num">${i + 1}</span>${best ? `<span class="best">⏱ ${formatTime(best)}</span>` : ''}${trackSVG(t)}</div>
        <div class="info"><b>${t.name}</b><span>${escapeHtml(t.subtitle || '')}</span></div></button>`;
    }).join('');
  }

  bestTime(trackId) {
    try { const g = JSON.parse(localStorage.getItem(`tp_ghost_${trackId}`) || 'null'); return g && g.total; } catch { return null; }
  }

  // ================================================================ lobby
  enterLobby() {
    const slots = $('#slots');
    slots.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const d = document.createElement('div');
      d.className = 'slot';
      d.innerHTML = `<div class="slot-head"><span class="slot-num">P${i + 1}</span><span class="slot-conn"><i class="dot"></i><span></span></span></div>
        <div class="slot-preview"><div class="slot-empty"><div><span class="big">📱</span>Scan the QR code<br>to join</div></div></div>
        <div class="slot-info"><div class="slot-name">—</div><div class="slot-sub">Open slot</div><div class="slot-ready">WAITING</div></div>
        <button class="btn tiny slot-kick" data-nav data-action="kick" data-slot="${i}" title="Remove player">✕</button>`;
      slots.appendChild(d);
    }
    this.renderJoin();
    this.onLobby();
  }

  joinUrl() {
    if (STATIC) return this.net.room ? new URL(`controller.html?room=${this.net.room}`, location.href).href : null;
    const n = this.netInfo;
    if (!n || !this.net.room) return null;
    const ip = this.settings.lanIp && n.addresses.some((a) => a.address === this.settings.lanIp) ? this.settings.lanIp : n.preferred;
    const https = this.settings.qrHttps && n.httpsEnabled;
    return `${https ? 'https' : 'http'}://${ip}:${https ? n.httpsPort : n.httpPort}/play?room=${this.net.room}`;
  }

  renderJoin() {
    if (this.screen !== 's-lobby') return;
    const n = this.netInfo;
    $('#room-code').textContent = this.net.room || '····';
    const url = this.joinUrl();
    const qr = $('#qr');
    if (url && STATIC) {
      // no server to draw the QR code: generate it in the browser
      if (this.qrFor !== url) {
        this.qrFor = url;
        import('../vendor/qrcode-generator/qrcode.mjs').then(({ default: qrcode }) => {
          const q = qrcode(0, 'M');
          q.addData(url);
          q.make();
          if (this.qrFor === url) qr.src = q.createDataURL(8, 2);
        }).catch(() => { $('#join-url').textContent = 'Could not draw the QR code — open: ' + url; });
      }
      $('#join-url').textContent = url;
    } else if (url) {
      const src = `./api/qr?url=${encodeURIComponent(url)}`;
      if (qr.getAttribute('src') !== src) qr.src = src;
      $('#join-url').textContent = url;
    } else {
      qr.removeAttribute('src');
      this.qrFor = null;
      $('#join-url').textContent = this.offlineText();
    }
    if (STATIC) return;
    const sel = $('#ip-select');
    if (n) {
      const cur = url ? new URL(url).hostname : '';
      const opts = n.addresses.length ? n.addresses : [{ name: 'local', address: n.preferred }];
      sel.innerHTML = opts.map((a) => `<option value="${a.address}"${a.address === cur ? ' selected' : ''}>${a.address} (${escapeHtml(a.name)})</option>`).join('');
    }
    const https = this.settings.qrHttps && n && n.httpsEnabled;
    $('#proto-btn').textContent = https ? '🔒 HTTPS' : 'HTTP';
    $('#proto-btn').title = https ? 'Secure link: needed for tilt steering. Tap to use plain HTTP.' : 'Plain HTTP: tilt may not work on phones (joystick still works).';
  }

  onLobby() {
    this.updatePlayersChip();
    if (this.screen !== 's-lobby') return;
    const lobby = this.net.lobby;
    const cards = $$('#slots .slot');
    lobby.forEach((p, i) => {
      const d = cards[i];
      if (!d) return;
      d.style.setProperty('--pc', p ? p.color : 'rgba(255,255,255,.2)');
      d.classList.toggle('joined', !!p);
      d.classList.toggle('ready', !!(p && p.ready));
      const conn = $('.slot-conn', d);
      conn.className = 'slot-conn' + (p ? (p.connected ? ' on' : ' off') : '');
      $('span', conn).textContent = p ? (p.connected ? 'Connected' : 'Reconnecting…') : '';
      $('.slot-empty', d).style.display = p ? 'none' : '';
      $('.slot-kick', d).style.display = p ? '' : 'none';
      if (p) {
        const ch = getCharacter(p.profile.character);
        $('.slot-name', d).textContent = p.name;
        $('.slot-sub', d).textContent = `${ch.name} · ${getKart(p.profile.kart).name}`;
        $('.slot-ready', d).textContent = p.ready ? 'READY!' : 'Choosing…';
        this.showroom.set('lobby' + i, $('.slot-preview', d), p.profile, { auto: 0.7, dist: 7.2, height: 2.8 });
      } else {
        $('.slot-name', d).textContent = '—';
        $('.slot-sub', d).textContent = 'Open slot';
        $('.slot-ready', d).textContent = 'WAITING';
        this.showroom.remove('lobby' + i);
      }
    });
    $('#lobby-status').textContent = this.lobbyStatusText();
    $('#lobby-go').classList.toggle('pulse', this.lobbyReady());
  }

  lobbyReady() {
    const ps = this.net.players();
    return ps.length > 0 && ps.every((p) => p.ready || !p.connected);
  }

  offlineText() {
    if (STATIC) return this.net.netError || 'Connecting to the online multiplayer service…';
    return this.net.online ? 'Loading network info…' : 'Connecting to the game server…';
  }

  lobbyStatusText() {
    const ps = this.net.players();
    if (!this.net.online) return this.offlineText();
    if (!ps.length) return 'Waiting for players… scan the QR code with up to 4 phones.';
    const waiting = ps.filter((p) => p.connected && !p.ready);
    if (waiting.length) return `${ps.length} player${ps.length > 1 ? 's' : ''} joined · waiting for ${waiting.map((p) => p.name).join(', ')} to press READY`;
    return `${ps.length} player${ps.length > 1 ? 's' : ''} ready! Press Continue.${ps.length < 4 ? ' More phones can still join.' : ''}`;
  }

  onConnection(m) {
    const p = this.net.lobby[m.slot];
    const name = p ? p.name : `P${m.slot + 1}`;
    if (m.connected) { this.audio.sfx('join'); if (m.rejoined) this.toast(`${name} reconnected`); }
    else {
      this.audio.sfx('leave');
      this.toast(this.race && !this.race.isAttract ? `${name} disconnected — auto-pilot until they reconnect` : `${name} disconnected`, 3000);
    }
  }

  // ================================================================ garage
  enterGarage() {
    $('#garage-name').value = this.settings.name;
    this.garageTab = this.garageTab || 'character';
    this.showroom.set('garage', $('#garage-stage'), this.settings.profile, { draggable: true, auto: 0.35, dist: 11.5, height: 3.8, fov: 30, disc: '#3a2a7a' });
    this.renderGarage();
  }

  renderGarage() {
    const tabs = [['character', 'Racer'], ['kart', 'Kart'], ['wheels', 'Wheels'], ['color', 'Paint'], ['trail', 'Trail'], ['accessory', 'Extras']];
    $('#garage-tabs').innerHTML = tabs.map(([id, l]) => `<button class="btn${this.garageTab === id ? ' on' : ''}" data-nav data-action="gtab" data-tab="${id}">${l}</button>`).join('');
    const p = this.settings.profile;
    let items = [];
    switch (this.garageTab) {
      case 'character': items = CHARACTERS.map((c) => [c.id, `${avatarSVG(c, 54)}${c.name}`]); break;
      case 'kart': items = KARTS.map((k) => [k.id, `<span class="ic">${KART_ICONS[k.id] || '🏎️'}</span>${k.name}`]); break;
      case 'wheels': items = WHEELS.map((w) => [w.id, `<span class="ic">${WHEEL_ICONS[w.id] || '⚙️'}</span>${w.name}`]); break;
      case 'color': items = PAINTS.map((c, i) => [String(i), `<span class="sw" style="background:${c.hex}"></span>${c.name}`]); break;
      case 'trail': items = TRAILS.map((t) => [t.id, `<span class="tr" style="background:linear-gradient(90deg, ${t.colors.join(',')})"></span>${t.name}`]); break;
      case 'accessory':
        items = ACCESSORIES.map((a) => [a.id, `<span class="ic">${ACC_ICONS[a.id] || '✨'}</span>${a.name}`]);
        items.push(['_glow', `<span class="ic">${p.underglow ? '🟣' : '⚫'}</span>Underglow ${p.underglow ? 'ON' : 'OFF'}`]);
        break;
    }
    const cur = this.garageTab === 'color' ? String(p.color) : p[this.garageTab];
    $('#garage-choices').innerHTML = items.map(([v, html]) => `<button class="btn choice${v === cur || (v === '_glow' && p.underglow) ? ' on' : ''}" data-nav data-action="pick" data-key="${this.garageTab}" data-val="${v}">${html}</button>`).join('');
    this.renderGarageInfo();
  }

  renderGarageInfo() {
    const p = this.settings.profile;
    const ch = getCharacter(p.character);
    let title = '', desc = '';
    switch (this.garageTab) {
      case 'character': title = `${ch.name} — ${ch.title}`; desc = `${ch.personality} · ${ch.weightClass} class`; break;
      case 'kart': { const k = getKart(p.kart); title = k.name; desc = k.desc; break; }
      case 'wheels': { const w = getWheels(p.wheels); title = w.name; desc = w.desc; break; }
      case 'color': title = getPaint(p.color).name; desc = 'Body paint for your kart.'; break;
      case 'trail': title = getTrail(p.trail).name + ' trail'; desc = 'Shown behind your kart while boosting.'; break;
      default: title = ACCESSORIES.find((a) => a.id === p.accessory)?.name || 'Extras'; desc = 'Accessories and underglow are cosmetic.';
    }
    $('#garage-title').textContent = title;
    $('#garage-desc').textContent = desc;
    const st = computeStats(ch, p);
    $('#garage-stats').innerHTML = [['speed', 'SPEED'], ['accel', 'ACCELERATION'], ['handling', 'HANDLING'], ['weight', 'WEIGHT']].map(([k, l]) => `<div class="stat">${l}<div class="bar"><i style="width:${(st[k] / 6) * 100}%"></i></div></div>`).join('');
  }

  garagePick(key, val) {
    const p = this.settings.profile;
    if (val === '_glow') p.underglow = !p.underglow;
    else if (key === 'color') p.color = +val;
    else p[key] = val;
    this.audio.sfx('select');
    this.save();
    this.showroom.set('garage', $('#garage-stage'), p, { draggable: true });
    const focusVal = val;
    this.renderGarage();
    this.setFocus($(`#garage-choices [data-val="${focusVal}"]`));
  }

  // ================================================================ settings
  renderSettings() {
    const s = this.settings;
    const html = SETTINGS_DEF.filter((d) => !(STATIC && d.key === 'qrHttps')).map((d) => {
      if (d.head) return `<div class="set-head">${d.head}</div>`;
      let val;
      if (d.action) {
        const n = TRACKS.filter((t) => this.bestTime(t.id)).length;
        val = this.confirmClear ? 'Press again to delete' : n ? `${n} saved · clear` : 'none saved';
      } else if (d.type === 'pct') val = `${Math.round(s[d.key] * 100)}%`;
      else val = d.fmt(s[d.key]);
      return `<button class="btn set-row" data-nav data-action="set" data-set="${d.key}"><span>${d.label}</span><span class="val"><span class="arrow">◀</span><b>${val}</b><span class="arrow">▶</span></span></button>`;
    }).join('');
    $('#settings-list').innerHTML = html;
  }

  changeSetting(key, dir) {
    const s = this.settings;
    const d = SETTINGS_DEF.find((x) => x.key === key);
    if (!d) return;
    if (d.action) {
      if (key === '_records') {
        if (!this.confirmClear) { this.confirmClear = true; clearTimeout(this.confirmT); this.confirmT = setTimeout(() => { this.confirmClear = false; if (this.screen === 's-settings') this.rerenderSettings(); }, 3000); }
        else {
          this.confirmClear = false;
          for (const t of TRACKS) localStorage.removeItem(`tp_ghost_${t.id}`);
          this.toast('Time trial records cleared');
        }
        this.rerenderSettings();
      }
      return;
    }
    if (d.type === 'pct') s[key] = Math.max(0, Math.min(1, Math.round((s[key] + dir * 0.1) * 10) / 10));
    else {
      const i = d.options.indexOf(s[key]);
      s[key] = d.options[(Math.max(0, i) + dir + d.options.length) % d.options.length];
    }
    this.save();
    this.audio.sfx('move');
    if (['master', 'music', 'sfx'].includes(key)) this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    if (key === 'quality') this.renderer.setQuality(s.quality);
    if (key === 'showFps') this.applyFpsSetting();
    this.rerenderSettings();
  }

  rerenderSettings() {
    const key = this.focusEl && this.focusEl.dataset.set;
    this.renderSettings();
    if (key) this.setFocus($(`#settings-list [data-set="${key}"]`));
  }
}

// ---------------------------------------------------------------- track thumbnails
function trackSVG(t) {
  const pts = catmullRom(authored(t.points), true, 6);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]); }
  const s = 90 / Math.max(maxX - minX, maxZ - minZ);
  const ox = (100 - (maxX - minX) * s) / 2, oz = (100 - (maxZ - minZ) * s) / 2;
  const P = (p) => `${(ox + (p[0] - minX) * s).toFixed(1)},${(oz + (maxZ - p[2]) * s).toFixed(1)}`;
  const d = 'M' + pts.map(P).join('L') + 'Z';
  const st = P(pts[0]).split(',');
  return `<svg viewBox="0 0 100 100"><path d="${d}" fill="none" stroke="#1b0f3b" stroke-width="9" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${t.theme.road.edge[0] || '#fff'}" stroke-width="5.5" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-dasharray="3 3" stroke-linejoin="round"/><circle cx="${st[0]}" cy="${st[1]}" r="4" fill="#ffd23f" stroke="#1b0f3b" stroke-width="2"/></svg>`;
}

new App();
