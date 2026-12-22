// render.js — camera, world blit (pre-rendered terraces), start gantry with
// bunting, drifting cloud shadows, dust/spark particles and skid marks.

import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, clamp, makeRng, TRACK_HALF_WIDTH } from './config.js';
import { buildScenery, SAMPLES, START_INDEX } from './track.js';
import { drawKart, drawNamePlate } from './karts.js';
import { drawBasket, drawBoostPad, drawMud, drawItemIcon } from './items.js';

// Camera centres on the player, clamped to the world, with a speed lookahead.
export function cameraFor(kart, zoom) {
  const lookX = kart.vx * 0.32, lookY = kart.vy * 0.32;
  const halfW = VIEW_W / 2 / zoom, halfH = VIEW_H / 2 / zoom;
  return {
    x: clamp(kart.x + lookX, halfW - 120, WORLD_W - halfW + 120),
    y: clamp(kart.y + lookY, halfH - 90, WORLD_H - halfH + 90),
    zoom,
  };
}

export function applyCamera(ctx, cam) {
  ctx.setTransform(cam.zoom, 0, 0, cam.zoom, VIEW_W / 2 - cam.x * cam.zoom, VIEW_H / 2 - cam.y * cam.zoom);
}

const clouds = [];
(function seedClouds() {
  const rng = makeRng(777);
  for (let i = 0; i < 14; i++) {
    clouds.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, r: 130 + rng() * 190, speed: 9 + rng() * 14 });
  }
})();

