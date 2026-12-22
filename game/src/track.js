// track.js — the Sawah Sprint circuit: centreline geometry, the bamboo-bridge
// shortcut, progress/lap measurement, and the pre-rendered terrace scenery
// (paddies, canals, palms, scarecrows, volcano) drawn once to an offscreen canvas.

import { WORLD_W, WORLD_H, TRACK_HALF_WIDTH, SHORTCUT_HALF_WIDTH, makeRng, clamp } from './config.js';

// Control points of the closed circuit, clockwise from the start straight.
const CONTROL = [
  [430, 1280], [900, 1330], [1460, 1330], [1910, 1240], [2150, 970],
  [2110, 630], [1860, 375], [1460, 295], [1090, 435], [825, 295],
  [520, 340], [330, 620], [380, 945], [625, 1090],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense centreline samples with tangents; index space is the race-progress space.
export const SAMPLES = [];
(function buildSamples() {
  const n = CONTROL.length, per = 60;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / per);
      SAMPLES.push({ x, y, tx: 0, ty: 0, len: 0 });
    }
  }
  let total = 0;
  for (let i = 0; i < SAMPLES.length; i++) {
    const a = SAMPLES[i], b = SAMPLES[(i + 1) % SAMPLES.length];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    a.tx = dx / d; a.ty = dy / d; a.len = total; total += d;
  }
  SAMPLES.totalLength = total;
})();

export const SAMPLE_COUNT = SAMPLES.length;
// Start/finish sits on the bottom straight, a little past control point 0.
export const START_INDEX = 112;

// The shortcut: a bamboo bridge chord cutting the bottom-left hairpin,
// from the descent (near control 12) to the start straight (near control 1).
export const SHORTCUT = (() => {
  const from = nearestSampleIndex(415, 1010);
  const to = nearestSampleIndex(800, 1315);
  const a = SAMPLES[from], b = SAMPLES[to];
  return { from, to, ax: a.x, ay: a.y, bx: b.x, by: b.y };
})();

export function nearestSampleIndex(x, y) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const dx = SAMPLES[i].x - x, dy = SAMPLES[i].y - y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const cx = ax + dx * t, cy = ay + dy * t;
  return { dist: Math.hypot(px - cx, py - cy), t };
}

