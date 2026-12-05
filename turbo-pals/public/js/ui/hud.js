// In-race HUD: one panel per split-screen viewport + a shared minimap and feed.
import { ITEMS, ITEM_IDS, BOLT_SVG } from '../data/items.js';

const ORD = (n) => ['th', 'st', 'nd', 'rd'][((n % 100) - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th';
const fmt = (t) => {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};
const POS_COLORS = ['#ffd23f', '#d9e2f2', '#ff9f43', '#9be7ff', '#9be7ff', '#9be7ff', '#9be7ff', '#9be7ff'];

export class Hud {
  constructor(root, race, rects) {
    this.root = root;
    this.race = race;
    root.innerHTML = '';
    root.classList.add('on');
    root.classList.toggle('split', rects.length > 1);
    this.views = race.humans.map((k, i) => this.makeView(k, rects[i], i));
    // minimap
    this.map = document.createElement('canvas');
    this.map.className = 'hud-minimap ' + (rects.length === 1 ? 'corner' : rects.length === 2 ? 'bottom' : 'center');
    this.map.width = 360;
    this.map.height = 360;
    root.appendChild(this.map);
    this.mapData = race.track.minimap();
    this.prepareMap();
    // shared overlays
    this.title = el('div', 'hud-title');
    this.feed = el('div', 'hud-feed');
    this.deadlineEl = el('div', 'hud-deadline');
    root.append(this.title, this.feed, this.deadlineEl);
    this.deadlineT = -1;
    this.rollTick = 0;
  }

  makeView(k, r, i) {
    const v = el('div', 'hud-view');
    Object.assign(v.style, { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' });
    v.style.setProperty('--pc', k.color);
    const battle = this.race.isBattle;
    v.innerHTML = `
      <div class="hud-tl">
        <div class="hud-pos">${battle ? '<span class="hearts"></span>' : '<span class="n">-</span><span class="sfx"></span>'}</div>
        <div class="hud-lap"></div>
      </div>
      <div class="hud-tr">
        <div class="hud-item"><div class="slot"></div></div>
        <div class="hud-bolts">${battle ? '' : BOLT_SVG + '<b>0</b>'}</div>
      </div>
      <div class="hud-timer"></div>
      <div class="hud-speed"><div class="spd"><b>0</b><small>km/h</small></div><div class="drift"><i></i></div></div>
      <div class="hud-name">P${k.slot + 1} · ${escapeHtml(k.name)}</div>
      <div class="hud-msg"></div>
      <div class="hud-wrong">WRONG WAY!</div>
      <div class="hud-auto">AUTO-PILOT · phone disconnected</div>
      <div class="hud-flash"></div>
      <div class="hud-emote"></div>
      <div class="hud-split"></div>`;
    this.root.appendChild(v);
    const q = (s) => v.querySelector(s);
    return {
      k, el: v,
      posN: q('.hud-pos .n'), posS: q('.hud-pos .sfx'), hearts: q('.hearts'), pos: q('.hud-pos'),
      lap: q('.hud-lap'), slot: q('.hud-item .slot'), item: q('.hud-item'), bolts: q('.hud-bolts b'),
      timer: q('.hud-timer'), spd: q('.spd b'), drift: q('.drift i'), msg: q('.hud-msg'), wrong: q('.hud-wrong'),
      auto: q('.hud-auto'), flashEl: q('.hud-flash'), emoteEl: q('.hud-emote'), split: q('.hud-split'),
      last: {}, msgT: 0,
    };
  }

  showTitle(name, sub) {
    this.title.innerHTML = `<div class="t1">${escapeHtml(name)}</div><div class="t2">${escapeHtml(sub)}</div>`;
    this.title.classList.remove('show');
    void this.title.offsetWidth;
    this.title.classList.add('show');
  }

  countdown(text, go = false) {
    this.title.classList.remove('show');
    for (const v of this.views) this.message(this.views.indexOf(v), text, go ? 'count go' : 'count', go ? 0.9 : 0.95);
  }

  message(idx, text, cls = '', dur = 1.5) {
    const v = this.views[idx];
    if (!v) return;
    v.msg.className = 'hud-msg show ' + cls;
    v.msg.textContent = text;
    v.msgT = dur;
    v.msg.style.animation = 'none';
    void v.msg.offsetWidth;
    v.msg.style.animation = '';
  }

  flash(idx, kind) {
    const v = this.views[idx];
    if (!v) return;
    v.flashEl.className = 'hud-flash ' + kind;
    void v.flashEl.offsetWidth;
    v.flashEl.classList.add('on');
  }

  emote(idx, icon) {
    const v = this.views[idx];
    if (!v) return;
    v.emoteEl.textContent = icon;
    v.emoteEl.classList.remove('on');
    void v.emoteEl.offsetWidth;
    v.emoteEl.classList.add('on');
  }

  lapSplit(idx, lapTime, best) {
    const v = this.views[idx];
    if (!v) return;
    const diff = best ? lapTime - best : null;
    v.split.innerHTML = `Lap ${fmt(lapTime)}${diff !== null ? ` <span class="${diff < 0 ? 'good' : 'bad'}">${diff < 0 ? '−' : '+'}${Math.abs(diff).toFixed(2)}</span>` : ''}`;
    v.split.classList.remove('on');
    void v.split.offsetWidth;
    v.split.classList.add('on');
  }

  deadline(t) { this.deadlineT = t; }

  battleHit(victim, attacker) {
    const row = el('div', 'feed-row');
    row.innerHTML = attacker && attacker !== victim
      ? `<b style="color:${attacker.color}">${escapeHtml(attacker.name)}</b> ⚡ <b style="color:${victim.color}">${escapeHtml(victim.name)}</b>${victim.hearts <= 0 ? ' 💥 OUT' : ''}`
      : `<b style="color:${victim.color}">${escapeHtml(victim.name)}</b> lost a heart${victim.hearts <= 0 ? ' 💥 OUT' : ''}`;
    this.feed.prepend(row);
    setTimeout(() => row.remove(), 4000);
    while (this.feed.children.length > 5) this.feed.lastChild.remove();
  }

  update(dt) {
    const race = this.race;
    this.rollTick -= dt;
    const roll = this.rollTick <= 0;
    if (roll) this.rollTick = 0.08;
    for (const v of this.views) {
      const k = v.k;
      const L = v.last;
      // position / hearts
      if (race.isBattle) {
        const h = '❤'.repeat(Math.max(0, k.hearts)) + '<span class="lost">' + '❤'.repeat(Math.max(0, 3 - k.hearts)) + '</span>';
        if (L.h !== h) { v.hearts.innerHTML = h; L.h = h; }
        const lap = k.out ? 'OUT' : `${k.hits} HITS`;
        if (L.lap !== lap) { v.lap.textContent = lap; L.lap = lap; }
      } else {
        if (L.place !== k.place) {
          v.posN.textContent = k.place;
          v.posS.textContent = ORD(k.place);
          v.pos.style.setProperty('--posc', POS_COLORS[k.place - 1] || '#9be7ff');
          v.pos.classList.remove('pop');
          void v.pos.offsetWidth;
          v.pos.classList.add('pop');
          L.place = k.place;
        }
        const lap = race.mode === 'timetrial' ? `LAP ${Math.min(Math.max(1, k.lap), race.laps)}/${race.laps}` : `LAP <b>${Math.min(Math.max(1, k.lap), race.laps)}</b>/${race.laps}`;
        if (L.lap !== lap) { v.lap.innerHTML = lap; L.lap = lap; }
        const b = String(k.bolts);
        if (L.b !== b) { v.bolts.textContent = b; L.b = b; v.bolts.parentElement.classList.toggle('max', k.bolts >= 10); }
      }
      // item
      if (k.itemRoll > 0) {
        if (roll) {
          const id = ITEM_IDS[Math.floor(Math.random() * ITEM_IDS.length)];
          v.slot.innerHTML = ITEMS[id].svg;
          race.audio.sfx('roll', { vol: 0.6 });
        }
        v.item.classList.add('rolling');
        L.item = 'roll';
      } else {
        const id = k.item ? k.item + (k.turboStack > 0 ? k.turboStack : '') : '';
        if (L.item !== id) {
          v.slot.innerHTML = k.item ? ITEMS[k.item].svg + (k.turboStack > 1 ? `<span class="stack">×${k.turboStack}</span>` : '') : '';
          v.item.classList.remove('rolling');
          v.item.classList.toggle('has', !!k.item);
          if (k.item) { v.item.classList.remove('got'); void v.item.offsetWidth; v.item.classList.add('got'); }
          L.item = id;
        }
      }
      // timer
      const tt = race.isBattle ? Math.max(0, race.battleTime) : race.raceTime;
      const ts = race.isBattle ? fmt(tt).slice(0, -3) : fmt(k.finished && isFinite(k.finishTime) ? k.finishTime : tt);
      if (L.t !== ts) { v.timer.textContent = ts; L.t = ts; }
      // speed
      const kmh = Math.round(k.speed * 3.6 * 1.25);
      if (L.kmh !== kmh) { v.spd.textContent = kmh; L.kmh = kmh; }
      const dc = k.drifting ? Math.min(1, k.driftCharge / 2.7) : 0;
      v.drift.style.width = dc * 100 + '%';
      v.drift.style.background = ['#9fb4ff', '#3ec1ff', '#ffb020', '#ff4dd8'][k.driftLevel];
      v.el.classList.toggle('boosting', k.boostT > 0);
      // messages
      if (v.msgT > 0) { v.msgT -= dt; if (v.msgT <= 0) v.msg.classList.remove('show'); }
      v.wrong.classList.toggle('show', k.wrongWayT > 1.2 && !k.finished);
      v.auto.classList.toggle('show', !!k.autopilot);
    }
    // deadline
    if (this.deadlineT > 0) {
      this.deadlineT -= dt;
      this.deadlineEl.textContent = `Finish within ${Math.ceil(this.deadlineT)}s!`;
      this.deadlineEl.classList.add('show');
      if (this.deadlineT <= 0 || race.humans.every((h) => h.finished)) { this.deadlineEl.classList.remove('show'); this.deadlineT = -1; }
    }
    this.drawMap();
  }

  prepareMap() {
    const b = this.mapData.bounds;
    const pad = 22;
    const w = b.maxX - b.minX, h = b.maxZ - b.minZ;
    this.mapScale = (this.map.width - pad * 2) / Math.max(w, h);
    this.mapOff = { x: pad + ((this.map.width - pad * 2) - w * this.mapScale) / 2 - b.minX * this.mapScale, z: pad + ((this.map.height - pad * 2) - h * this.mapScale) / 2 - b.minZ * this.mapScale };
    // pre-render the track
    const bg = document.createElement('canvas');
    bg.width = this.map.width;
    bg.height = this.map.height;
    const g = bg.getContext('2d');
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const tx = (x) => x * this.mapScale + this.mapOff.x;
    const tz = (z) => z * this.mapScale + this.mapOff.z;
    for (const pass of [0, 1]) {
      for (const line of this.mapData.lines) {
        g.beginPath();
        line.pts.forEach(([x, z], i) => (i ? g.lineTo(tx(x), tz(z)) : g.moveTo(tx(x), tz(z))));
        g.strokeStyle = pass === 0 ? 'rgba(10,5,30,.75)' : line.main ? 'rgba(255,255,255,.92)' : 'rgba(255,210,63,.85)';
        g.lineWidth = pass === 0 ? (line.main ? 16 : 11) : line.main ? 8 : 5;
        if (!line.main && pass === 1) g.setLineDash([6, 6]); else g.setLineDash([]);
        // drop shadow baked once here (a CSS filter would be recomputed every frame)
        g.shadowColor = pass === 0 ? 'rgba(0,0,0,.5)' : 'transparent';
        g.shadowBlur = pass === 0 ? 10 : 0;
        g.shadowOffsetY = pass === 0 ? 5 : 0;
        g.stroke();
      }
    }
    if (!this.mapData.arena) {
      const p = this.race.track.pointAt(0, 0);
      g.fillStyle = '#ffffff';
      g.strokeStyle = '#111';
      g.lineWidth = 3;
      g.beginPath();
      g.rect(tx(p.x) - 7, tz(p.z) - 7, 14, 14);
      g.fill();
      g.stroke();
      g.fillStyle = '#111';
      g.fillRect(tx(p.x) - 7, tz(p.z) - 7, 7, 7);
      g.fillRect(tx(p.x), tz(p.z), 7, 7);
    }
    this.mapBg = bg;
    this.mapT = (x, z) => [tx(x), tz(z)];
  }

  drawMap() {
    const g = this.map.getContext('2d');
    g.clearRect(0, 0, this.map.width, this.map.height);
    g.drawImage(this.mapBg, 0, 0);
    const ks = [...this.race.karts].sort((a, b) => a.human - b.human);
    for (const k of ks) {
      if (k.out) continue;
      const [x, z] = this.mapT(k.pos.x, k.pos.z);
      g.beginPath();
      g.arc(x, z, k.human ? 10 : 7, 0, Math.PI * 2);
      g.fillStyle = k.color;
      g.fill();
      g.lineWidth = k.human ? 4 : 2;
      g.strokeStyle = k.human ? '#ffffff' : '#1b0f3b';
      g.stroke();
      if (k.human) {
        g.fillStyle = '#1b0f3b';
        g.font = 'bold 12px Fredoka, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(k.slot + 1), x, z + 1);
      }
    }
    for (const o of this.race.items.orbs) {
      const [x, z] = this.mapT(o.x, o.z);
      g.fillStyle = '#7df9ff';
      g.fillRect(x - 3, z - 3, 6, 6);
    }
  }

  destroy() {
    this.root.innerHTML = '';
    this.root.classList.remove('on', 'split');
  }
}

function el(tag, cls) {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
