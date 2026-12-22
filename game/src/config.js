// config.js — every tuning number for Sawah Sprint in one place:
// canvas size, world size, kart physics, race length and the racer roster.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 2400;
export const WORLD_H = 1600;

export const TOTAL_LAPS = 3;
export const TRACK_HALF_WIDTH = 104;      // drivable half-width of the dirt circuit
export const SHORTCUT_HALF_WIDTH = 58;    // the bamboo bridge is narrower: faster, riskier

export const KART = {
  radius: 24,
  accel: 305,            // px/s^2 along the nose
  brake: 460,
  reverseMax: 130,
  topSpeed: 362,         // px/s on the racing surface
  offTrackTop: 165,      // paddy mud drags hard
  boostTop: 525,
  grip: 7.5,             // lateral velocity kill rate, normal driving
  driftGrip: 1.6,        // lateral kill rate while drifting (the kart slides)
  steerRate: 2.55,       // rad/s at full lock and speed
  drag: 0.55,            // rolling resistance
  driftChargeTime: 0.85, // seconds of drift to earn the mini-turbo
  miniTurboTime: 0.9,
  padBoostTime: 1.15,
  spinTime: 1.25,        // one hit = one spin, exactly this long
};

export const ITEM_KINDS = ['chili', 'coconut', 'mud', 'kite'];

export const ITEM_INFO = {
  chili:   { label: 'CHILI BOOST',  hint: 'Space: flame boost' },
  coconut: { label: 'COCONUT SHIELD', hint: 'Space: bubble shield' },
  mud:     { label: 'MUD PUDDLE',   hint: 'Space: drop behind you' },
  kite:    { label: 'KITE GUST',    hint: 'Space: spin the kart ahead' },
};

// Eight racers, eight unmistakable colours. Index 0 is the player.
export const RACERS = [
  { name: 'YOU',    body: '#e63b2e', trim: '#ffd23f', skill: 1.0 },
  { name: 'SARI',   body: '#ff7ab6', trim: '#ffffff', skill: 0.985 },
  { name: 'BAYU',   body: '#2277e6', trim: '#bfe3ff', skill: 0.975 },
  { name: 'DEWI',   body: '#8b46c7', trim: '#ffd23f', skill: 0.965 },
  { name: 'AGUS',   body: '#1faa59', trim: '#ffffff', skill: 0.955 },
  { name: 'RINA',   body: '#ff8c1a', trim: '#5b2d0e', skill: 0.945 },
  { name: 'JOKO',   body: '#12b5b0', trim: '#083b3a', skill: 0.935 },
  { name: 'PUTRI',  body: '#f2f2f2', trim: '#e63b2e', skill: 0.925 },
];

// Deterministic RNG so ?seed= screenshots and replays are reproducible.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function formatTime(seconds) {
  if (!isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}
