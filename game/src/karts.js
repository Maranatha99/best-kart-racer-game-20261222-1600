// karts.js — kart state, arcade driving physics (grip, drift, mini-turbo,
// off-track mud, soft kart-kart bumps, one-spin-per-hit) and kart drawing.

import { KART, RACERS, clamp, angleWrap } from './config.js';
import { gridSlot, locateOnTrack, START_INDEX, SAMPLE_COUNT } from './track.js';

export function createKart(slot) {
  const g = gridSlot(slot);
  const spec = RACERS[slot];
  return {
    slot, name: spec.name, body: spec.body, trim: spec.trim, skill: spec.skill,
    isPlayer: slot === 0,
    x: g.x, y: g.y, angle: g.angle, vx: 0, vy: 0,
    sampleIndex: g.index, progress: g.index,
    // Just behind the start line: crossing it begins lap 1 counting to 3.
    totalProgress: -(((START_INDEX - g.index) % SAMPLE_COUNT + SAMPLE_COUNT) % SAMPLE_COUNT) / SAMPLE_COUNT,
    lap: 1, finished: false, finishTime: 0, place: slot + 1,
    item: null, shieldTime: 0, boostTime: 0, spinTime: 0, spinDir: 1,
    drifting: false, driftCharge: 0, driftSide: 0,
    onTrack: true, onBridge: false, speed: 0, steerVis: 0,
    aiOffset: 0, aiItemTimer: 0, basketCooldown: 0, padCooldown: 0,
    skid: [], dustTimer: 0,
  };
}

export function resetKartToGrid(kart) {
  const fresh = createKart(kart.slot);
  Object.assign(kart, fresh);
}

// controls: { throttle: -1..1, steer: -1..1, drift: bool }
export function driveKart(kart, controls, dt, raceLive) {
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  const fwdSpeed = kart.vx * fx + kart.vy * fy;
  kart.speed = fwdSpeed;

  if (kart.spinTime > 0) {
    // Exactly one full spin per hit, then control returns.
    kart.spinTime -= dt;
    kart.angle += kart.spinDir * (Math.PI * 2 / KART.spinTime) * dt;
    kart.vx *= Math.pow(0.12, dt);
    kart.vy *= Math.pow(0.12, dt);
    kart.drifting = false; kart.driftCharge = 0;
    integrate(kart, dt);
    return;
  }

  const boosting = kart.boostTime > 0;
  if (boosting) kart.boostTime -= dt;
  const top = boosting ? KART.boostTop : kart.onTrack ? KART.topSpeed * kart.skill : KART.offTrackTop;

  if (raceLive) {
    if (controls.throttle > 0) {
      const push = KART.accel * controls.throttle * (boosting ? 1.5 : 1);
      kart.vx += fx * push * dt;
      kart.vy += fy * push * dt;
    } else if (controls.throttle < 0) {
      if (fwdSpeed > 24) {
        kart.vx -= fx * KART.brake * dt;
        kart.vy -= fy * KART.brake * dt;
      } else if (fwdSpeed > -KART.reverseMax) {
        kart.vx -= fx * KART.accel * 0.55 * dt;
        kart.vy -= fy * KART.accel * 0.55 * dt;
      }
    }
    if (boosting) { // boost shoves even off the throttle, so it always reads
      kart.vx += fx * 520 * dt;
      kart.vy += fy * 520 * dt;
    }
  }

  // Steering authority grows with speed, fades in reverse.
  const speedFactor = clamp(Math.abs(fwdSpeed) / 190, 0, 1) * (fwdSpeed < -4 ? -0.7 : 1);
  const wantDrift = controls.drift && Math.abs(controls.steer) > 0.25 && fwdSpeed > 200 && raceLive;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftSide = Math.sign(controls.steer);
    kart.driftCharge = 0;
  }
  if (kart.drifting) {
    if (!controls.drift || fwdSpeed < 130) {
      // Release: charged drift pays out as a mini-turbo.
      if (kart.driftCharge >= KART.driftChargeTime) kart.boostTime = Math.max(kart.boostTime, KART.miniTurboTime);
      kart.drifting = false; kart.driftCharge = 0;
    } else {
      kart.driftCharge += dt;
    }
  }
  const steerRate = KART.steerRate * (kart.drifting ? 1.45 : 1);
  kart.angle += controls.steer * steerRate * speedFactor * dt;
  kart.steerVis += (controls.steer - kart.steerVis) * Math.min(1, dt * 10);

  // Grip: kill lateral velocity. Drifting keeps the slide alive.
  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  const fwd = kart.vx * nfx + kart.vy * nfy;
  let latX = kart.vx - nfx * fwd, latY = kart.vy - nfy * fwd;
  const grip = kart.drifting ? KART.driftGrip : KART.grip;
  const keep = Math.exp(-grip * dt);
  latX *= keep; latY *= keep;
  let newFwd = fwd;
  if (newFwd > top) newFwd = Math.max(top, newFwd - 1500 * dt); // firm cap, boost decays fast
  newFwd *= Math.exp(-KART.drag * dt * (kart.onTrack ? 0.35 : 1.5));
  kart.vx = nfx * newFwd + latX;
  kart.vy = nfy * newFwd + latY;

  integrate(kart, dt);
  updateProgress(kart);
}

