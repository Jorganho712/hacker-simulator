// Validates track layouts: prints lengths, control point positions (as t fractions)
// and reports parts of the circuit that come too close to each other at similar height.
// Usage: node tools/check-tracks.js
import { TRACKS } from '../public/js/data/tracks.js';
import { catmullRom, resample, authored } from '../public/js/track/spline.js';

let problems = 0;
for (const tr of TRACKS) {
  const ctrl = authored(tr.points);
  const { points, length } = resample(catmullRom(ctrl, true, 32), 2, true);
  const band = tr.width + tr.shoulder;
  console.log(`\n${tr.name}: length ${length.toFixed(0)}m, ${points.length} samples`);
  // control point t values
  const ts = ctrl.map((c) => {
    let best = 0, bd = Infinity;
    points.forEach((p, i) => {
      const d = (p[0] - c[0]) ** 2 + (p[2] - c[2]) ** 2 + (p[1] - c[1]) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    return (best / points.length).toFixed(3);
  });
  console.log('  control t:', tr.points.map((p, i) => `${i}:${ts[i]}`).join(' '));
  // self-proximity
  const n = points.length;
  const minGapSamples = Math.ceil((band * 3) / 2);
  const reported = new Set();
  for (let i = 0; i < n; i += 2) {
    for (let j = i + minGapSamples; j < n; j += 2) {
      if (n - (j - i) < minGapSamples) continue;
      const a = points[i], b = points[j];
      const dxz = Math.hypot(a[0] - b[0], a[2] - b[2]);
      const dy = Math.abs(a[1] - b[1]);
      if (dxz < band * 2 + 2 && dy < 7) {
        const key = `${Math.round(i / 20)}-${Math.round(j / 20)}`;
        if (!reported.has(key)) {
          reported.add(key);
          problems++;
          console.log(`  !! close: t=${(i / n).toFixed(3)} & t=${(j / n).toFixed(3)} dxz=${dxz.toFixed(1)} dy=${dy.toFixed(1)} at (${a[0].toFixed(0)},${a[2].toFixed(0)})`);
        }
      }
    }
  }
  // min slope check
  let maxSlope = 0;
  for (let i = 1; i < n; i++) maxSlope = Math.max(maxSlope, Math.abs(points[i][1] - points[i - 1][1]) / 2);
  console.log(`  max slope ${(maxSlope * 100).toFixed(0)}%`);
  for (const f of ['ramps', 'boosts', 'itemRows', 'obstacles', 'hazards']) {
    const list = tr[f] || [];
    for (const x of list) {
      const t = typeof x === 'number' ? x : x.t ?? x.t0;
      const p = points[Math.floor(t * n) % n];
      console.log(`  ${f.padEnd(9)} t=${t.toFixed(3)} at (${p[0].toFixed(0)},${p[2].toFixed(0)},${p[1].toFixed(1)})`);
      // the starting grid (up to 12 karts) occupies ~45 m behind the line: keep it clear
      if (f === 'obstacles' || f === 'hazards' || f === 'ramps') {
        const t1 = typeof x === 'number' ? x : x.t1 ?? t;
        const behind = (1 - Math.max(t, t1)) * length;
        const ahead = Math.min(t, t1) * length;
        if ((behind >= 0 && behind < 50) || ahead < 8) {
          problems++;
          console.log(`  !! ${f} at t=${t.toFixed(3)} is on the starting grid`);
        }
      }
    }
  }
}
console.log(problems ? `\n${problems} proximity warnings` : '\nAll tracks OK');
