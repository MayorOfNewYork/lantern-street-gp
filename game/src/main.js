// main.js — Lantern Street GP: the game loop, input, race states and the
// staged scenes the screenshots are taken from (?shot=start|race|drift|
// finish). Keyboard drives; a click starts and restarts. ?auto=1 hands the
// player car to the AI (attract mode, for testing); ?debug=1 writes the
// live race state into #debug for a headless check.

import { buildTrack, nearestOnTrack, pointAt } from './track.js';
import { LAPS_TO_WIN, collideCars, createField, driveAI, rankCars, stepCar } from './cars.js';
import { buildScenery, drawFrame, VIEW_H, VIEW_W } from './render.js';
import { makeAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const debugEl = document.getElementById('debug');

const track = buildTrack();
const scenery = buildScenery(track, 7);
const audio = makeAudio();
const cars = createField(track);
const player = cars[0];

const S = {
  track,
  scenery,
  cars,
  player,
  standing: cars,
  rank: 6,
  raceTime: 0,
  time: 0,
  mode: 'title', // title | countdown | race | finished
  paused: false,
  message: null,
  submessage: null,
  messageColor: '#ffb020',
  camera: { x: 1100, y: 750, zoom: 0.44 },
  skids: [],
  particles: [],
  countdownT: 0,
  finalLapShown: false,
  finishedShown: false,
};

const keys = {};
let bannerUntil = 0;

function showBanner(text, sub, seconds, color) {
  S.message = text;
  S.submessage = sub || null;
  S.messageColor = color || '#ffb020';
  bannerUntil = S.time + seconds;
}

function placeCarAt(car, along, lateral, speed, lap) {
  const p = pointAt(track, along);
  car.x = p.x + -p.ty * lateral;
  car.y = p.y + p.tx * lateral;
  car.heading = Math.atan2(p.ty, p.tx);
  car.vx = p.tx * speed;
  car.vy = p.ty * speed;
  car.speed = speed;
  car.along = along;
  car.lap = lap;
  car.totalAlong = (lap - 1) * track.length + along;
  car.trackIndex = nearestOnTrack(track, car.x, car.y, 0).index;
  car.nextGate = 0;
  car.finished = false;
  car.finishTime = null;
  car.lapTimes = [];
  car.lapStart = 0;
  car.raceTime = 0;
}

function startCountdown() {
  for (const car of cars) {
    car.raceTime = 0;
    car.lapStart = 0;
    car.lapTimes = [];
    car.lap = 1;
    car.finished = false;
    car.finishTime = null;
    car.nextGate = 0;
  }
  // Re-grid the cars behind the line.
  const fresh = createField(track);
  for (let i = 0; i < cars.length; i++) {
    const f = fresh[i];
    Object.assign(cars[i], {
      x: f.x, y: f.y, heading: f.heading, vx: 0, vy: 0, speed: 0,
      along: f.along, totalAlong: f.totalAlong, trackIndex: f.trackIndex,
      nitro: 100, offTrack: false, drifting: false,
    });
  }
  S.skids.length = 0;
  S.particles.length = 0;
  S.raceTime = 0;
  S.finalLapShown = false;
  S.finishedShown = false;
  S.mode = 'countdown';
  S.countdownT = 0;
  audio.countdown();
}

function startRace() {
  S.mode = 'race';
  S.raceTime = 0;
  for (const car of cars) {
    car.raceTime = 0;
    car.lapStart = 0;
  }
  showBanner('GO!', null, 0.9, '#22d3ee');
}

function finishRace() {
  S.mode = 'finished';
  S.standing = rankCars(cars);
  S.rank = S.standing.indexOf(player) + 1;
  audio.finish();
}

// ---- staged scenes for the screenshots (?shot=...) ----
function bakeSkidArc(alongStart, alongEnd, lateral, alpha) {
  const step = 14;
  for (let d = alongStart; d < alongEnd; d += step) {
    const p = pointAt(track, d);
    const q = pointAt(track, d + step);
    const lat = lateral + Math.sin(d / 90) * 8;
    S.skids.push({
      x1: p.x + -p.ty * lat, y1: p.y + p.tx * lat,
      x2: q.x + -q.ty * lat, y2: q.y + q.tx * lat,
      alpha,
    });
  }
}

function bakeSmoke(along, lateral, n) {
  for (let i = 0; i < n; i++) {
    const p = pointAt(track, along - i * 9);
    S.particles.push({
      x: p.x + -p.ty * lateral + (Math.random() - 0.5) * 30,
      y: p.y + p.tx * lateral + (Math.random() - 0.5) * 30,
      vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20,
      life: 0.5, maxLife: 0.7, size: 14 + Math.random() * 10,
      color: 'rgba(203,213,225,A)',
    });
  }
}

function stageShot(shot) {
  const L = track.length;
  if (shot === 'start') {
    S.mode = 'title';
    S.camera = { x: 1100, y: 750, zoom: 0.44 };
    return;
  }
  if (shot === 'race') {
    // Lap 2, flat out on the east S, P3, a rival just ahead.
    S.mode = 'race';
    S.raceTime = 25.3;
    placeCarAt(player, L + 0.42 * L, -8, 380, 2);
    player.lapTimes = [12.41];
    player.lapStart = 12.41;
    player.raceTime = 25.3;
    placeCarAt(cars[1], L + 0.42 * L + 70, 14, 388, 2);
    placeCarAt(cars[2], L + 0.42 * L - 55, -20, 372, 2);
    placeCarAt(cars[3], L + 0.42 * L + 260, 10, 378, 2);
    placeCarAt(cars[4], L + 0.42 * L - 300, 22, 360, 2);
    placeCarAt(cars[5], L + 0.42 * L - 520, -14, 352, 2);
    for (const c of cars) c.raceTime = 25.3;
    bakeSkidArc(L + 0.42 * L - 260, L + 0.42 * L - 10, -26, 0.42);
    S.camera = { x: player.x + 160, y: player.y, zoom: 0.85 };
    S.standing = rankCars(cars);
    S.rank = S.standing.indexOf(player) + 1;
    return;
  }
  if (shot === 'drift') {
    // Lap 3, sideways through the Lantern Hairpin, P2, smoke and rubber.
    const hairpin = nearestOnTrack(track, 1600, 300, 0);
    const at = track.points[hairpin.index].dist;
    S.mode = 'race';
    S.raceTime = 36.2;
    placeCarAt(player, 2 * L + at, -6, 275, 3);
    player.heading += 0.38; // the tail is out
    player.drifting = true;
    player.skid = 6;
    player.lapTimes = [12.41, 12.08];
    player.lapStart = 24.49;
    player.raceTime = 36.2;
    placeCarAt(cars[1], 2 * L + at + 90, 16, 285, 3);
    placeCarAt(cars[2], 2 * L + at - 140, -18, 262, 3);
    placeCarAt(cars[3], 2 * L + at + 320, 8, 272, 3);
    placeCarAt(cars[4], 2 * L + at - 420, 20, 255, 3);
    placeCarAt(cars[5], 2 * L + at - 700, -10, 248, 3);
    for (const c of cars) c.raceTime = 36.2;
    bakeSkidArc(2 * L + at - 300, 2 * L + at - 6, -30, 0.55);
    bakeSkidArc(2 * L + at - 300, 2 * L + at - 6, -14, 0.5);
    bakeSmoke(2 * L + at - 40, -24, 14);
    S.camera = { x: player.x + 120, y: player.y + 40, zoom: 0.9 };
    S.standing = rankCars(cars);
    S.rank = S.standing.indexOf(player) + 1;
    return;
  }
  if (shot === 'finish') {
    // The chequered flag: you win, the table tells the story.
    S.mode = 'finished';
    S.raceTime = 37.14;
    placeCarAt(player, 0.02 * L, 0, 60, 4);
    player.finished = true;
    player.finishTime = 37.14;
    player.lapTimes = [12.41, 12.08, 12.65];
    player.raceTime = 37.14;
    const times = [37.96, 38.71, 39.48, 40.62, 41.85];
    for (let i = 1; i < cars.length; i++) {
      placeCarAt(cars[i], 0.02 * L - i * 55, i % 2 === 0 ? 18 : -18, 40, 4);
      cars[i].finished = true;
      cars[i].finishTime = times[i - 1];
      cars[i].lapTimes = [12.6 + i * 0.3, 12.4 + i * 0.3, 12.5 + i * 0.3];
      cars[i].raceTime = times[i - 1];
    }
    S.camera = { x: player.x + 100, y: player.y, zoom: 0.8 };
    S.standing = rankCars(cars);
    S.rank = 1;
  }
}

// ---- input ----
const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Enter', 'KeyR', 'KeyM', 'KeyP'];
addEventListener('keydown', (e) => {
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  audio.unlock();
  if (e.code === 'KeyM') audio.toggleMute();
  if (e.code === 'KeyR' && S.mode !== 'title') startCountdown();
  if (e.code === 'KeyP' && S.mode === 'race') S.paused = !S.paused;
  if (e.code === 'Enter' && S.mode === 'title') startCountdown();
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
});
canvas.addEventListener('mousedown', () => {
  audio.unlock();
  if (S.mode === 'title') startCountdown();
  else if (S.mode === 'finished') startCountdown();
});

function readInput() {
  const auto = params.get('auto') === '1';
  if (auto) return driveAI(player, track, player);
  const up = keys.ArrowUp || keys.KeyW;
  const down = keys.ArrowDown || keys.KeyS;
  const left = keys.ArrowLeft || keys.KeyA;
  const right = keys.ArrowRight || keys.KeyD;
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    nitro: !!keys.Space,
  };
}