// Where is a kart relative to the circuit? Searches a window around its last
// known sample (cheap and stable), checks the bridge, and reports whether it
// is on the racing surface plus its fractional progress index.
export function locateOnTrack(x, y, hintIndex) {
  let best = hintIndex, bestD = Infinity;
  for (let off = -70; off <= 70; off++) {
    const i = (hintIndex + off + SAMPLE_COUNT) % SAMPLE_COUNT;
    const dx = SAMPLES[i].x - x, dy = SAMPLES[i].y - y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const bridge = distToSegment(x, y, SHORTCUT.ax, SHORTCUT.ay, SHORTCUT.bx, SHORTCUT.by);
  const onBridge = bridge.dist <= SHORTCUT_HALF_WIDTH;
  const onTrack = Math.sqrt(bestD) <= TRACK_HALF_WIDTH || onBridge;
  let progress = best;
  if (onBridge) {
    // Map bridge position into centreline index space so laps still count.
    let span = SHORTCUT.to - SHORTCUT.from;
    if (span < 0) span += SAMPLE_COUNT;
    progress = (SHORTCUT.from + bridge.t * span) % SAMPLE_COUNT;
  }
  return { index: best, progress, onTrack, onBridge, centreDist: Math.sqrt(bestD) };
}

export function pointAt(indexFloat, lateral = 0) {
  const i = ((Math.floor(indexFloat) % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  const s = SAMPLES[i];
  return { x: s.x - s.ty * lateral, y: s.y + s.tx * lateral, tx: s.tx, ty: s.ty };
}

// Grid slots: two columns behind the start line, pole position front-left.
export function gridSlot(slot) {
  const row = Math.floor(slot / 2), col = slot % 2;
  const back = 34 + row * 62;
  const idx = START_INDEX - back / (SAMPLES.totalLength / SAMPLE_COUNT);
  const p = pointAt(idx, col === 0 ? -46 : 46);
  return { x: p.x, y: p.y, angle: Math.atan2(p.ty, p.tx), index: ((Math.round(idx) % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT };
}

// ---- scenery pre-render ----------------------------------------------------

const PADDY_GREENS = ['#57b93c', '#6cc74a', '#84d65c', '#43a832', '#9ade6e', '#c9d94e', '#e3c94f'];

function drawTerraces(ctx, rng) {
  ctx.fillStyle = '#4da637';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // Contour terrace bands: nested rounded blobs in shifting greens and golds.
  for (let band = 0; band < 90; band++) {
    const cx = rng() * WORLD_W, cy = rng() * WORLD_H;
    const rx = 130 + rng() * 330, ry = rx * (0.42 + rng() * 0.3);
    const rot = rng() * Math.PI;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rot);
    for (let ring = 4; ring >= 1; ring--) {
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * ring / 4, ry * ring / 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = PADDY_GREENS[Math.floor(rng() * PADDY_GREENS.length)];
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,94,32,0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // Rice-row hatching inside the band.
    ctx.strokeStyle = 'rgba(255,255,220,0.16)';
    ctx.lineWidth = 2;
    for (let r = -ry; r < ry; r += 13) {
      ctx.beginPath(); ctx.moveTo(-rx, r); ctx.lineTo(rx, r); ctx.stroke();
    }
    ctx.restore();
  }
  // Flooded mirror paddies catching the sky.
  for (let i = 0; i < 26; i++) {
    const cx = rng() * WORLD_W, cy = rng() * WORLD_H;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 60 + rng() * 130, 26 + rng() * 55, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(150,215,245,0.75)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,130,60,0.8)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
}

function drawCanals(ctx) {
  const canals = [
    [[0, 1180], [420, 1120], [760, 1210], [1180, 1150], [1620, 1230], [2050, 1140], [2400, 1200]],
    [[240, 0], [330, 420], [250, 820], [420, 1180], [360, 1600]],
    [[1500, 0], [1420, 360], [1560, 720], [1460, 1150], [1540, 1600]],
    [[0, 520], [520, 470], [1050, 560], [1600, 480], [2400, 560]],
  ];
  for (const line of canals) {
    for (const [w, style] of [[34, '#2e7d4f'], [26, '#3fa9d9'], [12, '#8fd8f2']]) {
      ctx.beginPath();
      ctx.moveTo(line[0][0], line[0][1]);
      for (let i = 1; i < line.length - 1; i++) {
        const mx = (line[i][0] + line[i + 1][0]) / 2, my = (line[i][1] + line[i + 1][1]) / 2;
        ctx.quadraticCurveTo(line[i][0], line[i][1], mx, my);
      }
      ctx.strokeStyle = style; ctx.lineWidth = w;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
}

function strokeCentreline(ctx, width, style, dash) {
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 2) {
    const s = SAMPLES[i % SAMPLE_COUNT];
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  }
  ctx.closePath();
  ctx.strokeStyle = style; ctx.lineWidth = width;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash(dash || []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawCircuit(ctx) {
  // Shoulder, kerbs, then the packed-earth racing surface.
  strokeCentreline(ctx, TRACK_HALF_WIDTH * 2 + 34, '#7a5a33');
  strokeCentreline(ctx, TRACK_HALF_WIDTH * 2 + 18, '#f4f1e6');
  // Red/white kerb dashes peeking out from under the surface edge.
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 2) {
    const s = SAMPLES[i % SAMPLE_COUNT];
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  }
  ctx.closePath();
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 18;
  ctx.strokeStyle = '#d93a2b';
  ctx.setLineDash([46, 46]);
  ctx.stroke();
  ctx.restore();
  strokeCentreline(ctx, TRACK_HALF_WIDTH * 2, '#c99a5b');
  strokeCentreline(ctx, TRACK_HALF_WIDTH * 2 - 26, '#d4a968');
  // Wheel-worn racing line: darker twin arcs through the middle.
  strokeCentreline(ctx, 120, 'rgba(122,84,44,0.20)');
  strokeCentreline(ctx, 4, 'rgba(255,250,230,0.75)', [30, 34]);
  // Start/finish checker band across the straight.
  const s = SAMPLES[START_INDEX];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const cell = 26;
  for (let row = 0; row < 2; row++) {
    for (let col = -4; col < 4; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#16181d' : '#ffffff';
      ctx.fillRect(row * cell - cell, col * cell, cell, cell);
    }
  }
  ctx.restore();
}

function drawBridge(ctx) {
  const { ax, ay, bx, by } = SHORTCUT;
  const ang = Math.atan2(by - ay, bx - ax);
  const len = Math.hypot(bx - ax, by - ay);
  ctx.save();
  ctx.translate(ax, ay); ctx.rotate(ang);
  // Canal water under the bridge so the shortcut reads as a crossing.
  ctx.fillStyle = '#3fa9d9';
  ctx.fillRect(-30, -SHORTCUT_HALF_WIDTH - 46, len + 60, (SHORTCUT_HALF_WIDTH + 46) * 2);
  ctx.fillStyle = 'rgba(143,216,242,0.8)';
  for (let x = 0; x < len; x += 90) ctx.fillRect(x, -SHORTCUT_HALF_WIDTH - 30, 44, 8);
  // Bamboo deck planks.
  ctx.fillStyle = '#c8a24d';
  ctx.fillRect(0, -SHORTCUT_HALF_WIDTH, len, SHORTCUT_HALF_WIDTH * 2);
  for (let x = 0; x < len; x += 26) {
    ctx.fillStyle = (x / 26) % 2 ? '#b8903c' : '#d9b45e';
    ctx.fillRect(x, -SHORTCUT_HALF_WIDTH, 22, SHORTCUT_HALF_WIDTH * 2);
  }
  // Rails with posts.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#8a6a2f';
    ctx.fillRect(0, side * SHORTCUT_HALF_WIDTH - 5, len, 10);
    for (let x = 12; x < len; x += 74) {
      ctx.beginPath();
      ctx.arc(x, side * SHORTCUT_HALF_WIDTH, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#6e5322'; ctx.fill();
      ctx.beginPath();
      ctx.arc(x, side * SHORTCUT_HALF_WIDTH, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#d9b45e'; ctx.fill();
    }
  }
  // Painted arrows: this way is faster.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let x = 90; x < len - 40; x += 150) {
    ctx.beginPath();
    ctx.moveTo(x, -20); ctx.lineTo(x + 34, 0); ctx.lineTo(x, 20); ctx.lineTo(x + 12, 0);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Signpost at the bridge mouth.
  ctx.save();
  ctx.translate(ax - 66, ay - 84);
  ctx.fillStyle = '#6e4a22'; ctx.fillRect(-5, 0, 10, 64);
  ctx.fillStyle = '#fff3cf';
  ctx.strokeStyle = '#6e4a22'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(-86, -46, 172, 50, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8a2b12';
  ctx.font = '900 27px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('SHORTCUT!', 0, -20);
  ctx.restore();
}

function drawPalm(ctx, x, y, scale, rng) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(30,60,25,0.35)';
  ctx.beginPath(); ctx.ellipse(16, 14, 46, 20, 0.5, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng() * 0.3;
    ctx.save(); ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(34, -13, 66, 4);
    ctx.quadraticCurveTo(34, 7, 0, 6);
    ctx.fillStyle = i % 2 ? '#2e8f3e' : '#3cab4c';
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#7a5a33'; ctx.fill();
  ctx.fillStyle = '#a87f45';
  for (const [dx, dy] of [[-7, 5], [7, 6], [0, -7]]) {
    ctx.beginPath(); ctx.arc(dx, dy, 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawScarecrow(ctx, x, y, rng) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate((rng() - 0.5) * 0.3);
  ctx.fillStyle = 'rgba(30,60,25,0.3)';
  ctx.beginPath(); ctx.ellipse(10, 26, 30, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6e4a22'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 34); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-30, 4); ctx.lineTo(30, -2); ctx.stroke();
  // Straw shirt and conical hat.
  ctx.fillStyle = '#e8c766';
  ctx.beginPath();
  ctx.moveTo(-17, 0); ctx.lineTo(17, 0); ctx.lineTo(12, 30); ctx.lineTo(-12, 30);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c0392b'; ctx.fillRect(-17, 8, 34, 8);
  ctx.beginPath(); ctx.arc(0, -14, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#f2d492'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-24, -18); ctx.lineTo(24, -18); ctx.lineTo(0, -38);
  ctx.closePath(); ctx.fillStyle = '#d9b45e'; ctx.fill();
  ctx.strokeStyle = '#a87f2e'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

function drawVolcano(ctx) {
  // Top-down volcano cone in the far north-east corner, smoking gently.
  const x = 2270, y = 125;
  for (let r = 148; r > 30; r -= 24) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = r > 105 ? '#5d8a4a' : r > 65 ? '#7d7466' : '#94897a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,50,40,0.35)'; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2);
  ctx.fillStyle = '#4a3f36'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2);
  ctx.fillStyle = '#ff7a2e'; ctx.fill();
  ctx.beginPath(); ctx.arc(x - 4, y - 3, 9, 0, Math.PI * 2);
  ctx.fillStyle = '#ffc53f'; ctx.fill();
}

function drawHut(ctx, x, y, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(30,60,25,0.3)';
  ctx.fillRect(-44, -26, 96, 62);
  ctx.fillStyle = '#a87f45'; ctx.fillRect(-48, -34, 96, 68);
  ctx.fillStyle = '#8a6a2f';
  for (let i = -44; i < 48; i += 12) ctx.fillRect(i, -34, 5, 68);
  ctx.fillStyle = '#6e4a22'; ctx.fillRect(-48, -6, 96, 12);
  ctx.restore();
}

let sceneryCanvas = null;
export function buildScenery() {
  if (sceneryCanvas) return sceneryCanvas;
  const rng = makeRng(20261222);
  const c = document.createElement('canvas');
  c.width = WORLD_W; c.height = WORLD_H;
  const ctx = c.getContext('2d');
  drawTerraces(ctx, rng);
  drawCanals(ctx);
  drawVolcano(ctx);
  drawCircuit(ctx);
  drawBridge(ctx);
  // Decorations kept clear of the racing surface.
  let placed = 0, guard = 0;
  while (placed < 64 && guard++ < 900) {
    const x = 60 + rng() * (WORLD_W - 120), y = 60 + rng() * (WORLD_H - 120);
    const near = locateOnTrack(x, y, nearestSampleIndex(x, y));
    const bridgeD = distToSegment(x, y, SHORTCUT.ax, SHORTCUT.ay, SHORTCUT.bx, SHORTCUT.by).dist;
    if (near.centreDist < TRACK_HALF_WIDTH + 78 || bridgeD < SHORTCUT_HALF_WIDTH + 70) continue;
    const kind = rng();
    if (kind < 0.55) drawPalm(ctx, x, y, 0.8 + rng() * 0.7, rng);
    else if (kind < 0.82) drawScarecrow(ctx, x, y, rng);
    else drawHut(ctx, x, y, rng() * Math.PI);
    placed++;
  }
  sceneryCanvas = c;
  return c;
}

// Boost pads sit on the racing line at these centreline fractions.
export const BOOST_PADS = [0.16, 0.47, 0.78].map((f) => Math.floor(f * SAMPLE_COUNT));
// Woven item baskets: pairs across the track so every line can grab one.
export const BASKET_SPOTS = [];
for (const f of [0.07, 0.24, 0.38, 0.55, 0.69, 0.88]) {
  const idx = Math.floor(f * SAMPLE_COUNT);
  BASKET_SPOTS.push({ index: idx, lateral: -52 });
  BASKET_SPOTS.push({ index: idx, lateral: 52 });
}
