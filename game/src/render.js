// render.js — Lantern Street GP: everything the player sees.
// One canvas, north-up camera, dusk palette: charcoal ground, warm lantern
// light, amber player car. The HUD is drawn on the same canvas so a
// screenshot always shows the lap counter, speed and finish line together.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// Deterministic scatter so the town looks the same every race.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Precompute everything that never moves: kerb zones, trees, stalls,
// lantern posts and the start-line checker. Built once per track.
export function buildScenery(track, seed = 7) {
  const rnd = mulberry32(seed);
  const pts = track.points;
  const m = pts.length;
  const kerbs = [];
  for (let i = 0; i < m; i++) {
    const a0 = Math.atan2(pts[(i - 8 + m) % m].ty, pts[(i - 8 + m) % m].tx);
    const a1 = Math.atan2(pts[(i + 8) % m].ty, pts[(i + 8) % m].tx);
    let d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    if (Math.abs(d) > 0.09) kerbs.push(i);
  }
  const farFromTrack = (x, y, pad) => {
    // Cheap check against every 6th sample; scenery only needs "roughly off".
    for (let i = 0; i < m; i += 6) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      if (dx * dx + dy * dy < (track.halfWidth + pad) * (track.halfWidth + pad)) return false;
    }
    return true;
  };
  const trees = [];
  const stalls = [];
  const houses = [];
  for (let k = 0; k < 900 && trees.length < 130; k++) {
    const x = 60 + rnd() * 2080;
    const y = 60 + rnd() * 1380;
    if (farFromTrack(x, y, 26)) trees.push({ x, y, r: 12 + rnd() * 14 });
  }
  for (let k = 0; k < 300 && stalls.length < 14; k++) {
    const x = 60 + rnd() * 2080;
    const y = 60 + rnd() * 1380;
    if (farFromTrack(x, y, 60)) stalls.push({ x, y, w: 34 + rnd() * 22, h: 22 + rnd() * 12, hue: rnd() });
  }
  for (let k = 0; k < 300 && houses.length < 26; k++) {
    const x = 60 + rnd() * 2080;
    const y = 60 + rnd() * 1380;
    if (farFromTrack(x, y, 80)) houses.push({ x, y, w: 46 + rnd() * 40, h: 36 + rnd() * 30, lit: rnd() });
  }
  const lanterns = [];
  for (let i = 0; i < m; i += 14) {
    const p = pts[i];
    const side = i % 28 === 0 ? 1 : -1;
    lanterns.push({ x: p.x + -p.ty * side * (track.halfWidth + 26), y: p.y + p.tx * side * (track.halfWidth + 26) });
  }
  return { kerbs, trees, stalls, houses, lanterns };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCheckerLine(ctx, track) {
  const p0 = track.points[0];
  const p1 = track.points[track.points.length - 1];
  const tx = (p0.tx + p1.tx) / 2;
  const ty = (p0.ty + p1.ty) / 2;
  const nx = -ty;
  const ny = tx;
  const rows = 2;
  const cols = 8;
  const w = (track.halfWidth * 2) / cols;
  const h = 14;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = p0.x + nx * (-track.halfWidth + c * w) + tx * r * h;
      const cy = p0.y + ny * (-track.halfWidth + c * w) + ty * r * h;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(cx - w / 2, cy - h / 2, w + 1, h + 1);
    }
  }
}

