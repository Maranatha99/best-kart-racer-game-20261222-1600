// items.js — woven besek baskets, the four items (chili boost, coconut shield,
// mud puddle, kite gust), comeback weighting, boost pads and item drawing.

import { ITEM_KINDS, clamp } from './config.js';
import { BASKET_SPOTS, BOOST_PADS, pointAt, SAMPLE_COUNT } from './track.js';
import { spinKart } from './karts.js';

export function createBaskets() {
  return BASKET_SPOTS.map((spot) => {
    const p = pointAt(spot.index, spot.lateral);
    return { x: p.x, y: p.y, index: spot.index, takenTimer: 0, bobPhase: spot.index * 0.37 };
  });
}

export function createBoostPads() {
  return BOOST_PADS.map((index) => {
    const p = pointAt(index, 0);
    return { x: p.x, y: p.y, angle: Math.atan2(p.ty, p.tx), index };
  });
}

// Comeback weighting: the further back you are, the stronger the basket.
// Leaders mostly get defence; tail-enders get the race-changing kite/chili.
export function rollItem(place, rng) {
  const table = [
    ['coconut', 'mud', 'mud', 'chili'],            // 1st: defend the lead
    ['coconut', 'mud', 'chili', 'chili'],          // 2nd
    ['mud', 'chili', 'coconut', 'kite'],           // 3rd
    ['chili', 'mud', 'kite', 'coconut'],           // 4th
    ['chili', 'kite', 'mud', 'chili'],             // 5th
    ['kite', 'chili', 'chili', 'mud'],             // 6th
    ['kite', 'chili', 'kite', 'coconut'],          // 7th
    ['kite', 'chili', 'kite', 'chili'],            // 8th: full comeback kit
  ];
  const row = table[clamp(place - 1, 0, 7)];
  return row[Math.floor(rng() * row.length)];
}

export function updateBaskets(baskets, karts, dt, rng, events) {
  for (const basket of baskets) {
    if (basket.takenTimer > 0) { basket.takenTimer -= dt; continue; }
    for (const kart of karts) {
      if (kart.item || kart.finished || kart.basketCooldown > 0) continue;
      const dx = kart.x - basket.x, dy = kart.y - basket.y;
      if (dx * dx + dy * dy < 44 * 44) {
        kart.item = rollItem(kart.place, rng);
        kart.basketCooldown = 1.2;
        basket.takenTimer = 6;
        events.push({ type: 'pickup', kart, x: basket.x, y: basket.y });
        break;
      }
    }
  }
}

export function updateBoostPads(pads, karts, dt, events) {
  for (const kart of karts) {
    if (kart.padCooldown > 0) kart.padCooldown -= dt;
    if (kart.basketCooldown > 0) kart.basketCooldown -= dt;
    if (kart.shieldTime > 0) kart.shieldTime -= dt;
  }
  for (const pad of pads) {
    for (const kart of karts) {
      if (kart.padCooldown > 0 || kart.spinTime > 0) continue;
      const dx = kart.x - pad.x, dy = kart.y - pad.y;
      if (dx * dx + dy * dy < 58 * 58) {
        kart.boostTime = Math.max(kart.boostTime, 1.15);
        kart.padCooldown = 2;
        events.push({ type: 'pad', kart, x: pad.x, y: pad.y });
      }
    }
  }
}

