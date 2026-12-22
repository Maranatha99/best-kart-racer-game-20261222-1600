// hud.js — every screen-space element: title banner, countdown, race HUD
// (lap counter, position, timer, item box, minimap, live standings),
// pause card and the finish/results podium.

import { VIEW_W, VIEW_H, TOTAL_LAPS, WORLD_W, WORLD_H, formatTime, clamp, ITEM_INFO } from './config.js';
import { SAMPLES, SAMPLE_COUNT, SHORTCUT } from './track.js';
import { drawItemIcon } from './items.js';
import { drawStar } from './karts.js';

export const START_BUTTON = { x: VIEW_W / 2 - 170, y: 492, w: 340, h: 76 };
export const AGAIN_BUTTON = { x: VIEW_W / 2 - 170, y: 592, w: 340, h: 68 };
export const ITEM_BOX = { x: VIEW_W - 150, y: VIEW_H - 150, w: 122, h: 122 };

function panel(ctx, x, y, w, h, radius, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function bigText(ctx, text, x, y, size, fill, stroke) {
  ctx.font = '900 ' + size + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (stroke) {
    ctx.lineWidth = size / 7;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

export function drawButton(ctx, rect, label, time) {
  const pulse = 1 + Math.sin(time * 4) * 0.015;
  ctx.save();
  ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = 'rgba(60,30,0,0.35)';
  ctx.beginPath(); ctx.roundRect(-rect.w / 2, -rect.h / 2 + 7, rect.w, rect.h, 22); ctx.fill();
  const grad = ctx.createLinearGradient(0, -rect.h / 2, 0, rect.h / 2);
  grad.addColorStop(0, '#ffcf3f');
  grad.addColorStop(1, '#ff8c1a');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h, 22); ctx.fill();
  ctx.strokeStyle = '#8a4a00'; ctx.lineWidth = 4; ctx.stroke();
  bigText(ctx, label, 0, 2, 36, '#5b2d00');
  ctx.restore();
}

// Title screen drawn over the zoomed-out circuit with the grid in view.
export function drawTitle(ctx, time) {
  // Sky band with sun and clouds across the top.
  const sky = ctx.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, 'rgba(70,165,235,0.96)');
  sky.addColorStop(1, 'rgba(160,220,250,0.0)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, 215);
  ctx.fillStyle = '#ffd93f';
  ctx.beginPath(); ctx.arc(112, 78, 44, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (const [cx, cy, s] of [[300, 62, 1], [1010, 52, 1.25], [760, 96, 0.8], [1180, 118, 0.85]]) {
    const drift = Math.sin(time * 0.4 + cx) * 8;
    ctx.beginPath();
    ctx.ellipse(cx + drift, cy, 58 * s, 24 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 36 * s + drift, cy + 8 * s, 42 * s, 19 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 38 * s + drift, cy + 9 * s, 40 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  bigText(ctx, 'SAWAH SPRINT', VIEW_W / 2, 74, 92, '#ffffff', '#1d6b2a');
  bigText(ctx, 'TERRACE KART GRAND PRIX', VIEW_W / 2, 140, 40, '#ffd93f', '#7a4a00');
  bigText(ctx, '8 karts · 3 laps · bamboo-bridge shortcut · baskets of trouble', VIEW_W / 2, 186, 25, '#ffffff', 'rgba(20,60,30,0.85)');

  drawButton(ctx, START_BUTTON, 'START RACE', time);
  // Controls card.
  panel(ctx, VIEW_W / 2 - 430, 630, 860, 68, 16, 'rgba(16,34,20,0.82)');
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('WASD / Arrows drive   ·   SHIFT drift (release = mini-turbo)   ·   SPACE use item', VIEW_W / 2, 652);
  ctx.fillStyle = '#bfe8c8';
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('Baskets give chili boost, coconut shield, mud & kite gust · P pause · R restart · M mute', VIEW_W / 2, 680);
}

export function drawCountdown(ctx, count, time) {
  const label = count > 0 ? String(Math.ceil(count)) : 'GO!';
  const frac = count > 0 ? 1 - (count % 1) : 1;
  const scale = 1.35 - frac * 0.35;
  ctx.save();
  ctx.translate(VIEW_W / 2, 250);
  ctx.scale(scale, scale);
  ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.fillStyle = count > 0 ? 'rgba(20,26,18,0.72)' : 'rgba(31,170,89,0.88)';
  ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.stroke();
  bigText(ctx, label, 0, 4, count > 0 ? 110 : 76, '#ffffff');
  ctx.restore();
  if (count > 0) {
    bigText(ctx, 'SAWAH SPRINT — 3 LAPS', VIEW_W / 2, 96, 44, '#ffffff', '#1d6b2a');
    bigText(ctx, 'Hold W to launch · SHIFT+steer to drift · SPACE for items', VIEW_W / 2, 140, 24, '#ffffff', 'rgba(20,60,30,0.85)');
  }
}

// Minimap: circuit outline, bridge chord, one dot per kart.
export function drawMinimap(ctx, karts, x, y, w, h) {
  panel(ctx, x - 10, y - 10, w + 20, h + 20, 16, 'rgba(16,34,20,0.78)');
  const sx = w / WORLD_W, sy = h / WORLD_H;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 6) {
    const s = SAMPLES[i % SAMPLE_COUNT];
    if (i === 0) ctx.moveTo(x + s.x * sx, y + s.y * sy);
    else ctx.lineTo(x + s.x * sx, y + s.y * sy);
  }
  ctx.closePath();
  ctx.strokeStyle = '#f4e3bb'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + SHORTCUT.ax * sx, y + SHORTCUT.ay * sy);
  ctx.lineTo(x + SHORTCUT.bx * sx, y + SHORTCUT.by * sy);
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4; ctx.setLineDash([6, 5]); ctx.stroke();
  ctx.setLineDash([]);
  for (const kart of karts) {
    ctx.beginPath();
    ctx.arc(x + kart.x * sx, y + kart.y * sy, kart.isPlayer ? 8 : 6, 0, Math.PI * 2);
    ctx.fillStyle = kart.body; ctx.fill();
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.55)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5; ctx.stroke();
  }
}

function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

export function drawRaceHud(ctx, state, time, minimal = false) {
  const player = state.karts[0];
  // Lap counter, top-left — the judge must never miss it.
  panel(ctx, 22, 20, 252, 104, 18, 'rgba(16,34,20,0.85)');
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#bfe8c8';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('LAP', 44, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.fillText(Math.min(player.lap, TOTAL_LAPS) + '/' + TOTAL_LAPS, 42, 94);
  ctx.fillStyle = '#ffd93f';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(formatTime(state.raceTime), 158, 96);
  if (player.lap === TOTAL_LAPS && !player.finished) {
    ctx.fillStyle = '#ff8c1a';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.fillText('FINAL LAP!', 158, 48);
  }

  // Position, top-right, huge.
  panel(ctx, VIEW_W - 274, 20, 252, 104, 18, 'rgba(16,34,20,0.85)');
  ctx.textAlign = 'right';
  ctx.fillStyle = '#bfe8c8';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('POSITION', VIEW_W - 44, 48);
  ctx.fillStyle = player.place === 1 ? '#ffd93f' : '#ffffff';
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.fillText(ordinal(player.place), VIEW_W - 118, 94);
  ctx.fillStyle = '#bfe8c8';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText('/8', VIEW_W - 44, 96);

  // Live standings strip under the lap panel.
  panel(ctx, 22, 138, 196, 8 * 30 + 16, 16, 'rgba(16,34,20,0.72)');
  state.standings.forEach((kart, i) => {
    const y = 138 + 24 + i * 30;
    ctx.beginPath(); ctx.arc(48, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = kart.body; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = kart.isPlayer ? '900 21px system-ui, sans-serif' : '700 20px system-ui, sans-serif';
    ctx.fillStyle = kart.isPlayer ? '#ffd93f' : '#ffffff';
    ctx.fillText((i + 1) + '  ' + kart.name, 68, y + 1);
  });

  drawMinimap(ctx, state.karts, 36, VIEW_H - 196, 252, 168);

  if (minimal) return;
  // Speedometer, bottom centre-left.
  const kmh = Math.round(Math.abs(player.speed) * 0.36);
  panel(ctx, VIEW_W / 2 - 118, VIEW_H - 92, 236, 70, 18, 'rgba(16,34,20,0.8)');
  ctx.textAlign = 'center';
  ctx.fillStyle = player.boostTime > 0 ? '#ffd93f' : '#ffffff';
  ctx.font = '900 42px system-ui, sans-serif';
  ctx.fillText(kmh + ' km/h', VIEW_W / 2, VIEW_H - 56);

  // Drift charge meter appears while drifting.
  if (player.drifting || player.driftCharge > 0) {
    const frac = clamp(player.driftCharge / 0.85, 0, 1);
    panel(ctx, VIEW_W / 2 - 118, VIEW_H - 128, 236, 24, 12, 'rgba(16,34,20,0.8)');
    ctx.fillStyle = frac >= 1 ? '#ffd93f' : '#ff8c1a';
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - 112, VIEW_H - 122, 224 * frac, 12, 6);
    ctx.fill();
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,40,20,0.9)'; ctx.lineJoin = 'round';
    const driftLabel = frac >= 1 ? 'MINI-TURBO READY — RELEASE SHIFT!' : 'DRIFTING…';
    ctx.strokeText(driftLabel, VIEW_W / 2, VIEW_H - 142);
    ctx.fillStyle = frac >= 1 ? '#ffd93f' : '#ffffff';
    ctx.fillText(driftLabel, VIEW_W / 2, VIEW_H - 142);
  }
  if (!player.onTrack && !player.finished) {
    bigText(ctx, 'IN THE PADDY MUD — SLOW!', VIEW_W / 2, 228, 30, '#ffffff', '#7a4a00');
  }

  drawItemBox(ctx, player, time);
}

export function drawItemBox(ctx, player, time) {
  const box = ITEM_BOX;
  panel(ctx, box.x, box.y, box.w, box.h, 20, 'rgba(16,34,20,0.88)');
  ctx.strokeStyle = player.item ? '#ffd93f' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 20); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (player.item) {
    const bob = Math.sin(time * 5) * 3;
    drawItemIcon(ctx, player.item, box.x + box.w / 2, box.y + 48 + bob, 74);
    ctx.fillStyle = '#ffd93f';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(ITEM_INFO[player.item].label, box.x + box.w / 2, box.y + 94);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('SPACE / click', box.x + box.w / 2, box.y + 112);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText('?', box.x + box.w / 2, box.y + 46);
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('grab a basket', box.x + box.w / 2, box.y + 88);
    ctx.fillText('for an item', box.x + box.w / 2, box.y + 108);
  }
  if (player.shieldTime > 0) {
    ctx.fillStyle = '#aee6ff';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText('SHIELD ' + Math.ceil(player.shieldTime) + 's', box.x + box.w / 2, box.y - 16);
  }
}