function integrate(kart, dt) {
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.x = clamp(kart.x, 40, 2360);
  kart.y = clamp(kart.y, 40, 1560);
}

// Unwrapped progress drives laps, places and the minimap. Crossing the start
// sample forwards starts a new lap; the bridge maps into the same space.
export function updateProgress(kart) {
  const loc = locateOnTrack(kart.x, kart.y, kart.sampleIndex);
  kart.sampleIndex = loc.index;
  kart.onTrack = loc.onTrack;
  kart.onBridge = loc.onBridge;
  let delta = loc.progress - kart.progress;
  if (delta > SAMPLE_COUNT / 2) delta -= SAMPLE_COUNT;
  if (delta < -SAMPLE_COUNT / 2) delta += SAMPLE_COUNT;
  delta = clamp(delta, -7, 7); // ~3x max physical step: bumps/bridge joins never fake a lap
  kart.totalProgress += delta / SAMPLE_COUNT;
  kart.progress = loc.progress;
  // totalProgress counts laps from just behind the line: lap 1 until 1.0.
  kart.lap = clamp(Math.floor(kart.totalProgress) + 1, 1, 99);
}

export function spinKart(kart, fromX, fromY) {
  if (kart.spinTime > 0 || kart.finished) return false; // one spin per hit, never stacked
  if (kart.shieldTime > 0) {
    kart.shieldTime = 0; // coconut shield eats the hit
    return 'blocked';
  }
  kart.spinTime = KART.spinTime;
  kart.spinDir = (kart.x - fromX) * Math.sin(kart.angle) - (kart.y - fromY) * Math.cos(kart.angle) >= 0 ? 1 : -1;
  kart.boostTime = 0;
  return true;
}

// Soft kart-kart collision: overlap pushes both apart and swaps a little speed.
export function collideKarts(karts) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy), min = KART.radius * 2 - 4;
      if (d === 0 || d >= min) continue;
      const nx = dx / d, ny = dy / d, push = (min - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.55;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
      }
    }
  }
}

export function rankKarts(karts) {
  const sorted = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  sorted.forEach((k, i) => { k.place = i + 1; });
  return sorted;
}

// ---- drawing ---------------------------------------------------------------