function spawnEffects(dt) {
  for (const car of cars) {
    if (car.drifting) {
      const bx = car.x - Math.cos(car.heading) * 16;
      const by = car.y - Math.sin(car.heading) * 16;
      for (const side of [-1, 1]) {
        const wx = bx + -Math.sin(car.heading) * side * 8;
        const wy = by + Math.cos(car.heading) * side * 8;
        S.particles.push({
          x: wx, y: wy,
          vx: (Math.random() - 0.5) * 24 - car.vx * 0.08,
          vy: (Math.random() - 0.5) * 24 - car.vy * 0.08,
          life: 0.7, maxLife: 0.7, size: 10 + Math.random() * 8,
          color: 'rgba(203,213,225,A)',
        });
      }
    } else if (car.offTrack && car.speed > 120) {
      S.particles.push({
        x: car.x + (Math.random() - 0.5) * 20,
        y: car.y + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
        life: 0.5, maxLife: 0.5, size: 8 + Math.random() * 6,
        color: 'rgba(194,164,110,A)',
      });
    }
  }
  if (S.particles.length > 220) S.particles.splice(0, S.particles.length - 220);
}

function recordSkids(dt) {
  for (const car of cars) {
    if (!car.drifting) {
      car._skidPrev = null;
      continue;
    }
    const bx = car.x - Math.cos(car.heading) * 16;
    const by = car.y - Math.sin(car.heading) * 16;
    for (const side of [-1, 1]) {
      const wx = bx + -Math.sin(car.heading) * side * 8;
      const wy = by + Math.cos(car.heading) * side * 8;
      const prev = car._skidPrev?.[side === -1 ? 0 : 1];
      if (prev) {
        S.skids.push({ x1: prev.x, y1: prev.y, x2: wx, y2: wy, alpha: 0.5 });
      }
      if (!car._skidPrev) car._skidPrev = [];
      car._skidPrev[side === -1 ? 0 : 1] = { x: wx, y: wy };
    }
  }
  if (S.skids.length > 900) S.skids.splice(0, S.skids.length - 900);
  for (const s of S.skids) s.alpha -= dt * 0.012;
  S.skids = S.skids.filter((s) => s.alpha > 0.04);
}