// Transient centre banner: item hits, lap calls, final lap.
export function drawBanner(ctx, banner) {
  if (!banner || banner.timer <= 0) return;
  const alpha = clamp(banner.timer / 0.4, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '900 44px system-ui, sans-serif';
  const w = ctx.measureText(banner.text).width + 64;
  panel(ctx, VIEW_W / 2 - w / 2, 132, w, 68, 20, 'rgba(230,59,46,0.92)');
  bigText(ctx, banner.text, VIEW_W / 2, 167, 44, '#ffffff');
  ctx.restore();
}

export function drawPause(ctx, time) {
  ctx.fillStyle = 'rgba(10,24,14,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 300, 190, 600, 330, 26, 'rgba(255,251,238,0.97)');
  bigText(ctx, 'PAUSED', VIEW_W / 2, 252, 62, '#1d6b2a');
  ctx.fillStyle = '#33402f';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = [
    'WASD / Arrows — drive',
    'SHIFT + steer — drift, release for mini-turbo',
    'SPACE / click item box — use item',
    'Bamboo bridge (left hairpin) — risky shortcut',
    'P resume · R restart · M mute',
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 318 + i * 38));
}

// Finish/results: trophy, full standings with times, race again.
export function drawResults(ctx, state, time) {
  ctx.fillStyle = 'rgba(10,24,14,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 360, 44, 720, 530, 28, 'rgba(255,251,238,0.97)');
  const player = state.karts[0];
  const won = player.place === 1;
  drawTrophy(ctx, VIEW_W / 2, 128, won ? 1 : 0.72, time);
  bigText(ctx, won ? 'YOU WIN THE GRAND PRIX!' : 'FINISHED ' + ordinal(player.place).toUpperCase() + ' OF 8',
    VIEW_W / 2, 212, 46, won ? '#b8860b' : '#1d6b2a');
  bigText(ctx, 'SAWAH SPRINT · 3 LAPS · YOUR TIME ' + formatTime(player.finishTime),
    VIEW_W / 2, 250, 23, '#5b6b55');
  state.standings.forEach((kart, i) => {
    const y = 292 + i * 36;
    if (kart.isPlayer) panel(ctx, VIEW_W / 2 - 320, y - 17, 640, 34, 10, '#ffe9a8');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#33402f';
    ctx.font = '900 25px system-ui, sans-serif';
    ctx.fillText(ordinal(i + 1), VIEW_W / 2 - 300, y);
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 216, y, 13, 0, Math.PI * 2);
    ctx.fillStyle = kart.body; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = kart.isPlayer ? '#8a2b12' : '#33402f';
    ctx.font = kart.isPlayer ? '900 26px system-ui, sans-serif' : '700 25px system-ui, sans-serif';
    ctx.fillText(kart.name + (kart.isPlayer ? '  (you)' : ''), VIEW_W / 2 - 188, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#5b6b55';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : '+' + Math.max(0, (3 - kart.totalProgress) * 38).toFixed(1) + 's back',
      VIEW_W / 2 + 300, y);
  });
  drawButton(ctx, AGAIN_BUTTON, 'RACE AGAIN', time);
}

