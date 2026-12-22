// audio.js — all sound is synthesized with WebAudio: engine hum, countdown
// beeps, pickup chime, boost whoosh, spin wobble, shield bubble, fanfare.
// No audio files, no network. Starts on first user gesture (browser rule).

let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  // Two detuned saws through a lowpass make a puttering kart engine.
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 70;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 620;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter).connect(engineGain).connect(master);
  engineOsc.start();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

// Engine pitch follows player speed; silent on menus.
export function updateEngine(speedRatio, racing) {
  if (!ctx || !engineOsc) return;
  const target = racing ? 65 + speedRatio * 175 : 0;
  engineOsc.frequency.setTargetAtTime(Math.max(40, target), ctx.currentTime, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.055 : 0, ctx.currentTime, 0.09);
}

function tone(freq, dur, type, vol, slideTo, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, filterFreq, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  countBeep() { tone(440, 0.16, 'square', 0.16); },
  goBeep() { tone(880, 0.5, 'square', 0.2); tone(1320, 0.5, 'sine', 0.12); },
  pickup() { tone(760, 0.1, 'sine', 0.18); tone(1140, 0.16, 'sine', 0.18, null, 0.07); },
  boost() { noiseBurst(0.55, 0.32, 900); tone(220, 0.5, 'sawtooth', 0.1, 660); },
  pad() { noiseBurst(0.4, 0.26, 1400); tone(330, 0.4, 'sine', 0.14, 990); },
  shield() { tone(520, 0.35, 'sine', 0.16, 1040); },
  blocked() { tone(980, 0.18, 'triangle', 0.2, 620); },
  mudDrop() { tone(180, 0.22, 'sine', 0.2, 70); noiseBurst(0.18, 0.14, 420); },
  spin() { tone(700, 0.7, 'square', 0.12, 140); noiseBurst(0.4, 0.16, 600); },
  kite() { noiseBurst(0.7, 0.3, 1800); tone(500, 0.6, 'sine', 0.1, 1200); },
  bump() { tone(120, 0.12, 'sine', 0.22, 60); },
  lap() { tone(660, 0.14, 'square', 0.14); tone(880, 0.22, 'square', 0.14, null, 0.12); },
  finalLap() { tone(660, 0.14, 'square', 0.16); tone(880, 0.14, 'square', 0.16, null, 0.13); tone(1174, 0.3, 'square', 0.16, null, 0.26); },
  fanfare() {
    const notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach((n, i) => tone(n, 0.34, 'triangle', 0.22, null, i * 0.16));
    noiseBurst(0.8, 0.08, 3200, 0.5);
  },
  click() { tone(700, 0.07, 'square', 0.1); },
};
