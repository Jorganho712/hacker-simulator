// Pure-JS centripetal Catmull-Rom spline + arc-length resampling.
// No three.js dependency so it can also be used by Node tools (tools/check-tracks.js).

function lerp3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function dist(a, b) {
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// Barry–Goldman pyramidal formulation of a centripetal Catmull-Rom segment.
function crSegment(p0, p1, p2, p3, n, out) {
  const kt = (a, b) => Math.max(1e-4, Math.pow(dist(a, b), 0.5));
  const t0 = 0;
  const t1 = t0 + kt(p0, p1);
  const t2 = t1 + kt(p1, p2);
  const t3 = t2 + kt(p2, p3);
  for (let i = 0; i < n; i++) {
    const t = t1 + ((t2 - t1) * i) / n;
    const a1 = lerp3(p0, p1, (t - t0) / (t1 - t0));
    const a2 = lerp3(p1, p2, (t - t1) / (t2 - t1));
    const a3 = lerp3(p2, p3, (t - t2) / (t3 - t2));
    const b1 = lerp3(a1, a2, (t - t0) / (t2 - t0));
    const b2 = lerp3(a2, a3, (t - t1) / (t3 - t1));
    out.push(lerp3(b1, b2, (t - t1) / (t2 - t1)));
  }
}

/** points: array of [x, y, z]. Returns a dense polyline. */
export function catmullRom(points, closed, perSeg = 24) {
  const out = [];
  const n = points.length;
  const get = (i) => {
    if (closed) return points[((i % n) + n) % n];
    if (i < 0) return lerp3(points[0], points[1], i); // extrapolate
    if (i >= n) return lerp3(points[n - 2], points[n - 1], 1 + (i - n + 1));
    return points[i];
  };
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) crSegment(get(i - 1), get(i), get(i + 1), get(i + 2), perSeg, out);
  if (!closed) out.push(points[n - 1].slice());
  return out;
}

/** Resample a dense polyline so consecutive points are `step` apart (along XZ+Y length). */
export function resample(dense, step, closed) {
  const pts = closed ? [...dense, dense[0]] : dense;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const length = cum[cum.length - 1];
  const count = Math.max(4, Math.round(length / step));
  const out = [];
  let j = 1;
  const last = closed ? count : count + 1;
  for (let i = 0; i < last; i++) {
    const s = (i / count) * length;
    while (j < cum.length - 1 && cum[j] < s) j++;
    const seg = cum[j] - cum[j - 1] || 1;
    out.push(lerp3(pts[j - 1], pts[j], (s - cum[j - 1]) / seg));
  }
  return { points: out, length };
}

/** Converts authored [x, z, y] triples (top-down friendly) to [x, y, z]. */
export const authored = (list) => list.map(([x, z, y = 0]) => [x, y, z]);
