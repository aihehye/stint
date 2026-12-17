import type { CameraMode, DriverRaceState } from '../types/f1';

// Recorded layers, crossfaded into seamless loops by scripts/sound.py.
export function raceSound(warn: (message: string) => void) {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  const engine = ctx.createBiquadFilter();
  engine.type = 'lowpass';
  engine.Q.value = -3;
  engine.connect(master);
  const load = async (name: string) => {
    const res = await fetch('/audio/' + name + '.wav');
    if (!res.ok) throw Error(name);
    return ctx.decodeAudioData(await res.arrayBuffer());
  };
  function layer(name: string, target: AudioNode) {
    const source = ctx.createBufferSource(),
      gain = ctx.createGain();
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(target);
    const ready = load(name).then((data) => {
      if (ctx.state === 'closed') return;
      source.buffer = data;
      source.start();
    });
    return { gain: gain.gain, rate: source.playbackRate, ready };
  }
  const power = layer('power', engine),
    air = layer('air', master);
  let gun: AudioBuffer | undefined;
  Promise.all([ctx.resume(), power.ready, air.ready, load('tools').then((v) => (gun = v))]).catch(() => {
    if (ctx.state !== 'closed') warn('Race audio unavailable. Toggle sound to retry.');
  });
  let previous = 0,
    last = 0,
    priorPhase = 0,
    priorDriver = -1;
  return {
    close: () => void ctx.close(),
    update(d: DriverRaceState, playing: boolean, mode: CameraMode, distance: number) {
      if (ctx.state === 'closed') return;
      const at = ctx.currentTime;
      const ramp = (param: AudioParam, value: number, lag = 0.055) => param.setTargetAtTime(value, at, lag);
      const { rpm, speedKph, throttle } = d.telemetry;
      const speed = Math.min(1, speedKph / 330);
      const trackside = mode === 'CORNER_CAM';
      const velocity =
        trackside && at > last && at - last < 0.2 && Math.abs(previous - distance) < 8
          ? Math.min(86, Math.max(-86, (previous - distance) / (at - last)))
          : 0;
      previous = distance;
      last = at;
      const perspective =
        mode === 'TOP_DOWN'
          ? 0
          : mode === 'TYRES'
            ? 0.24
            : mode === 'ORBIT'
              ? 0.4
              : mode === 'ONBOARD'
                ? 0.84
                : 1;
      const range = Math.min(1, 11 / Math.max(1, distance));
      ramp(master.gain, playing ? 0.72 * perspective * range : 0, 0.035);
      ramp(engine.frequency, mode === 'ONBOARD' ? 570 : 410 + 660 * range);
      ramp(power.rate, ((0.51 + Math.min(1, rpm / 13000) * 0.64) * 343) / (343 - velocity));
      ramp(power.gain, 0.29 + throttle * 0.0024);
      ramp(air.rate, 0.62 + 0.53 * speed);
      ramp(air.gain, (0.03 + speed * speed * 0.38) * (trackside ? 1.55 : 1));
      const p = d.pit?.progress ?? 0;
      if (gun && playing && d.driverNumber === priorDriver && p - priorPhase < 0.45) {
        for (const trigger of [0.12, 0.69])
          if (priorPhase < trigger && p >= trigger) {
            const burst = ctx.createBufferSource();
            burst.buffer = gun;
            burst.playbackRate.value = trigger < 0.5 ? 0.94 : 1.09;
            burst.connect(master);
            burst.start();
          }
      }
      priorDriver = d.driverNumber;
      priorPhase = p;
    },
  };
}
