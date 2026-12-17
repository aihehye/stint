# Pitwall

Run `npm ci`, then `npm run dev` and open http://localhost:5175. The included Silverstone start and Miami safety-car sequence work without OpenF1 connectivity. The selector also loads published OpenF1 sessions. Scheduled sessions have no replay until telemetry exists. A live feed requires OpenF1 access and a completed timed lap. The viewer buffers nine seconds. The optional bearer token stays in memory.

- Keys 1–6 switch cameras. Space toggles playback. C hides the HUD. The speaker enables recorded motor, air and pneumatic effects. RPM, road speed, camera distance and pit progress drive the mix.
- Select a driver in the tower or on the track. Click the name for radio and detailed telemetry. Tyres opens a close-up and the strategy comparison.
- Choose Miami in the archive and click Norris pit stop for service. Pit lane times come from OpenF1. Missing stationary times are inferred from zero-speed samples, with a 2.6-second fallback. The service window drives the simulated speed and RPM in the pit lane.
- The race line comes from a recorded lap on the horizontal plane. Track widths, buildings, scenery, grid, pit routes, pack separation, livery details and safety car poses are reconstructed. Safety car deployment comes from race control. VSC has no physical car.

## Checks and asset generation

Run `npm run build`, `node scripts/check.mjs` and `node scripts/polling.mjs`. The last test uses recorded data, no live credentials. Regenerate GLBs with `blender -b -P scripts/blender/build.py`. Refresh the local packs with Python 3.11+ and requests using `python scripts/archive.py` and `python scripts/miami.py`.

## Demo capture

The X cut runs 32 seconds at 30 fps. It uses recorded session data and an edited broadcast overlay. The session transition condenses the archive selection and network wait.

1. Start the dev server and run `python scripts/frames.py` from the project root. The receiver only accepts frames from http://localhost:5175.
2. Open http://localhost:5175/?capture in a 1280 ? 720 viewport. Pause Silverstone and run the first two lines in the console. Change sessions in the app and pause each before its capture call.

```js
const { capture } = await import('/scripts/shots.js')
await capture(window.renderDemo, 0, 0)
// Choose the cached Miami replay.
await capture(window.renderDemo, 516, 1)
// Select 2024, Italian Grand Prix, Race. Wait for Monza to load.
await capture(window.renderDemo, 768, 2)
```

3. Reload to resume regular rendering. Stop the receiver with Ctrl+C. Run `python scripts/audit.py` to check 960 poses per driver, projected clearances, oriented footprints, lateral movement, Safety Car proximity and stationary service speed.
4. The checked-in WAV and browser layers can be used directly. To remix, install NumPy, SciPy, SoundFile and FFmpeg, then run `python scripts/sound.py`. The local Mixkit recordings are in the ignored `exports/frames/source/` cache. The source filenames and cue timings are listed in [cues.json](exports/cues.json). The sound is edited stock car, motorcycle, ATV, air and tool audio. It is independent of OpenF1 radio.
5. Run `python scripts/export.py` with Pillow, Arial and FFmpeg. Review `exports/frames/cut2/new.mp4` before replacing `exports/f1-pitwall-x-demo.mp4`. All intermediate images and telemetry stay under the ignored frame directory.