export function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Soft shadow.
  ctx.fillStyle = 'rgba(40,50,20,0.35)';
  ctx.beginPath(); ctx.ellipse(5, 9, 30, 19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle);

  // Boost flames first, behind the kart.
  if (kart.boostTime > 0) {
    const flick = 0.8 + 0.35 * Math.sin(time * 42 + kart.slot * 2);
    for (const side of [-10, 10]) {
      ctx.beginPath();
      ctx.moveTo(-26, side - 7);
      ctx.lineTo(-26 - 52 * flick, side);
      ctx.lineTo(-26, side + 7);
      ctx.closePath();
      ctx.fillStyle = '#ff7a1a'; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-26, side - 4);
      ctx.lineTo(-26 - 32 * flick, side);
      ctx.lineTo(-26, side + 4);
      ctx.closePath();
      ctx.fillStyle = '#ffd23f'; ctx.fill();
    }
  }

  // Wheels with steering on the front pair.
  ctx.fillStyle = '#1c1e24';
  const wheel = (x, y, steer) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(steer * 0.45);
    ctx.beginPath(); ctx.roundRect(-11, -6, 22, 12, 5); ctx.fill();
    ctx.fillStyle = '#4a4f5a';
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c1e24';
    ctx.restore();
  };
  wheel(17, -21, kart.steerVis); wheel(17, 21, kart.steerVis);
  wheel(-17, -22, 0); wheel(-17, 22, 0);

  // Body: nose cone, side pods, rear wing — one bold colour per racer.
  ctx.fillStyle = kart.body;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.quadraticCurveTo(30, -15, 12, -17);
  ctx.lineTo(-20, -18);
  ctx.quadraticCurveTo(-30, -18, -30, -8);
  ctx.lineTo(-30, 8);
  ctx.quadraticCurveTo(-30, 18, -20, 18);
  ctx.lineTo(12, 17);
  ctx.quadraticCurveTo(30, 15, 34, 0);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Racing stripe and side pods in the trim colour.
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-28, -4, 56, 8);
  ctx.beginPath(); ctx.roundRect(-16, -23, 30, 9, 4); ctx.fill();
  ctx.beginPath(); ctx.roundRect(-16, 14, 30, 9, 4); ctx.fill();
  // Rear wing.
  ctx.fillStyle = kart.body;
  ctx.beginPath(); ctx.roundRect(-36, -24, 10, 48, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-36, -24, 10, 7); ctx.fillRect(-36, 17, 10, 7);
  // Seat and driver helmet.
  ctx.fillStyle = '#26282f';
  ctx.beginPath(); ctx.roundRect(-14, -11, 24, 22, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(-2, 0, 11, 0, Math.PI * 2);
  ctx.fillStyle = kart.trim; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.stroke();
  ctx.fillStyle = kart.body;
  ctx.beginPath(); ctx.arc(-2, 0, 11, -0.7, 0.7); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#20242e';
  ctx.beginPath(); ctx.roundRect(3, -7, 7, 14, 3); ctx.fill(); // visor

  ctx.restore();

  // Coconut shield bubble.
  if (kart.shieldTime > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.beginPath(); ctx.arc(0, 0, 42 + Math.sin(time * 6) * 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(160,230,255,0.28)'; ctx.fill();
    ctx.strokeStyle = 'rgba(220,250,255,0.95)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(-14, -16, 10, Math.PI * 0.9, Math.PI * 1.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4; ctx.stroke();
    ctx.restore();
  }
  // Spin stars.
  if (kart.spinTime > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y - 34);
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const a = time * 9 + i * (Math.PI * 2 / 3);
      drawStar(ctx, Math.cos(a) * 20, Math.sin(a) * 7, 8);
    }
    ctx.restore();
  }
}

export function drawStar(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 ? r * 0.45 : r;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

// Name plate so every rival reads at a glance (player gets a bouncing arrow).
export function drawNamePlate(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y - 46);
  if (kart.isPlayer) {
    const bob = Math.sin(time * 5) * 4;
    ctx.translate(0, bob);
    ctx.beginPath();
    ctx.moveTo(-11, -16); ctx.lineTo(11, -16); ctx.lineTo(0, -2);
    ctx.closePath();
    ctx.fillStyle = '#ffd23f'; ctx.fill();
    ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 2.5; ctx.stroke();
  }
  ctx.font = '900 17px system-ui, sans-serif';
  const w = ctx.measureText(kart.name).width + 18;
  ctx.fillStyle = kart.isPlayer ? '#e63b2e' : 'rgba(20,26,18,0.78)';
  ctx.beginPath(); ctx.roundRect(-w / 2, -14, w, 24, 12); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(kart.name, 0, -1);
  ctx.restore();
}
