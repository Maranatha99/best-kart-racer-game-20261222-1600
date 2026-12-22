// main.js — Sawah Sprint game loop and race state machine:
// title grid -> countdown -> 3-lap race vs 7 AI rivals -> results podium.
// Also stages the deterministic ?shot=cover|race|items|finish scenes.

import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, TOTAL_LAPS, makeRng, clamp } from './config.js';
import { pointAt, SAMPLE_COUNT, SHORTCUT, START_INDEX } from './track.js';
import { createKart, resetKartToGrid, driveKart, collideKarts, rankKarts } from './karts.js';
import { createBaskets, createBoostPads, updateBaskets, updateBoostPads, updateMud, useItem } from './items.js';
import { createAiBrain, driveAi } from './ai.js';
import { cameraFor, drawWorld, createParticles, spawnDust, updateParticles, recordSkids } from './render.js';
import { drawTitle, drawCountdown, drawRaceHud, drawBanner, drawPause, drawResults, START_BUTTON, AGAIN_BUTTON, ITEM_BOX } from './hud.js';
import { createInput, pointInRect } from './input.js';
import { initAudio, updateEngine, setMuted, isMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = createInput(canvas, VIEW_W, VIEW_H);

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1);
const shot = params.get('shot');
let rng = makeRng(seed * 2654435761);

const state = {
  phase: 'title', // title | countdown | race | pause | results
  karts: [], brains: [], baskets: [], pads: [], mudPuddles: [], particles: createParticles(),
  standings: [], raceTime: 0, countdown: 0, banner: null, time: 0,
  lastCountShown: 4, playerLapSeen: 1, resultsTimer: 0,
};

function setupRace() {
  rng = makeRng(seed * 2654435761 + Math.floor(Math.random() * 0)); // seed-stable field
  state.karts = [];
  state.brains = [];
  for (let slot = 0; slot < 8; slot++) {
    const kart = createKart(slot);
    state.karts.push(kart);
    state.brains.push(createAiBrain(kart, rng));
  }
  state.baskets = createBaskets();
  state.pads = createBoostPads();
  state.mudPuddles = [];
  state.particles = createParticles();
  state.raceTime = 0;
  state.banner = null;
  state.playerLapSeen = 1;
  state.standings = rankKarts(state.karts);
}

function startCountdown() {
  setupRace();
  state.phase = 'countdown';
  state.countdown = 3.999;
  state.lastCountShown = 4;
  announce('Sawah Sprint. Three laps against seven rivals. Get ready.');
}

function announce(text) { if (statusEl) statusEl.textContent = text; }
function showBanner(text, seconds = 2.2) { state.banner = { text, timer: seconds }; }

function handleEvents(events) {
  for (const event of events) {
    const kart = event.kart;
    if (event.type === 'pickup') {
      spawnDust(state.particles, event.x, event.y, 0, -40, '#ffd93f', 14, 5, 0.7);
      if (kart.isPlayer) { sfx.pickup(); showBanner('BASKET! ' + kart.item.toUpperCase() + ' — SPACE TO USE', 1.6); }
    } else if (event.type === 'pad') {
      spawnDust(state.particles, event.x, event.y, 0, 0, '#8fd8f2', 16, 6, 0.6);
      if (kart.isPlayer) sfx.pad();
    } else if (event.type === 'chili') {
      if (kart.isPlayer) sfx.boost();
    } else if (event.type === 'shield') {
      if (kart.isPlayer) sfx.shield();
    } else if (event.type === 'blocked') {
      spawnDust(state.particles, kart.x, kart.y, 0, -30, '#aee6ff', 18, 6, 0.7);
      if (kart.isPlayer) { sfx.blocked(); showBanner('COCONUT SHIELD BLOCKED IT!'); }
    } else if (event.type === 'mud-drop') {
      if (kart.isPlayer) sfx.mudDrop();
    } else if (event.type === 'mud-hit') {
      spawnDust(state.particles, event.x, event.y, 0, -20, '#75552f', 22, 7, 0.9);
      if (kart.isPlayer) { sfx.spin(); showBanner('MUD! YOU SPUN OUT!'); }
      else if (kart.place <= 3) showBanner(kart.name + ' SLIPPED IN MUD!', 1.6);
    } else if (event.type === 'kite') {
      spawnDust(state.particles, kart.x, kart.y - 30, 60, -60, '#ffd93f', 16, 5, 0.8);
      if (kart.isPlayer || (event.target && event.target.isPlayer)) sfx.kite();
      if (event.target && event.target.isPlayer) showBanner('KITE GUST SPUN YOU!');
    }
  }
}

