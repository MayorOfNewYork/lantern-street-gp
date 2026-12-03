// cars.js — Lantern Street GP: car physics and the AI field.
// Arcade handling with real drift: the velocity vector is split into forward
// and lateral parts every step; hard steering at speed drops lateral grip,
// so the tail slides, the tyres smoke and skid marks stay on the road.
// Pure logic: no DOM, no canvas, so Node can simulate a whole race.

import { CHECKPOINTS, curvatureAhead, nearestOnTrack, pointAt } from './track.js';

export const LAPS_TO_WIN = 3;
export const MAX_SPEED = 460; // world units per second (~230 km/h on the HUD)
export const NITRO_BOOST = 220;

const RIVAL_DEFS = [
  { name: 'NOVA', color: '#22d3ee', number: 2 },
  { name: 'ORIN', color: '#f472b6', number: 3 },
  { name: 'KITE', color: '#a3e635', number: 4 },
  { name: 'VESK', color: '#a78bfa', number: 5 },
  { name: 'MIRA', color: '#f8fafc', number: 6 },
];

export function createField(track) {
  const cars = [];
  cars.push(makeCar(track, { name: 'YOU', color: '#ffb020', number: 7, isPlayer: true }, 0));
  RIVAL_DEFS.forEach((def, i) => cars.push(makeCar(track, { ...def, isPlayer: false }, i + 1)));
  return cars;
}

function makeCar(track, def, gridSlot) {
  const back = 26 + gridSlot * 34; // staggered grid behind the line
  const side = gridSlot % 2 === 0 ? -26 : 26;
  const at = pointAt(track, track.length - back);
  const px = -at.ty * side;
  const py = at.tx * side;
  const x = at.x + px;
  const y = at.y + py;
  return {
    ...def,
    isPlayer: !!def.isPlayer,
    x,
    y,
    heading: Math.atan2(at.ty, at.tx),
    vx: 0,
    vy: 0,
    speed: 0,
    lap: 1,
    along: track.length - back,
    totalAlong: -back,
    // The grid sits just behind the line: the true index is near the end of
    // the loop, not 0 — starting at 0 would sweep every gate on lap one.
    trackIndex: nearestOnTrack(track, x, y, 0).index,
    nextGate: 0,
    gates: CHECKPOINTS.map((f) => Math.floor(f * track.points.length)),
    offTrack: false,
    drifting: false,
    nitro: 100,
    finished: false,
    finishTime: null,
    lapTimes: [],
    lapStart: null,
    raceTime: 0,
    skid: 0, // frames of drift left, for the renderer
    aiSkill: 0.94 + Math.random() * 0.1,
    aiLane: (Math.random() - 0.5) * 44,
  };
}

// One physics step. input: { throttle 0..1, brake 0..1, steer -1..1, nitro bool }.
export function stepCar(car, track, input, dt) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  let vf = car.vx * fx + car.vy * fy; // forward speed
  let vl = -car.vx * fy + car.vy * fx; // lateral speed
  const speed = Math.hypot(car.vx, car.vy);

  // Steering: sharper when slow, calmer when fast. No steering while parked.
  const steerAuthority = Math.min(1, Math.abs(vf) / 40) * (2.9 - Math.min(speed, MAX_SPEED) / MAX_SPEED * 1.35);
  car.heading += input.steer * steerAuthority * dt * (vf < -1 ? -1 : 1);

  // Forward: throttle, brake, reverse, drag.
  const accel = 360 + (input.nitro && car.nitro > 1 ? NITRO_BOOST : 0);
  if (input.throttle > 0) vf += accel * input.throttle * dt;
  if (input.brake > 0) {
    if (vf > 5) vf -= 760 * input.brake * dt;
    else vf -= 260 * input.brake * dt; // reverse
  }
  if (input.nitro && car.nitro > 1 && vf > 40) car.nitro = Math.max(0, car.nitro - 42 * dt);
  else car.nitro = Math.min(100, car.nitro + 7 * dt);
  vf -= vf * 0.22 * dt; // rolling drag
  if (vf > MAX_SPEED + (input.nitro ? NITRO_BOOST * 0.55 : 0)) vf = MAX_SPEED + (input.nitro ? NITRO_BOOST * 0.55 : 0);
  if (vf < -140) vf = -140;

  // Lateral grip: hard steering at speed breaks the rear loose.
  car.drifting = Math.abs(input.steer) > 0.72 && speed > 240 && vf > 60;
  const grip = car.drifting ? 2.3 : 9.5;
  vl *= Math.exp(-grip * dt);
  if (car.drifting) car.skid = 6;
  else if (car.skid > 0) car.skid--;

  // Recompose velocity from the new heading.
  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  car.vx = nfx * vf + -nfy * vl;
  car.vy = nfy * vf + nfx * vl;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Where am I on the road?
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.offTrack = near.dist > track.halfWidth + 4;
  if (car.offTrack) {
    // Gravel and lantern stalls eat speed.
    car.vx *= Math.exp(-0.9 * dt);
    car.vy *= Math.exp(-0.9 * dt);
    if (car.speed > 200) {
      const s = 200 / car.speed;
      car.vx *= s;
      car.vy *= s;
    }
  }
  updateProgress(car, track, near.index);
}