function drawCloudShadows(ctx, time) {
  ctx.save();
  ctx.fillStyle = 'rgba(30,60,40,0.13)';
  for (const cloud of clouds) {
    const x = (cloud.x + time * cloud.speed) % (WORLD_W + 500) - 250;
    ctx.beginPath();
    ctx.ellipse(x, cloud.y, cloud.r, cloud.r * 0.42, 0.2, 0, Math.PI * 2);
    ctx.ellipse(x + cloud.r * 0.55, cloud.y + 18, cloud.r * 0.62, cloud.r * 0.3, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Checkered gantry over the start line, strung with festival bunting.
export function drawGantry(ctx, time) {
  const s = SAMPLES[START_INDEX];
  const ang = Math.atan2(s.ty, s.tx);
  const nx = -s.ty, ny = s.tx;
  const span = TRACK_HALF_WIDTH + 46;
  ctx.save();
  // Posts.
  for (const side of [-1, 1]) {
    const px = s.x + nx * span * side, py = s.y + ny * span * side;
    ctx.fillStyle = 'rgba(40,50,20,0.35)';
    ctx.beginPath(); ctx.ellipse(px + 8, py + 10, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.arc(px, py, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c89a5b';
    ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e63b2e';
    ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
  }
  // Beam with checker pattern, drawn across the track.
  ctx.translate(s.x, s.y);
  ctx.rotate(ang + Math.PI / 2);
  const beamW = span * 2, cell = 25;
  ctx.fillStyle = 'rgba(40,50,20,0.3)';
  ctx.fillRect(-beamW / 2 + 10, -6, beamW, 40);
  for (let i = 0; i < Math.floor(beamW / cell); i++) {
    for (let row = 0; row < 2; row++) {
      ctx.fillStyle = (i + row) % 2 ? '#16181d' : '#ffffff';
      ctx.fillRect(-beamW / 2 + i * cell, -16 + row * cell, cell, cell);
    }
  }
  ctx.strokeStyle = '#16181d'; ctx.lineWidth = 3;
  ctx.strokeRect(-beamW / 2, -16, beamW, cell * 2);
  // Bunting strings sagging either side of the beam.
  const flagColours = ['#e63b2e', '#ffd23f', '#2277e6', '#1faa59', '#ff7ab6', '#ff8c1a'];
  for (const sagY of [44, 78]) {
    ctx.strokeStyle = 'rgba(60,40,20,0.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-beamW / 2, sagY - 34);
    ctx.quadraticCurveTo(0, sagY + 26, beamW / 2, sagY - 34);
    ctx.stroke();
    for (let i = 0; i < 15; i++) {
      const t = (i + 0.5) / 15;
      const fx = -beamW / 2 + beamW * t;
      const fy = (1 - t) * (1 - t) * (sagY - 34) + 2 * (1 - t) * t * (sagY + 26) + t * t * (sagY - 34);
      const wave = Math.sin(time * 3 + i * 1.3) * 3;
      ctx.beginPath();
      ctx.moveTo(fx - 13, fy);
      ctx.lineTo(fx + 13, fy);
      ctx.lineTo(fx + wave, fy + 30);
      ctx.closePath();
      ctx.fillStyle = flagColours[i % flagColours.length];
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---- particles & skid marks -------------------------------------------------

export function createParticles() { return []; }

export function spawnDust(particles, x, y, vx, vy, colour, count, size, life) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = Math.random() * 60;
    particles.push({
      x, y, vx: vx + Math.cos(a) * sp, vy: vy + Math.sin(a) * sp,
      life: life * (0.6 + Math.random() * 0.7), maxLife: life,
      size: size * (0.7 + Math.random() * 0.8), colour,
    });
  }
}

export function updateParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= Math.exp(-2.2 * dt); p.vy *= Math.exp(-2.2 * dt);
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1) * 0.75;
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.maxLife), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Skid marks live on the karts as fading segment lists.
export function recordSkids(karts, dt) {
  for (const kart of karts) {
    const sliding = kart.drifting || kart.spinTime > 0;
    if (sliding && Math.hypot(kart.vx, kart.vy) > 120) {
      const backX = kart.x - Math.cos(kart.angle) * 17;
      const backY = kart.y - Math.sin(kart.angle) * 17;
      const sideX = -Math.sin(kart.angle), sideY = Math.cos(kart.angle);
      kart.skid.push({
        lx: backX + sideX * 20, ly: backY + sideY * 20,
        rx: backX - sideX * 20, ry: backY - sideY * 20, life: 5,
      });
      if (kart.skid.length > 90) kart.skid.shift();
    }
    for (let i = kart.skid.length - 1; i >= 0; i--) {
      kart.skid[i].life -= dt;
      if (kart.skid[i].life <= 0) kart.skid.splice(i, 1);
    }
  }
}

function drawSkids(ctx, karts) {
  ctx.lineCap = 'round';
  for (const kart of karts) {
    for (let i = 1; i < kart.skid.length; i++) {
      const prev = kart.skid[i - 1], mark = kart.skid[i];
      ctx.strokeStyle = 'rgba(50,36,22,' + (clamp(mark.life / 5, 0, 1) * 0.55).toFixed(2) + ')';
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(prev.lx, prev.ly); ctx.lineTo(mark.lx, mark.ly); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(prev.rx, prev.ry); ctx.lineTo(mark.rx, mark.ry); ctx.stroke();
    }
  }
}

// Full world render for one frame. `state` carries karts, baskets, pads, mud.
export function drawWorld(ctx, state, cam, time, showPlates) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#79c7e8'; // sky-blue beyond the world edge
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  applyCamera(ctx, cam);
  ctx.drawImage(buildScenery(), 0, 0);
  drawCloudShadows(ctx, time);
  for (const pad of state.pads) drawBoostPad(ctx, pad, time);
  drawSkids(ctx, state.karts);
  for (const mud of state.mudPuddles) drawMud(ctx, mud, time);
  for (const basket of state.baskets) drawBasket(ctx, basket, time);
  drawGantry(ctx, time);
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time);
  drawParticles(ctx, state.particles);
  if (showPlates) {
    for (const kart of state.karts) {
      drawNamePlate(ctx, kart, time);
      if (kart.item && !kart.isPlayer) {
        // Held item floats above rivals so threats read before they hit.
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath(); ctx.arc(kart.x + 34, kart.y - 40, 17, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(20,26,18,0.5)'; ctx.lineWidth = 2; ctx.stroke();
        drawItemIcon(ctx, kart.item, kart.x + 34, kart.y - 40, 26);
        ctx.restore();
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
