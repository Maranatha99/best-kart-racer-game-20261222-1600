# Sawah Sprint — Terrace Kart Grand Prix

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Maranatha99/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Maranatha99/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

A bright-daylight kart racer on Indonesian rice terraces. Eight karts, three
laps, one bamboo bridge you probably should not take — but will.

![Cover](screenshots/1-cover.jpg)

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and visit
http://localhost:8080). Click **START RACE** or press Enter.

| Control | Action |
| --- | --- |
| WASD / Arrow keys | Drive, brake, reverse |
| Shift + steer | Drift — release after the meter fills for a mini-turbo |
| Space / E / click item box | Use item |
| P | Pause |
| R | Restart race |
| M | Mute |

## The race

- **8 karts on the grid** — you plus seven named rivals (Sari, Bayu, Dewi,
  Agus, Rina, Joko, Putri), each with their own colour, racing line and nerve.
- **3 laps** around a packed-earth circuit through emerald and gold terraced
  paddies, irrigation canals, palm trees, scarecrows and a smoking volcano.
- **Bamboo-bridge shortcut** cuts the bottom-left hairpin: much faster, half
  as wide, water on both sides.
- **Woven besek baskets** hold items, weighted for comebacks — leaders get
  defence, tail-enders get race-changers:
  - **Chili boost** — flame boost down the straight.
  - **Coconut shield** — bubble that eats one hit.
  - **Mud puddle** — dropped behind you; one slip, one spin.
  - **Kite gust** — spins the kart ahead of you.
- **Feel**: drift with intent and a charged mini-turbo, blue boost pads,
  paddy-mud slowdown off track, soft kart-kart bumps, dust, skid marks, and
  every hit spins exactly once.
- **HUD**: lap counter, position, race timer, live standings, minimap with
  the shortcut marked, speedometer, drift meter and item box.
- Countdown start, finish-line results with trophy and full standings, race
  again. All art is drawn in code; all sound is synthesized with WebAudio.
  No network, no external assets, no build step.

## Source layout

| File | Job |
| --- | --- |
| `game/src/config.js` | Tuning numbers, racer roster, seeded RNG |
| `game/src/track.js` | Circuit geometry, bridge shortcut, terrace scenery |
| `game/src/karts.js` | Kart physics (grip, drift, spin) and kart drawing |
| `game/src/items.js` | Baskets, four items, comeback weighting, boost pads |
| `game/src/ai.js` | Rival drivers: racing lines, braking, item timing |
| `game/src/render.js` | Camera, gantry and bunting, particles, skid marks |
| `game/src/hud.js` | Title, countdown, race HUD, minimap, results podium |
| `game/src/input.js` | Keyboard and mouse |
| `game/src/audio.js` | Synthesized engine and effects |
| `game/src/main.js` | Race state machine and screenshot staging |
| `main.ts` | Hands the game in: copies `game/` + `screenshots/`, writes the dossier |
| `serve.ts` | Local static server for `game/` |

Screenshot scenes are reproducible: `?shot=cover|race|items|finish&seed=1`.

## License

MIT — see `LICENSE`.