function updateCamera(dt) {
  const cam = S.camera;
  if (S.mode === 'title') {
    cam.x = 1100;
    cam.y = 750;
    cam.zoom = 0.44;
    return;
  }
  const lead = 0.22;
  const tx = player.x + player.vx * lead;
  const ty = player.y + player.vy * lead;
  const tz = 0.92 - Math.min(player.speed, 560) / 560 * 0.16;
  const k = 1 - Math.exp(-4.5 * dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.zoom += (tz - cam.zoom) * (1 - Math.exp(-2 * dt));
}

function step(dt) {
  S.time += dt;
  if (S.time > bannerUntil) {
    S.message = null;
    S.submessage = null;
  }
  if (S.mode === 'countdown') {
    S.countdownT += dt;
    const n = Math.floor(S.countdownT / 0.7);
    if (S.countdownT < 2.1) {
      showBanner(String(3 - n), null, 0.75, '#f8fafc');
    } else {
      startRace();
    }
  } else if (S.mode === 'race' && !S.paused) {
    S.raceTime += dt;
    const input = readInput();
    stepCar(player, track, input, dt);
    for (let i = 1; i < cars.length; i++) {
      const ai = driveAI(cars[i], track, player);
      stepCar(cars[i], track, ai, dt);
    }
    collideCars(cars);
    for (const car of cars) car.raceTime = S.raceTime;
    recordSkids(dt);
    spawnEffects(dt);
    // Particles drift and fade.
    for (const p of S.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    S.particles = S.particles.filter((p) => p.life > 0);
    S.standing = rankCars(cars);
    S.rank = S.standing.indexOf(player) + 1;
    if (player.lap === LAPS_TO_WIN && !S.finalLapShown) {
      S.finalLapShown = true;
      showBanner('FINAL LAP', 'One more time around — make it count', 2.6, '#ffb020');
    }
    if (player.finished && !S.finishedShown) {
      S.finishedShown = true;
      finishRace();
    }
    audio.engine(player.speed, player.drifting);
  }
  updateCamera(dt);
  drawFrame(ctx, S);
  if (params.get('debug') === '1' && debugEl) {
    debugEl.textContent = JSON.stringify({
      mode: S.mode,
      lap: player.lap,
      raceTime: +S.raceTime.toFixed(2),
      rank: S.rank,
      speed: Math.round(player.speed),
      totalAlong: Math.round(player.totalAlong),
      finished: player.finished,
    });
  }
}

// Shot scenes freeze: the frame is staged, not simulated.
const shot = params.get('shot');
if (shot) stageShot(shot);

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) step(dt);
  else {
    S.time += dt;
    drawFrame(ctx, S);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