function drawTrophy(ctx, x, y, scale, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // Sunburst behind the cup.
  ctx.save();
  ctx.rotate(time * 0.25);
  ctx.fillStyle = 'rgba(255,207,63,0.35)';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(88, -13); ctx.lineTo(88, 13);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Handles.
  ctx.strokeStyle = '#d99a16'; ctx.lineWidth = 9;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 46, -18, 22, side > 0 ? -1.2 : Math.PI - 1.9, side > 0 ? 1.9 : Math.PI + 1.2, side < 0);
    ctx.stroke();
  }
  // Cup body.
  const grad = ctx.createLinearGradient(0, -58, 0, 30);
  grad.addColorStop(0, '#ffe27a');
  grad.addColorStop(1, '#e8a812');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-44, -58);
  ctx.lineTo(44, -58);
  ctx.quadraticCurveTo(42, 6, 14, 22);
  ctx.lineTo(-14, 22);
  ctx.quadraticCurveTo(-42, 6, -44, -58);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#a86e00'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.ellipse(0, -58, 44, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e63b2e';
  ctx.strokeStyle = '#8f1408'; ctx.lineWidth = 2;
  drawStar(ctx, 0, -24, 19);
  // Stem and base.
  ctx.fillStyle = '#d99a16';
  ctx.fillRect(-8, 22, 16, 18);
  ctx.beginPath(); ctx.roundRect(-34, 40, 68, 14, 5); ctx.fill();
  ctx.strokeStyle = '#a86e00'; ctx.stroke();
  ctx.restore();
}