function stepRace(dt) {
  state.raceTime += dt;
  const events = [];
  const playerControls = input.driveControls();

  if (input.wasPressed(' ') || input.wasPressed('e')) {
    const banner = useItem(state.karts[0], state.karts, state.mudPuddles, events);
    if (banner) showBanner(banner, 1.8);
  }

  for (let i = 0; i < state.karts.length; i++) {
    const kart = state.karts[i];
    if (kart.finished) {
      // Winners cruise a victory lap on autopilot.
      const controls = driveAi(kart, state.brains[i], state.karts, state.mudPuddles, dt, rng);
      driveKart(kart, { throttle: 0.55, steer: controls.steer, drift: false }, dt, true);
      continue;
    }
    if (kart.isPlayer) {
      driveKart(kart, playerControls, dt, true);
    } else {
      const controls = driveAi(kart, state.brains[i], state.karts, state.mudPuddles, dt, rng);
      driveKart(kart, controls, dt, true);
      if (controls.wantsItem) {
        const banner = useItem(kart, state.karts, state.mudPuddles, events);
        if (banner) showBanner(banner);
      }
    }
    // Dust: drift smoke, off-track mud spray, boost sparks.
    kart.dustTimer -= dt;
    const speed = Math.hypot(kart.vx, kart.vy);
    if (kart.dustTimer <= 0 && speed > 150) {
      kart.dustTimer = 0.045;
      const backX = kart.x - Math.cos(kart.angle) * 26;
      const backY = kart.y - Math.sin(kart.angle) * 26;
      if (kart.drifting) spawnDust(state.particles, backX, backY, -kart.vx * 0.15, -kart.vy * 0.15, '#f2ead8', 2, 7, 0.8);
      else if (!kart.onTrack) spawnDust(state.particles, backX, backY, -kart.vx * 0.2, -kart.vy * 0.2, '#6b4a26', 3, 7, 0.7);
      else if (kart.boostTime > 0) spawnDust(state.particles, backX, backY, -kart.vx * 0.3, -kart.vy * 0.3, '#ff9a2e', 2, 6, 0.45);
    }
  }

  collideKarts(state.karts);
  updateBaskets(state.baskets, state.karts, dt, rng, events);
  updateBoostPads(state.pads, state.karts, dt, events);
  updateMud(state.mudPuddles, state.karts, dt, events);
  handleEvents(events);
  recordSkids(state.karts, dt);
  updateParticles(state.particles, dt);
  state.standings = rankKarts(state.karts);

  // Lap calls and finishes.
  const player = state.karts[0];
  if (player.lap > state.playerLapSeen && !player.finished) {
    state.playerLapSeen = player.lap;
    if (player.lap === TOTAL_LAPS) { sfx.finalLap(); showBanner('FINAL LAP!', 2.4); }
    else if (player.lap <= TOTAL_LAPS) { sfx.lap(); showBanner('LAP ' + player.lap + ' OF ' + TOTAL_LAPS, 1.8); }
  }
  for (const kart of state.karts) {
    if (!kart.finished && kart.totalProgress >= TOTAL_LAPS) {
      kart.finished = true;
      kart.finishTime = state.raceTime;
      kart.lap = TOTAL_LAPS;
      if (kart.isPlayer) {
        sfx.fanfare();
        state.phase = 'results';
        state.resultsTimer = 0;
        state.standings = rankKarts(state.karts);
        announce('Finished ' + player.place + ' of 8 in ' + state.raceTime.toFixed(1) + ' seconds.');
        for (let i = 0; i < 90; i++) {
          spawnDust(state.particles, player.x + (rng() - 0.5) * 320, player.y - 60 - rng() * 160, 0, 90,
            ['#e63b2e', '#ffd93f', '#2277e6', '#1faa59', '#ff7ab6'][i % 5], 1, 6, 2.2);
        }
      } else if (kart.place === 1) {
        showBanner(kart.name + ' FINISHED FIRST — KEEP PUSHING!', 2.4);
      }
    }
  }
  if (state.banner) state.banner.timer -= dt;
  updateEngine(clamp(Math.abs(player.speed) / 525, 0, 1), true);
}

