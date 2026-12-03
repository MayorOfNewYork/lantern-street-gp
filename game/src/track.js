// track.js — Lantern Street GP: the circuit itself.
// A closed Catmull-Rom loop through the old town's streets, sampled into a
// dense centerline so cars, laps and the minimap all read from one source.
// Pure geometry: no DOM, no canvas, so the race logic can be tested in Node.

export const TRACK_HALF_WIDTH = 56;
export const TRACK_LENGTH_UNITS = 2200;
export const TRACK_HEIGHT_UNITS = 1500;

// Twelve corners make the shape you remember: a long start straight, a
// right-hander (Turn 1), an S up the east side, a tight hairpin at the top
// (Lantern Hairpin), a kinked top straight, a second hairpin on the west
// (Market Hairpin), and an S back down to the straight.
export const CONTROL_POINTS = [
  { x: 600, y: 1250 },
  { x: 1500, y: 1250 },
  { x: 1850, y: 1150 },
  { x: 1950, y: 850 },
  { x: 1800, y: 550 },
  { x: 1600, y: 300 },
  { x: 1200, y: 260 },
  { x: 850, y: 330 },
  { x: 500, y: 420 },
  { x: 380, y: 700 },
  { x: 420, y: 1000 },
  { x: 480, y: 1200 },
];

// One Catmull-Rom segment between p1 and p2, with p0/p3 as neighbours.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

// Sample the closed loop into evenly spaced points with tangents and
// cumulative distance. step is the target spacing in world units.
export function buildTrack(step = 6) {
  const raw = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let t = 0; t < 1; t += 0.05) raw.push(catmullRom(p0, p1, p2, p3, t));
  }
  // Resample to even spacing so "distance along track" is uniform.
  // Near-duplicate points are skipped: a zero-length segment would give a
  // NaN tangent and poison every reading that touches it.
  const points = [];
  let acc = 0;
  let prev = raw[0];
  points.push({ x: prev.x, y: prev.y, tx: 0, ty: 0, dist: 0 });
  for (let i = 1; i <= raw.length; i++) {
    const p = raw[i % raw.length];
    const d = Math.hypot(p.x - prev.x, p.y - prev.y);
    acc += d;
    if ((acc >= step || i === raw.length) && d > 0.5) {
      points.push({ x: p.x, y: p.y, tx: 0, ty: 0, dist: 0 });
      acc = 0;
    }
    prev = p;
  }
  const m = points.length;
  let length = 0;
  for (let i = 0; i < m; i++) {
    const a = points[i];
    const b = points[(i + 1) % m];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const seg = Math.hypot(dx, dy);
    if (seg > 0.001) {
      a.tx = dx / seg;
      a.ty = dy / seg;
    } else {
      // Fall back to the previous sample's tangent; never NaN.
      const c = points[(i - 1 + m) % m];
      a.tx = c.tx || 1;
      a.ty = c.ty || 0;
    }
    a.dist = length;
    length += seg;
  }
  return { points, length, halfWidth: TRACK_HALF_WIDTH };
}

// The centreline point at a distance along the track (wraps around).
export function pointAt(track, distance) {
  const d = ((distance % track.length) + track.length) % track.length;
  const pts = track.points;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }
  return pts[lo];
}

// Nearest centreline sample to (x, y). The search stays in a small window
// around hintIndex: a car moves less than a sample a frame, and a wide
// Euclidean search would cut corners at a hairpin, where the road ahead is
// closer through the air than along the road. Only when the car is lost
// (nothing near the road in the window) does a full scan run, and the
// caller treats that as a rejoin, never as progress.
export function nearestOnTrack(track, x, y, hintIndex = 0) {
  const pts = track.points;
  const m = pts.length;
  const scan = (from, count) => {
    let best = -1;
    let bestD = Infinity;
    for (let k = 0; k < count; k++) {
      const i = (((from + k) % m) + m) % m;
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  };
  const near = scan(hintIndex - 5, 11);
  if (near.dist < track.halfWidth + 30) return near;
  const wide = scan(0, m);
  if (wide.dist < track.halfWidth + 30) return wide;
  // Deep in the infield: keep the last known place on the road.
  return { index: hintIndex, dist: near.dist };
}

// How sharply the road bends in the next `ahead` units from sample i: the
// biggest single-sample heading change in the window, used to set corner
// speeds. A hairpin reads ~0.23 rad a sample, a sweeper ~0.05, a straight ~0.
export function curvatureAhead(track, index, ahead = 320) {
  const pts = track.points;
  const m = pts.length;
  const spacing = track.length / m;
  const steps = Math.max(2, Math.round(ahead / spacing));
  let maxBend = 0;
  let prev = Math.atan2(pts[index].ty, pts[index].tx);
  for (let s = 1; s <= steps; s++) {
    const p = pts[(index + s) % m];
    const a = Math.atan2(p.ty, p.tx);
    let diff = a - prev;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    maxBend = Math.max(maxBend, Math.abs(diff));
    prev = a;
  }
  return maxBend;
}

// Checkpoints at quarter marks; a lap counts only after passing all three
// in order, so cutting the track cannot fake a lap.
export const CHECKPOINTS = [0.25, 0.5, 0.75];
