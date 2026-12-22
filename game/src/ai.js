// ai.js — rival drivers: follow the racing line with a personal lateral
// offset, brake for hairpins, take the bamboo bridge sometimes, dodge mud,
// grab baskets and fire items with comeback timing.

import { clamp, angleWrap } from './config.js';
import { pointAt, SAMPLE_COUNT, SHORTCUT } from './track.js';

export function createAiBrain(kart, rng) {
  return {
    offset: (rng() - 0.5) * 92,          // preferred line across the track
    offsetTimer: rng() * 4,
    aggression: 0.75 + rng() * 0.45,     // how late they brake
    bridgeFan: rng() < 0.45,             // some rivals love the shortcut
    itemDelay: 0,
    stuckTimer: 0,
    recoverTimer: 0,
    progressMark: 0,
    progressTimer: 0,
    recoveries: 0,
  };
}

// Returns controls {throttle, steer, drift} plus wantsItem flag.
export function driveAi(kart, brain, karts, mudPuddles, dt, rng) {
  const speed = Math.hypot(kart.vx, kart.vy);
  brain.offsetTimer -= dt;
  if (brain.offsetTimer <= 0) {
    brain.offsetTimer = 2.5 + rng() * 3.5;
    brain.offset = clamp(brain.offset + (rng() - 0.5) * 90, -58, 58);
  }

  // Aim at a lookahead point on the centreline (further at speed).
  const lookahead = 16 + speed * 0.055;
  let target = pointAt(kart.progress + lookahead, brain.offset);

  // Bridge decision: near the shortcut mouth, fans dive for the chord.
  const toBridge = ((SHORTCUT.from - kart.progress) % SAMPLE_COUNT + SAMPLE_COUNT) % SAMPLE_COUNT;
  if (brain.bridgeFan && toBridge < 55 && !kart.onBridge) {
    target = { x: SHORTCUT.ax + (SHORTCUT.bx - SHORTCUT.ax) * 0.35, y: SHORTCUT.ay + (SHORTCUT.by - SHORTCUT.ay) * 0.35 };
  } else if (kart.onBridge) {
    target = { x: SHORTCUT.bx, y: SHORTCUT.by };
  }

  // Dodge mud puddles just ahead.
  for (const mud of mudPuddles) {
    const dx = mud.x - kart.x, dy = mud.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 30 && ahead < 190 && Math.abs(side) < 70) {
      target = { x: target.x - Math.sin(kart.angle) * Math.sign(side || 1) * -95, y: target.y + Math.cos(kart.angle) * Math.sign(side || 1) * -95 };
    }
  }
  // Avoid rear-ending the kart directly ahead: shift the line.
  for (const other of karts) {
    if (other === kart) continue;
    const dx = other.x - kart.x, dy = other.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 20 && ahead < 105 && Math.abs(side) < 44) {
      target = { x: target.x + Math.sin(kart.angle) * (side >= 0 ? 70 : -70), y: target.y - Math.cos(kart.angle) * (side >= 0 ? 70 : -70) };
    }
  }

  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const err = angleWrap(want - kart.angle);

  // Wedged or facing backwards at a standstill: reverse-turn out of it.
  // (Steering authority needs speed, so a stopped kart must move to turn.)
  if (speed < 45 && kart.spinTime <= 0) brain.stuckTimer += dt; else brain.stuckTimer = 0;
  // Crawling in circles counts as stuck too: no progress, no mercy.
  brain.progressTimer += dt;
  if (brain.progressTimer > 2.6) {
    if (kart.totalProgress - brain.progressMark < 0.012 && kart.spinTime <= 0) brain.stuckTimer = 1;
    brain.progressMark = kart.totalProgress;
    brain.progressTimer = 0;
  }
  if (brain.stuckTimer > 0.7) {
    brain.stuckTimer = 0;
    brain.recoveries++;
    if (brain.recoveries >= 3) {
      // Marshal reset: repeated wedging puts the kart back on the racing
      // line, pointing the right way, at rolling speed.
      const spot = pointAt(kart.progress + 8, 0);
      kart.x = spot.x; kart.y = spot.y;
      kart.angle = Math.atan2(spot.ty, spot.tx);
      kart.vx = spot.tx * 190; kart.vy = spot.ty * 190;
      kart.spinTime = 0; kart.drifting = false;
      brain.recoveries = 0;
      brain.progressMark = kart.totalProgress;
    } else {
      brain.recoverTimer = 1.1;
    }
  }
  if (speed > 220) brain.recoveries = 0;
  if (brain.recoverTimer > 0) {
    brain.recoverTimer -= dt;
    return { throttle: -1, steer: err > 0 ? -1 : 1, drift: false, wantsItem: false };
  }
  const steer = clamp(err * 2.1, -1, 1);

  // Corner speed from how sharply the line bends ahead.
  const aheadPoint = pointAt(kart.progress + 46, 0);
  const bend = Math.abs(angleWrap(Math.atan2(aheadPoint.ty, aheadPoint.tx) - kart.angle));
  const cornerSpeed = clamp(392 - bend * 285 * (2 - brain.aggression), 178, 392);
  let throttle = 1;
  if (speed > cornerSpeed && Math.abs(err) > 0.22) throttle = speed > cornerSpeed + 90 ? -0.65 : 0.15;
  if (!kart.onTrack) throttle = 1; // floor it out of the mud
  if (Math.abs(err) > 2.2) throttle = -0.8; // spun around: reverse and recover

  const drift = Math.abs(err) > 0.55 && speed > 255 && kart.onTrack;

  // Item use: hold briefly, then fire when it can matter.
  let wantsItem = false;
  if (kart.item) {
    brain.itemDelay -= dt;
    if (brain.itemDelay <= 0) {
      if (kart.item === 'chili' && Math.abs(err) < 0.3 && kart.onTrack) wantsItem = true;
      if (kart.item === 'coconut') wantsItem = true;
      if (kart.item === 'mud') wantsItem = rng() < 0.5;
      if (kart.item === 'kite') {
        const someoneAhead = karts.some((o) => o !== kart && o.totalProgress > kart.totalProgress && o.totalProgress - kart.totalProgress < 0.08);
        wantsItem = someoneAhead;
      }
      if (!wantsItem) brain.itemDelay = 0.6;
    }
  } else {
    brain.itemDelay = 0.8 + rng() * 1.6;
  }

  return { throttle, steer, drift, wantsItem };
}