function stepCountdown(dt) {
  state.countdown -= dt;
  const shown = Math.ceil(state.countdown);
  if (shown !== state.lastCountShown && shown >= 1 && shown <= 3) {
    state.lastCountShown = shown;
    sfx.countBeep();
  }
  // Karts rev on the grid; a held throttle makes the launch jump.
  for (const kart of state.karts) {
    kart.steerVis = Math.sin(state.time * 9 + kart.slot) * 0.12;
    if (kart.isPlayer && input.driveControls().throttle > 0) {
      kart.dustTimer -= dt;
      if (kart.dustTimer <= 0) {
        kart.dustTimer = 0.06;
        spawnDust(state.particles, kart.x - 28, kart.y, -60, 0, '#e8dcc0', 2, 6, 0.6);
      }
    }
  }
  updateParticles(state.particles, dt);
  if (state.countdown <= 0) {
    state.phase = 'race';
    state.raceTime = 0;
    sfx.goBeep();
    showBanner('GO! GO! GO!', 1.4);
    announce('Go! Race started.');
  }
}

// ---- screenshot staging -----------------------------------------------------
// Deterministic scenes for the dossier: paused at photogenic moments with the
// full HUD up. ?shot=cover|race|items|finish&seed=1

function placeKart(kart, indexFloat, lateral, totalProgress, speed) {
  const p = pointAt(indexFloat, lateral);
  kart.x = p.x; kart.y = p.y;
  kart.angle = Math.atan2(p.ty, p.tx);
  kart.vx = p.tx * speed; kart.vy = p.ty * speed;
  kart.speed = speed;
  kart.sampleIndex = ((Math.round(indexFloat) % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  kart.progress = indexFloat;
  kart.totalProgress = totalProgress;
  kart.lap = clamp(Math.floor(totalProgress) + 1, 1, TOTAL_LAPS);
  kart.onTrack = true;
}

function stageShot(kind) {
  setupRace();
  const k = state.karts;
  if (kind === 'cover') {
    state.phase = 'title';
    k[0].item = 'chili';
  } else if (kind === 'race') {
    // Mid-race on the top S-bend, lap 2: player drifting with charged
    // mini-turbo, chili in the box, baskets and rivals all around.
    state.phase = 'race';
    state.raceTime = 64.7;
    const base = SAMPLE_COUNT * 0.405;
    placeKart(k[1], base + 58, -30, 1.44, 400);   // SARI leads
    placeKart(k[0], base + 30, 26, 1.415, 430);   // player 2nd, drifting
    placeKart(k[2], base + 6, -44, 1.39, 395);
    placeKart(k[3], base - 22, 38, 1.365, 385);
    placeKart(k[4], base - 52, -18, 1.33, 375);
    placeKart(k[5], base - 84, 44, 1.30, 360);
    placeKart(k[6], base - 118, -40, 1.265, 350);
    placeKart(k[7], base - 152, 12, 1.23, 340);
    const player = k[0];
    player.drifting = true;
    player.driftCharge = 0.95;
    player.steerVis = 0.85;
    player.angle += 0.42; // nose tucked into the drift
    player.item = 'chili';
    k[2].item = 'mud';
    k[4].item = 'kite';
    k[1].shieldTime = 6;
    // Pre-laid skid arcs + drift smoke so the slide reads in a still frame.
    for (let i = 0; i < 26; i++) {
      const back = pointAt(base + 30 - i * 1.7, 26 + i * 1.1);
      player.skid.push({ lx: back.x - 16, ly: back.y - 10, rx: back.x + 10, ry: back.y + 16, life: 5 - i * 0.12 });
      spawnDust(state.particles, back.x, back.y, 0, -24, '#f2ead8', 1, 9, 1.4);
    }
    showBanner('LAP 2 OF 3 — SARI LEADS!', 99);
  } else if (kind === 'items') {
    // Player flame-boosting across the bamboo bridge shortcut; a rival has
    // just spun in mud at the bridge mouth, kite ready in the box.
    state.phase = 'race';
    state.raceTime = 96.3;
    const bridgeMidX = SHORTCUT.ax + (SHORTCUT.bx - SHORTCUT.ax) * 0.52;
    const bridgeMidY = SHORTCUT.ay + (SHORTCUT.by - SHORTCUT.ay) * 0.52;
    const bridgeAng = Math.atan2(SHORTCUT.by - SHORTCUT.ay, SHORTCUT.bx - SHORTCUT.ax);
    const player = k[0];
    player.x = bridgeMidX; player.y = bridgeMidY;
    player.angle = bridgeAng;
    player.vx = Math.cos(bridgeAng) * 430; player.vy = Math.sin(bridgeAng) * 430;
    player.speed = 590;
    player.boostTime = 1.4;
    player.onBridge = true; player.onTrack = true;
    player.totalProgress = 2.06; player.lap = 3;
    player.progress = SHORTCUT.from + 60;
    player.sampleIndex = SHORTCUT.from + 60;
    player.item = 'kite';
    placeKart(k[1], SHORTCUT.to + 26, -34, 2.11, 405);       // leader just past bridge exit
    placeKart(k[2], SHORTCUT.from - 30, 30, 1.97, 60);       // spun in mud on the bridge
    k[2].x = player.x - Math.cos(bridgeAng) * 155 + 30;
    k[2].y = player.y - Math.sin(bridgeAng) * 155 - 26;
    k[2].spinTime = 0.8; k[2].angle = bridgeAng + 2.4;
    placeKart(k[3], SHORTCUT.from - 74, -42, 1.93, 380);
    placeKart(k[4], SHORTCUT.from - 118, 26, 1.89, 370);
    k[3].item = 'chili';
    placeKart(k[5], SHORTCUT.from - 162, -24, 1.85, 355);
    placeKart(k[6], SHORTCUT.from - 205, 40, 1.81, 345);
    placeKart(k[7], SHORTCUT.from - 248, -8, 1.77, 335);
    state.mudPuddles.push({ x: k[2].x - 24, y: k[2].y + 22, life: 12, owner: 0, armTimer: 0 });
    for (let i = 0; i < 20; i++) {
      spawnDust(state.particles, player.x - Math.cos(bridgeAng) * (40 + i * 9), player.y - Math.sin(bridgeAng) * (40 + i * 9),
        0, -18, i % 2 ? '#ff9a2e' : '#ffd93f', 1, 8, 1.2);
    }
    showBanner('BRIDGE SHORTCUT!', 99);
  } else if (kind === 'finish') {
    state.phase = 'results';
    state.raceTime = 141.8;
    const base = START_INDEX + 40;
    const order = [0, 1, 3, 2, 5, 4, 7, 6];
    order.forEach((slot, place) => {
      const kart = k[slot];
      placeKart(kart, base - place * 30, place % 2 ? 40 : -40, 3 - place * 0.012, 380 - place * 12);
      kart.finished = place < 5;
      kart.finishTime = 141.8 + place * 2.7;
      kart.lap = TOTAL_LAPS;
    });
    k[0].boostTime = 0.8;
    for (let i = 0; i < 70; i++) {
      spawnDust(state.particles, k[0].x + (rng() - 0.5) * 520, k[0].y - 40 - rng() * 240, 0, 60,
        ['#e63b2e', '#ffd93f', '#2277e6', '#1faa59', '#ff7ab6'][i % 5], 1, 6, 2.4);
    }
  }
  state.standings = rankKarts(state.karts);
  state.frozenShot = true;
}

// ---- frame ------------------------------------------------------------------

function draw() {
  const player = state.karts[0];
  if (state.phase === 'title') {
    // Whole circuit in frame: grid, gantry, volcano, every terrace.
    const zoom = Math.min(VIEW_W / WORLD_W, VIEW_H / WORLD_H) * 1.04;
    drawWorld(ctx, state, { x: WORLD_W / 2, y: WORLD_H / 2 + 26, zoom }, state.time, false);
    drawTitle(ctx, state.time);
    return;
  }
  const cam = cameraFor(player, 1.0);
  drawWorld(ctx, state, cam, state.time, state.phase !== 'results');
  if (state.phase === 'countdown') {
    drawRaceHud(ctx, state, state.time);
    drawCountdown(ctx, Math.max(0, state.countdown), state.time);
  } else if (state.phase === 'race' || state.phase === 'pause') {
    drawRaceHud(ctx, state, state.time);
    drawBanner(ctx, state.banner);
    if (state.phase === 'pause') drawPause(ctx, state.time);
  } else if (state.phase === 'results') {
    drawRaceHud(ctx, state, state.time, true);
    drawResults(ctx, state, state.time);
  }
}

let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = clamp((ts - lastTs) / 1000 || 0.016, 0, 0.05);
  lastTs = ts;
  state.time += dt;

  const click = input.takeClick();
  if (click) {
    initAudio();
    if (state.phase === 'title' && pointInRect(click, START_BUTTON)) { sfx.click(); startCountdown(); }
    else if (state.phase === 'results' && pointInRect(click, AGAIN_BUTTON)) { sfx.click(); startCountdown(); }
    else if (state.phase === 'race' && pointInRect(click, ITEM_BOX)) {
      const events = [];
      const banner = useItem(state.karts[0], state.karts, state.mudPuddles, events);
      handleEvents(events);
      if (banner) showBanner(banner, 1.8);
    }
  }
  if (input.wasPressed('enter') && (state.phase === 'title' || state.phase === 'results')) {
    initAudio(); startCountdown();
  }
  if (input.wasPressed('m')) {
    initAudio();
    showBanner(setMuted(!isMuted()) ? 'SOUND OFF' : 'SOUND ON', 1.2);
  }
  if (input.wasPressed('p') && (state.phase === 'race' || state.phase === 'pause')) {
    state.phase = state.phase === 'race' ? 'pause' : 'race';
    updateEngine(0, false);
  }
  if (input.wasPressed('r') && state.phase !== 'title') {
    initAudio();
    startCountdown();
  }
  if (input.wasPressed(' ') && state.phase === 'title') { initAudio(); startCountdown(); }

  if (!state.frozenShot) {
    if (state.phase === 'countdown') stepCountdown(dt);
    else if (state.phase === 'race') stepRace(dt);
    else if (state.phase === 'results') {
      state.resultsTimer += dt;
      // Field keeps cruising behind the podium card.
      const events = [];
      for (let i = 0; i < state.karts.length; i++) {
        const kart = state.karts[i];
        const controls = driveAi(kart, state.brains[i], state.karts, state.mudPuddles, dt, rng);
        driveKart(kart, { throttle: 0.6, steer: controls.steer, drift: false }, dt, true);
      }
      collideKarts(state.karts);
      updateParticles(state.particles, dt);
      updateEngine(0, false);
    } else {
      updateParticles(state.particles, dt);
      updateEngine(0, false);
    }
  } else {
    // Frozen screenshot scene: keep particles/banners alive, physics still.
    for (const p of state.particles) p.life = Math.max(p.life, 0.9);
  }

  draw();
  input.endFrame();
}

setupRace();
if (shot) stageShot(shot);
announce('Sawah Sprint, Terrace Kart Grand Prix. Press Enter or click Start Race.');
requestAnimationFrame(frame);