function updateProgress(car, track, newIndex) {
  const m = track.points.length;
  const prev = car.trackIndex;
  car.trackIndex = newIndex;
  // Gates must be passed while on the road and moving forward, a few
  // samples a frame: cutting the infield sweeps the nearest point past
  // them, but off-road it counts for nothing, driving backwards never banks
  // a gate, and a rejoin that jumps the index skips the walk entirely.
  const forward = (newIndex - prev + m) % m;
  if (!car.offTrack && forward > 0 && forward <= 12) {
    for (let s = 1; s <= forward; s++) {
      const i = (prev + s) % m;
      if (car.nextGate < car.gates.length && i === car.gates[car.nextGate]) car.nextGate++;
      if (i === 0) {
        // Crossed the start line: a lap only if every gate was passed.
        // (The first crossing, leaving the grid, has no gates yet and
        // correctly counts as no lap.)
        if (car.nextGate === car.gates.length) {
          car.lap++;
          car.nextGate = 0;
          if (car.lapStart !== null) car.lapTimes.push(car.raceTime - car.lapStart);
          car.lapStart = car.raceTime;
          if (car.lap > LAPS_TO_WIN) {
            car.finished = true;
            if (car.finishTime === null) car.finishTime = car.raceTime;
          }
        } else {
          car.nextGate = 0; // missed a gate: this loop does not count
        }
      }
    }
  }
  // Total progress for ranking, accumulated in small steps so a jump of the
  // nearest point (rejoining after going off) cannot teleport the car.
  const along = track.points[newIndex].dist;
  let delta = along - car.along;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  delta = Math.max(-60, Math.min(60, delta)); // a frame at top speed is ~10 units
  car.along = along;
  car.totalAlong += delta;
}

// Simple circle push-apart so the field can bump and rub.
export function collideCars(cars) {
  for (let a = 0; a < cars.length; a++) {
    for (let b = a + 1; b < cars.length; b++) {
      const A = cars[a];
      const B = cars[b];
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const d = Math.hypot(dx, dy);
      const min = 36;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        A.x -= nx * push;
        A.y -= ny * push;
        B.x += nx * push;
        B.y += ny * push;
        const swap = 0.25;
        const avx = A.vx;
        const avy = A.vy;
        A.vx = A.vx * (1 - swap) + B.vx * swap;
        A.vy = A.vy * (1 - swap) + B.vy * swap;
        B.vx = B.vx * (1 - swap) + avx * swap;
        B.vy = B.vy * (1 - swap) + avy * swap;
      }
    }
  }
}

// The AI: chase a point ahead on the centreline, brake for bends, keep the
// field close with a little rubber-banding. Returns a player-style input.
export function driveAI(car, track, player) {
  const look = 70 + car.speed * 0.42;
  const target = pointAt(track, car.along + look);
  const bend = curvatureAhead(track, car.trackIndex, 320);
  // Corner speed: a hairpin (~0.23 rad a sample) wants ~180, a sweeper
  // (~0.05) ~430, open road the full 460.
  let targetSpeed = Math.max(180, Math.min(MAX_SPEED, 500 - bend * 1300));
  targetSpeed *= car.aiSkill;
  if (player && !car.isPlayer) {
    const gap = player.totalAlong - car.totalAlong;
    if (gap > 350) targetSpeed *= 1.07; // behind: catch up a touch
    else if (gap < -350) targetSpeed *= 0.94; // ahead: don't run away
  }
  const tx = target.x + -target.ty * car.aiLane - car.x;
  const ty = target.y + target.tx * car.aiLane - car.y;
  const want = Math.atan2(ty, tx);
  let diff = want - car.heading;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const speed = car.speed;
  return {
    throttle: speed < targetSpeed ? 1 : 0,
    brake: speed > targetSpeed * 1.14 ? 1 : 0,
    steer,
    nitro: bend < 0.05 && speed > 300 && car.nitro > 35,
  };
}

// Rank by race progress: finished cars by finish time, then by totalAlong.
export function rankCars(cars) {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalAlong - a.totalAlong;
  });
}