function drawTrack(ctx, track, scenery) {
  const pts = track.points;
  const m = pts.length;
  // Asphalt: one thick stroke of the centreline.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= m; i++) ctx.lineTo(pts[i % m].x, pts[i % m].y);
  ctx.strokeStyle = '#39404c';
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();
  // Inner asphalt tone.
  ctx.strokeStyle = '#31363f';
  ctx.lineWidth = track.halfWidth * 2 - 14;
  ctx.stroke();
  // Centre dashes.
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= m; i++) ctx.lineTo(pts[i % m].x, pts[i % m].y);
  ctx.strokeStyle = 'rgba(226,232,240,0.28)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= m; i++) {
      const p = pts[i % m];
      const x = p.x + -p.ty * side * (track.halfWidth - 4);
      const y = p.y + p.tx * side * (track.halfWidth - 4);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(248,250,252,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // Kerbs: red/white ticks on the outside of the corners.
  for (let k = 0; k < scenery.kerbs.length; k += 2) {
    const i = scenery.kerbs[k];
    const p = pts[i];
    const side = k % 4 < 2 ? 1 : -1;
    const x0 = p.x + -p.ty * side * (track.halfWidth - 2);
    const y0 = p.y + p.tx * side * (track.halfWidth - 2);
    const x1 = p.x + -p.ty * side * (track.halfWidth + 12);
    const y1 = p.y + p.tx * side * (track.halfWidth + 12);
    ctx.strokeStyle = k % 4 < 2 ? '#dc2626' : '#f8fafc';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  drawCheckerLine(ctx, track);
}

function drawScenery(ctx, scenery) {
  // Houses: dark blocks with lit windows.
  for (const h of scenery.houses) {
    ctx.fillStyle = '#1d2733';
    ctx.fillRect(h.x - h.w / 2, h.y - h.h / 2, h.w, h.h);
    ctx.fillStyle = h.lit > 0.4 ? 'rgba(255,176,32,0.85)' : 'rgba(148,163,184,0.5)';
    for (let wx = -1; wx <= 1; wx++) {
      ctx.fillRect(h.x + wx * (h.w / 3.4) - 4, h.y - 6, 8, 10);
    }
  }
  // Market stalls: striped awnings.
  for (const s of scenery.stalls) {
    ctx.fillStyle = '#233044';
    ctx.fillRect(s.x - s.w / 2, s.y - s.h / 2, s.w, s.h);
    ctx.fillStyle = s.hue > 0.5 ? '#f59e0b' : '#0ea5e9';
    ctx.fillRect(s.x - s.w / 2, s.y - s.h / 2, s.w, 7);
  }
  // Trees.
  for (const t of scenery.trees) {
    ctx.fillStyle = '#16351f';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d4a2a';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lantern posts: warm glow dots along the road.
  for (const l of scenery.lanterns) {
    const g = ctx.createRadialGradient(l.x, l.y, 1, l.x, l.y, 26);
    g.addColorStop(0, 'rgba(255,176,32,0.5)');
    g.addColorStop(1, 'rgba(255,176,32,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(l.x, l.y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb020';
    ctx.beginPath();
    ctx.arc(l.x, l.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSkids(ctx, skids) {
  ctx.lineCap = 'round';
  for (const s of skids) {
    ctx.strokeStyle = `rgba(10,10,14,${s.alpha})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife) * 0.5;
    ctx.fillStyle = p.color.replace('A', a.toFixed(2));
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.maxLife * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCar(ctx, car, isPlayer, time) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Headlight cones at dusk.
  const beam = ctx.createLinearGradient(18, 0, 120, 0);
  beam.addColorStop(0, 'rgba(255,244,200,0.20)');
  beam.addColorStop(1, 'rgba(255,244,200,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(16, -7);
  ctx.lineTo(120, -26);
  ctx.lineTo(120, 26);
  ctx.lineTo(16, 7);
  ctx.closePath();
  ctx.fill();
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -17, -8, 38, 20, 6);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -18, -10, 38, 20, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Roof + windshield.
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  roundRect(ctx, -6, -8, 12, 16, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(186,230,253,0.9)';
  ctx.fillRect(7, -7, 5, 14);
  // Rear wing.
  ctx.fillStyle = 'rgba(15,23,42,0.9)';
  ctx.fillRect(-20, -11, 4, 22);
  // Number.
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 8px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), 0, 0.5);
  ctx.restore();
  if (isPlayer) {
    // Floating marker so the eye finds your car at once.
    const bob = Math.sin(time * 4) * 3;
    ctx.fillStyle = '#ffb020';
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - 34 + bob);
    ctx.lineTo(car.x - 8, car.y - 46 + bob);
    ctx.lineTo(car.x + 8, car.y - 46 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YOU', car.x, car.y - 52 + bob);
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,15,22,0.72)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,176,32,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function formatTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function drawHud(ctx, s) {
  const player = s.player;
  const rank = s.rank;
  const speedKmh = Math.round(Math.abs(player.speed) * 0.5);
  ctx.textBaseline = 'alphabetic';
  // Lap.
  panel(ctx, 16, 14, 210, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 30px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, 3)}/3`, 30, 44);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 15px Arial, sans-serif';
  ctx.fillText(`Lap time ${formatTime(s.raceTime - (player.lapStart ?? 0))}`, 30, 66);
  // Position.
  panel(ctx, VIEW_W / 2 - 70, 14, 140, 64);
  ctx.fillStyle = '#ffb020';
  ctx.font = '700 34px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`P${rank}`, VIEW_W / 2, 48);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px Arial, sans-serif';
  ctx.fillText(`of ${s.cars.length}`, VIEW_W / 2, 68);
  // Speed + nitro.
  panel(ctx, VIEW_W - 226, 14, 210, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 34px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${speedKmh}`, VIEW_W - 62, 48);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 15px Arial, sans-serif';
  ctx.fillText('km/h', VIEW_W - 30, 46);
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, VIEW_W - 212, 58, 182, 10, 5);
  ctx.fill();
  ctx.fillStyle = player.nitro > 25 ? '#22d3ee' : '#64748b';
  roundRect(ctx, VIEW_W - 212, 58, 182 * (player.nitro / 100), 10, 5);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 11px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('NITRO [SPACE]', VIEW_W - 212, 52);
  // Race time + best lap.
  panel(ctx, 16, VIEW_H - 58, 250, 44);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 16px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`TIME ${formatTime(s.raceTime)}`, 30, VIEW_H - 30);
  const best = player.lapTimes.length ? Math.min(...player.lapTimes) : null;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px Arial, sans-serif';
  ctx.fillText(`BEST ${formatTime(best)}`, 168, VIEW_H - 30);
  // Position tower.
  panel(ctx, 16, 96, 132, 26 + s.cars.length * 24);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 12px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('POSITIONS', 28, 114);
  s.standing.forEach((car, i) => {
    const y = 134 + i * 24;
    ctx.fillStyle = car.isPlayer ? '#ffb020' : '#e2e8f0';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.fillText(`P${i + 1}`, 28, y);
    ctx.fillStyle = car.color;
    ctx.fillRect(58, y - 10, 12, 12);
    ctx.fillStyle = car.isPlayer ? '#ffb020' : '#cbd5e1';
    ctx.font = '600 13px Arial, sans-serif';
    ctx.fillText(car.name, 78, y);
  });
  drawMinimap(ctx, s);
  // Centre message.
  if (s.message) {
    ctx.font = '700 54px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,15,22,0.6)';
    const w = ctx.measureText(s.message).width + 60;
    roundRect(ctx, VIEW_W / 2 - w / 2, 250, w, 84, 14);
    ctx.fill();
    ctx.fillStyle = s.messageColor || '#ffb020';
    ctx.fillText(s.message, VIEW_W / 2, 308);
    if (s.submessage) {
      ctx.font = '600 20px Arial, sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(s.submessage, VIEW_W / 2, 342);
    }
  }
}

function drawMinimap(ctx, s) {
  const w = 210;
  const h = 148;
  const x0 = VIEW_W - w - 16;
  const y0 = VIEW_H - h - 16;
  panel(ctx, x0, y0, w, h);
  const sx = w / 2300;
  const sy = h / 1600;
  const scale = Math.min(sx, sy);
  const ox = x0 + (w - 2200 * scale) / 2;
  const oy = y0 + (h - 1500 * scale) / 2;
  const pts = s.track.points;
  ctx.beginPath();
  ctx.moveTo(ox + pts[0].x * scale, oy + pts[0].y * scale);
  for (let i = 1; i <= pts.length; i++) ctx.lineTo(ox + pts[i % pts.length].x * scale, oy + pts[i % pts.length].y * scale);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const car of s.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffb020';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawTitle(ctx, s) {
  ctx.fillStyle = 'rgba(5,10,16,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb020';
  ctx.font = '700 72px Arial, sans-serif';
  ctx.fillText('LANTERN STREET GP', VIEW_W / 2, 180);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 26px Arial, sans-serif';
  ctx.fillText('Three laps under the lanterns. Beat five rivals home.', VIEW_W / 2, 224);
  ctx.fillStyle = '#22d3ee';
  ctx.font = '700 26px Arial, sans-serif';
  ctx.fillText('Press ENTER to race', VIEW_W / 2, 300);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 18px Arial, sans-serif';
  ctx.fillText('↑ / W accelerate    ↓ / S brake    ← → steer    SPACE nitro    R restart    M mute', VIEW_W / 2, 352);
  ctx.fillText('Brake early for the two hairpins — the field stays close all race.', VIEW_W / 2, 384);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 15px Arial, sans-serif';
  ctx.fillText('Lantern Hairpin (top) and Market Hairpin (west) reward the brave. Nitro refills slowly — spend it on the straight.', VIEW_W / 2, 416);
}

function drawResults(ctx, s) {
  ctx.fillStyle = 'rgba(5,10,16,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const player = s.player;
  const rank = s.rank;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb020';
  ctx.font = '700 58px Arial, sans-serif';
  ctx.fillText(rank === 1 ? 'YOU WIN!' : `FINISHED P${rank}`, VIEW_W / 2, 150);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 22px Arial, sans-serif';
  ctx.fillText(`Total time ${formatTime(player.finishTime ?? player.raceTime)}   •   Best lap ${formatTime(player.lapTimes.length ? Math.min(...player.lapTimes) : null)}`, VIEW_W / 2, 196);
  // Standings table.
  const w = 460;
  const x0 = VIEW_W / 2 - w / 2;
  const y0 = 240;
  panel(ctx, x0, y0, w, 46 + s.standing.length * 34);
  s.standing.forEach((car, i) => {
    const y = y0 + 34 + i * 34;
    ctx.fillStyle = car.isPlayer ? '#ffb020' : '#e2e8f0';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`P${i + 1}`, x0 + 22, y);
    ctx.fillStyle = car.color;
    ctx.fillRect(x0 + 74, y - 14, 14, 14);
    ctx.fillStyle = car.isPlayer ? '#ffb020' : '#cbd5e1';
    ctx.font = '600 19px Arial, sans-serif';
    ctx.fillText(car.name, x0 + 102, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 17px Arial, sans-serif';
    const gap = car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, 3)}/3`;
    ctx.fillText(gap, x0 + w - 22, y);
  });
  ctx.fillStyle = '#22d3ee';
  ctx.font = '700 22px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press R to race again', VIEW_W / 2, y0 + 46 + s.standing.length * 34 + 44);
}

// The whole frame. `s` carries track, scenery, cars, player, standing,
// rank, raceTime, mode, message, camera and effects.
export function drawFrame(ctx, s) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#0e1a20';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cam = s.camera;
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawScenery(ctx, s.scenery);
  drawTrack(ctx, s.track, s.scenery);
  drawSkids(ctx, s.skids);
  drawParticles(ctx, s.particles);
  const ordered = [...s.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of ordered) drawCar(ctx, car, car.isPlayer, s.time);
  ctx.restore();
  // Speed streaks at the screen edge when flat out.
  if (s.player.speed > 380 && s.mode === 'race') {
    ctx.strokeStyle = 'rgba(226,232,240,0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const y = (i * 73 + (s.time * 900) % 73) % VIEW_H;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(46 + (s.player.speed - 430) * 0.2, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(VIEW_W, (y + 300) % VIEW_H);
      ctx.lineTo(VIEW_W - 46 - (s.player.speed - 430) * 0.2, (y + 300) % VIEW_H);
      ctx.stroke();
    }
  }
  if (s.mode !== 'title') drawHud(ctx, s);
  if (s.mode === 'title') drawTitle(ctx, s);
  if (s.mode === 'finished') drawResults(ctx, s);
}