// Use the held item. Returns a short banner text for the HUD, or null.
export function useItem(kart, karts, mudPuddles, events) {
  if (!kart.item || kart.spinTime > 0 || kart.finished) return null;
  const kind = kart.item;
  kart.item = null;
  if (kind === 'chili') {
    kart.boostTime = Math.max(kart.boostTime, 1.7);
    events.push({ type: 'chili', kart });
    return kart.isPlayer ? 'CHILI BOOST!' : null;
  }
  if (kind === 'coconut') {
    kart.shieldTime = 9;
    events.push({ type: 'shield', kart });
    return kart.isPlayer ? 'COCONUT SHIELD UP!' : null;
  }
  if (kind === 'mud') {
    const bx = kart.x - Math.cos(kart.angle) * 52;
    const by = kart.y - Math.sin(kart.angle) * 52;
    mudPuddles.push({ x: bx, y: by, life: 14, owner: kart.slot, armTimer: 0.7 });
    events.push({ type: 'mud-drop', kart, x: bx, y: by });
    return kart.isPlayer ? 'MUD DROPPED!' : null;
  }
  if (kind === 'kite') {
    // Gust hits the nearest rival ahead within range; shield blocks it.
    let target = null, bestScore = Infinity;
    for (const other of karts) {
      if (other === kart || other.finished) continue;
      const gap = other.totalProgress - kart.totalProgress;
      if (gap <= 0.001 || gap > 0.09) continue;
      if (gap < bestScore) { bestScore = gap; target = other; }
    }
    events.push({ type: 'kite', kart, target });
    if (target) {
      const result = spinKart(target, kart.x, kart.y);
      if (result === 'blocked') events.push({ type: 'blocked', kart: target });
      if (kart.isPlayer) return result === 'blocked' ? target.name + ' BLOCKED IT!' : 'KITE GUST HIT ' + target.name + '!';
      if (target.isPlayer && result === true) return 'KITE GUST SPUN YOU!';
      return null;
    }
    return kart.isPlayer ? 'KITE GUST — NOBODY AHEAD!' : null;
  }
  return null;
}

export function updateMud(mudPuddles, karts, dt, events) {
  for (let i = mudPuddles.length - 1; i >= 0; i--) {
    const mud = mudPuddles[i];
    mud.life -= dt;
    if (mud.armTimer > 0) mud.armTimer -= dt;
    if (mud.life <= 0) { mudPuddles.splice(i, 1); continue; }
    if (mud.armTimer > 0) continue;
    for (const kart of karts) {
      if (kart.slot === mud.owner && mud.life > 12.5) continue; // owner grace
      const dx = kart.x - mud.x, dy = kart.y - mud.y;
      if (dx * dx + dy * dy < 40 * 40) {
        const result = spinKart(kart, mud.x, mud.y);
        if (result) {
          events.push({ type: result === 'blocked' ? 'blocked' : 'mud-hit', kart, x: mud.x, y: mud.y });
          mudPuddles.splice(i, 1);
          break;
        }
      }
    }
  }
}

// ---- drawing ---------------------------------------------------------------

export function drawBasket(ctx, basket, time) {
  if (basket.takenTimer > 0) return;
  const bob = Math.sin(time * 3.4 + basket.bobPhase) * 4;
  ctx.save();
  ctx.translate(basket.x, basket.y + bob);
  ctx.fillStyle = 'rgba(40,50,20,0.3)';
  ctx.beginPath(); ctx.ellipse(3, 20 - bob, 26, 10, 0, 0, Math.PI * 2); ctx.fill();
  // Woven besek: trapezoid basket with weave stripes and a glowing rim.
  ctx.beginPath();
  ctx.moveTo(-24, -14); ctx.lineTo(24, -14); ctx.lineTo(17, 18); ctx.lineTo(-17, 18);
  ctx.closePath();
  ctx.fillStyle = '#d9a84e'; ctx.fill();
  ctx.strokeStyle = '#8a6220'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(138,98,32,0.75)'; ctx.lineWidth = 4;
  for (let y = -8; y < 20; y += 9) { ctx.beginPath(); ctx.moveTo(-26, y); ctx.lineTo(26, y); ctx.stroke(); }
  for (let x = -20; x < 24; x += 10) { ctx.beginPath(); ctx.moveTo(x, -16); ctx.lineTo(x * 0.8, 20); ctx.stroke(); }
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(0, -14, 25, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3cf'; ctx.fill();
  ctx.strokeStyle = '#e63b2e'; ctx.lineWidth = 3.5; ctx.stroke();
  // Question sparkle: something good is inside.
  ctx.fillStyle = '#e63b2e';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, -15);
  ctx.restore();
}

export function drawBoostPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  const pulse = 0.75 + 0.25 * Math.sin(time * 6);
  ctx.fillStyle = 'rgba(30,140,220,0.85)';
  ctx.beginPath(); ctx.roundRect(-46, -62, 92, 124, 14); ctx.fill();
  ctx.strokeStyle = '#dff4ff'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,' + pulse.toFixed(2) + ')';
  for (const ox of [-26, 4]) {
    ctx.beginPath();
    ctx.moveTo(ox, -34); ctx.lineTo(ox + 30, 0); ctx.lineTo(ox, 34); ctx.lineTo(ox + 12, 0);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export function drawMud(ctx, mud, time) {
  ctx.save();
  ctx.translate(mud.x, mud.y);
  const fade = clamp(mud.life / 2, 0, 1);
  ctx.globalAlpha = fade;
  ctx.fillStyle = '#5d4023';
  ctx.beginPath(); ctx.ellipse(0, 0, 42, 30, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#75552f';
  ctx.beginPath(); ctx.ellipse(-10, -6, 26, 17, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a6a3d';
  for (const [dx, dy, r] of [[14, 8, 7], [-22, 10, 5], [4, -14, 6]]) {
    ctx.beginPath(); ctx.arc(dx, dy, r + Math.sin(time * 4 + dx) * 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Item icons, drawn the same in the HUD box and above karts that hold one.
export function drawItemIcon(ctx, kind, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 40;
  ctx.scale(s, s);
  if (kind === 'chili') {
    ctx.rotate(0.5);
    ctx.beginPath();
    ctx.moveTo(-4, -16);
    ctx.quadraticCurveTo(16, -6, 12, 12);
    ctx.quadraticCurveTo(8, 22, -8, 20);
    ctx.quadraticCurveTo(4, 8, -6, -4);
    ctx.quadraticCurveTo(-12, -12, -4, -16);
    ctx.closePath();
    ctx.fillStyle = '#e62e1b'; ctx.fill();
    ctx.strokeStyle = '#8f1408'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(2, 2, 4, 10, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1faa59'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, -16); ctx.quadraticCurveTo(-2, -24, 6, -25); ctx.stroke();
  } else if (kind === 'coconut') {
    ctx.beginPath(); ctx.arc(0, 2, 17, 0, Math.PI * 2);
    ctx.fillStyle = '#7a4a26'; ctx.fill();
    ctx.strokeStyle = '#4e2d14'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -6, 11, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.fillStyle = '#4e2d14';
    for (const dx of [-6, 0, 6]) { ctx.beginPath(); ctx.arc(dx, -10, 2.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = 'rgba(160,230,255,0.95)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 22, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
  } else if (kind === 'mud') {
    ctx.fillStyle = '#5d4023';
    ctx.beginPath(); ctx.ellipse(0, 8, 20, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#75552f';
    ctx.beginPath(); ctx.ellipse(-5, 4, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a6a3d';
    for (const [dx, dy, r] of [[8, -2, 5], [-13, 0, 4], [1, -8, 4]]) {
      ctx.beginPath(); ctx.arc(dx, dy, r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'kite') {
    ctx.rotate(0.25);
    ctx.beginPath();
    ctx.moveTo(0, -22); ctx.lineTo(16, 0); ctx.lineTo(0, 22); ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fillStyle = '#ffcf3f'; ctx.fill();
    ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(0, 22);
    ctx.moveTo(-16, 0); ctx.lineTo(16, 0);
    ctx.strokeStyle = '#e63b2e'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#2277e6'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.quadraticCurveTo(10, 30, 2, 36);
    ctx.stroke();
  }
  ctx.restore();
}
