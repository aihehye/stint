import { useEffect, useMemo, useRef, useState } from 'react';
import { raceSound } from './services/raceSound';
import { Volume2, VolumeX, ChevronDown, Maximize, Minimize, SunMoon, Activity, Radio } from 'lucide-react';
import { MIAMI, loadRace, type Race, type Session } from './services/openF1Service';
import { F1Viewport3D } from './components/F1Viewport3D';
import DriverDetailCard from './components/DriverDetailCard';
import SessionBrowser from './components/TopControlBar';
import CircuitAnalysisPanel from './components/CircuitAnalysisPanel';
import PlaybackBar from './components/PlaybackBar';
import { FLAG_META, TYRE_COLORS, type AnalysisOverlays, type CameraMode } from './types/f1';

const cameras: Record<CameraMode, string> = {
  ORBIT: 'Heli',
  CORNER_CAM: 'Trackside',
  FOLLOW_CAR: 'Chase',
  ONBOARD: 'T-Cam',
  TOP_DOWN: 'Map',
  TYRES: 'Tyres',
};
export default function App() {
  const [race, setRace] = useState<Race>(),
    [browser, open] = useState(false),
    [busy, loading] = useState('Loading Silverstone'),
    [error, warn] = useState('');
  const request = useRef(0);
  async function choose(s?: Session) {
    const id = ++request.current;
    open(false);
    warn('');
    loading(
      s && s !== MIAMI
        ? 'Fetching ' + s.meeting_name + ' · ' + s.session_name
        : s === MIAMI
          ? 'Loading Miami'
          : 'Loading Silverstone',
    );
    try {
      const r = await loadRace(s);
      if (request.current === id) setRace(r);
    } catch (e) {
      if (request.current === id) warn((e as Error).message);
    } finally {
      if (request.current === id) loading('');
    }
  }
  useEffect(() => {
    void choose();
  }, []);
  return (
    <>
      {race && (
        <Feed
          key={race.meta.session_key + String(race.offline)}
          race={race}
          browse={() => open(true)}
          warn={warn}
        />
      )}
      {browser && <SessionBrowser close={() => open(false)} choose={choose} />}
      {busy && (
        <div className="notice">
          {busy}…{' '}
          {race && (
            <button
              onClick={() => {
                request.current++;
                loading('');
              }}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      {error && (
        <button className="notice" onClick={() => warn('')}>
          {error} ×
        </button>
      )}
    </>
  );
}
function Feed({ race, browse, warn }: { race: Race; browse: () => void; warn: (s: string) => void }) {
  const { drivers, circuit } = race;
  const [snap, sync] = useState(() => race.snapshot(race.initial));
  const frame = useRef(snap),
    time = useRef(race.initial);
  const [mode, camera] = useState<CameraMode>('FOLLOW_CAR'),
    [selected, select] = useState(
      race.offline ? 4 : snap.drivers[0]?.driverNumber || drivers[0].driverNumber,
    );
  const [cinema, hide] = useState(false),
    [tower, expand] = useState(true),
    [twilight, dusk] = useState(false);
  const [playing, play] = useState(true),
    [speed, rate] = useState(1),
    [edge, follow] = useState(race.live);
  const [buffering, buffer] = useState(false),
    [panel, show] = useState(false),
    [revision, revise] = useState(0);
  const [overlays, overlay] = useState<AnalysisOverlays>({
    showSpeedHeatmap: false,
    showBrakingZones: false,
    showDrsZones: false,
    showCornerMarkers: false,
    showRacingLineComparison: false,
    compareDriverA: drivers[0].driverNumber,
    compareDriverB: drivers[1]?.driverNumber ?? null,
  });
  const comparison = useMemo(
    () =>
      panel && overlays.compareDriverA && overlays.compareDriverB
        ? race.compare(overlays.compareDriverA, overlays.compareDriverB, snap.currentLap)
        : null,
    [overlays, panel, snap.currentLap, race, revision],
  );
  const laps = useMemo(() => race.lapTimes(), [race, revision]),
    events = useMemo(() => race.moments(), [race, revision]);
  const clips = useMemo(
    () => race.radio().filter((r) => r.driverNumber === selected),
    [race, revision, selected],
  );
  const [sound, setSound] = useState<ReturnType<typeof raceSound>>();
  const [strategy, setStrategy] = useState(false);
  useEffect(() => () => sound?.close(), [sound]);
  const [details, detail] = useState(false);
  const [audio, setAudio] = useState<HTMLAudioElement>();
  useEffect(() => () => audio?.pause(), [audio]);
  const sequence = useRef(0),
    waiting = useRef(false);
  function update(t: number) {
    time.current = t;
    frame.current = race.snapshot(t);
    sync(frame.current);
  }
  async function seek(sec: number) {
    const id = ++sequence.current;
    follow(false);
    waiting.current = true;
    const t = Math.max(0, Math.min(sec, race.duration()));
    if (!race.offline) buffer(true);
    try {
      if (!race.offline) await new Promise((r) => setTimeout(r, 160));
      if (sequence.current !== id) return;
      await race.buffer(t);
      if (sequence.current === id) {
        update(t);
        revise((v) => v + 1);
      }
    } catch (e) {
      warn((e as Error).message);
      play(false);
    } finally {
      if (sequence.current === id) {
        waiting.current = false;
        buffer(false);
      }
    }
  }
  useEffect(() => {
    if (!race.live) return;
    let stopped = false,
      n = 0;
    async function tick() {
      if (stopped || Date.now() > Date.parse(race.meta.date_end) + 9000) return;
      try {
        const refresh = ++n % 4 === 0;
        await race.poll(refresh);
        if (refresh) revise((v) => v + 1);
      } catch (e) {
        warn((e as Error).message);
        follow(false);
        play(false);
        return;
      }
      setTimeout(tick, 3800);
    }
    void tick();
    return () => {
      stopped = true;
    };
  }, [race]);
  useEffect(() => {
    let last = performance.now(),
      hud = 0,
      id = 0,
      prefetch = -1;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      const dt = Math.min(0.3, (now - last) / 1000);
      last = now;
      if (waiting.current || !playing) return;
      let t = edge ? race.duration() : time.current + speed * dt;
      if (t > race.duration()) {
        if (race.live) {
          follow(true);
          return;
        }
        t = 0;
      }
      if (!race.offline && !edge) {
        const bucket = Math.floor(t / 120);
        if (t % 120 > 80 && prefetch !== bucket && race.duration() > (bucket + 1) * 120) {
          prefetch = bucket;
          void race.buffer((bucket + 1) * 120).catch(() => {});
        }
        if (bucket !== Math.floor(time.current / 120)) {
          void seek(t);
          return;
        }
      }
      time.current = t;
      frame.current = race.snapshot(t);
      if (now - hud > 70) {
        sync(frame.current);
        hud = now;
      }
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, speed, edge, race]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (/INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        follow(false);
        play((p) => !p);
      }
      const view = (Object.keys(cameras) as CameraMode[])[+e.key - 1];
      if (view) camera(view);
      if (e.key === 'c' || e.key === 'C') hide((v) => !v);
      if (e.key === 'Escape') {
        hide(false);
        show(false);
        detail(false);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const info = (n: number) => drivers.find((d) => d.driverNumber === n)!;
  const focus = snap.drivers.find((d) => d.driverNumber === selected) || snap.drivers[0];
  const driver = focus && info(focus.driverNumber),
    car = focus?.telemetry;
  const flag = FLAG_META[snap.flag];
  return (
    <>
      <F1Viewport3D
        {...{ race, frame, mode, selected, overlays, comparison, twilight, select }}
        sound={sound}
        audible={playing && !buffering}
        error={warn}
      />
      <button
        className={'cinema ' + (cinema ? 'quiet' : '')}
        title="Cinema mode (C)"
        aria-label="Cinema mode"
        onClick={() => hide(!cinema)}
      >
        {cinema ? <Minimize size={17} /> : <Maximize size={17} />}
      </button>
      {!cinema && (
        <>
          <header>
            <b className="brand">
              <i />
              PITWALL
            </b>
            <button className="archive" onClick={browse}>
              {race.meta.meeting_name} · {race.meta.year} <ChevronDown size={15} />
            </button>
            <nav>
              {(Object.keys(cameras) as CameraMode[]).map((k, i) => (
                <button
                  key={k}
                  title={cameras[k] + ' (' + (i + 1) + ')'}
                  className={mode === k ? 'active' : ''}
                  onClick={() => {
                    camera(k);
                    if (k === 'TYRES') setStrategy(true);
                  }}
                >
                  {cameras[k]}
                </button>
              ))}
            </nav>
            <div className="tools">
              <button
                title={sound ? 'Mute engine' : 'Enable engine sound'}
                aria-label="Engine sound"
                aria-pressed={!!sound}
                onClick={() => setSound(sound ? undefined : raceSound(warn))}
              >
                {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
              <button title="Analysis" aria-label="Analysis" onClick={() => show(!panel)}>
                <Activity size={17} />
              </button>
              <button title="Toggle twilight" aria-label="Toggle twilight" onClick={() => dusk(!twilight)}>
                <SunMoon size={17} />
              </button>
            </div>
          </header>
          <aside className={strategy ? 'tower strategy' : 'tower'}>
            <div className="row">
              <button className="lap" onClick={() => expand(!tower)}>
                {tower ? '−' : '+'} LAP
              </button>
              <select
                aria-label="Jump to lap"
                value={snap.currentLap}
                onChange={(e) => void seek(laps.find((l) => l.lap === +e.target.value)?.time || 0)}
              >
                {laps.map((l) => (
                  <option key={l.lap} value={l.lap}>
                    {l.lap} / {laps.at(-1)?.lap}
                  </option>
                ))}
              </select>
            </div>
            <div className="flag" style={{ color: flag.fg, background: flag.bg }}>
              {flag.label}
            </div>
            <button
              className="compare"
              title="S = Soft, M = Medium, H = Hard, I = Intermediate, W = Wet. Age is completed laps on this set."
              onClick={() => setStrategy(!strategy)}
            >
              {strategy ? 'Show gaps' : 'Compare tyres & stops'}
            </button>
            {strategy && tower && <div className="colheads">DRIVER　 TYRE　 AGE　 STOPS</div>}
            {tower && (
              <div className="order">
                {snap.drivers.map((d) => {
                  const who = info(d.driverNumber),
                    tyre = TYRE_COLORS[d.compound];
                  return (
                    <button
                      className={d.driverNumber === selected ? 'chosen' : ''}
                      key={d.driverNumber}
                      onClick={() => select(d.driverNumber)}
                    >
                      <small>{d.position === 99 ? '–' : d.position}</small>
                      <b style={{ borderColor: who.teamColor }}>{who.code}</b>
                      {strategy ? (
                        <>
                          <strong style={{ color: tyre?.hex }}>{tyre?.short}</strong>
                          <small>{d.tyreAgeLaps}L</small>
                          <small>{d.inPit ? 'PIT' : d.pitStops}</small>
                        </>
                      ) : (
                        <>
                          <small>
                            {d.inPit
                              ? 'PIT'
                              : d.position === 1
                                ? 'Leader'
                                : Number.isFinite(d.gapToLeaderSec)
                                  ? '+' + d.gapToLeaderSec.toFixed(2)
                                  : '—'}
                          </small>
                          <strong style={{ color: tyre?.hex }}>{tyre?.short}</strong>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
          {snap.flagMessage && <div className="racecontrol">{snap.flagMessage}</div>}
          <div className="source">
            {edge
              ? 'LIVE · 9s DELAY'
              : race.miami
                ? 'REPLAY · SAFETY CAR & PITS'
                : race.offline
                  ? 'REPLAY · OPENING LAPS'
                  : 'REPLAY'}{' '}
            &nbsp; / &nbsp; {circuit.name} · {race.meta.session_name}
            {race.live && !edge && (
              <button
                onClick={() => {
                  rate(1);
                  play(true);
                  follow(true);
                }}
              >
                Go live
              </button>
            )}
          </div>
          <div className="eventPicker">
            <select
              aria-label="Jump to event"
              value=""
              onChange={(e) => {
                const m = events[+e.target.value];
                if (!m) return;
                if (m.focusDriverNumber) select(m.focusDriverNumber);
                if (m.type === 'PIT' || m.description === 'SAFETY CAR DEPLOYED') camera('FOLLOW_CAR');
                void seek(m.timeSec);
                rate(1);
                play(true);
              }}
            >
              <option value="" disabled>
                Race events
              </option>
              {events.map((m, i) => (
                <option key={m.id + i} value={i}>
                  {m.type === 'PIT' ? m.title + ' · ' + m.description : m.description.slice(0, 68)}
                </option>
              ))}
            </select>
            {race.miami && (
              <button
                onClick={() => {
                  select(4);
                  camera('FOLLOW_CAR');
                  void seek(233);
                  rate(1);
                  play(true);
                }}
              >
                Norris pit stop
              </button>
            )}
          </div>
          {snap.flag === 'SAFETY_CAR' && <div className="scStatus">SC · Estimated position</div>}
          {panel ? (
            <CircuitAnalysisPanel
              {...{ drivers, overlays, comparison }}
              onChangeOverlays={overlay}
              onFocusCorner={(n) => {
                const t = race.cornerTime(n, selected, snap.currentLap);
                if (t === undefined) {
                  warn('This corner is outside the buffered lap.');
                  return;
                }
                void seek(t);
                camera('CORNER_CAM');
              }}
              onClose={() => show(false)}
            />
          ) : driver && car && details ? (
            <DriverDetailCard
              driver={driver}
              state={focus}
              radioClips={clips}
              playingClipId={audio && !audio.paused ? audio.src : null}
              waveformLevels={[]}
              onPlayClip={(clip) => {
                if (!clip.recordingUrl) return;
                const sound = new Audio(clip.recordingUrl);
                setAudio(sound);
                sound.play().catch(() => warn('Radio recording unavailable.'));
              }}
              onStopRadio={() => {
                audio?.pause();
                setAudio(undefined);
              }}
              onFollowCar={() => camera('FOLLOW_CAR')}
              onClose={() => detail(false)}
            />
          ) : (
            driver &&
            car && (
              <section className="telemetry" style={{ borderColor: driver.teamColor }}>
                <div className="row">
                  <em>{driver.driverNumber}</em>
                  <button title="Driver details and radio" onClick={() => detail(true)}>
                    {driver.fullName}
                  </button>
                  {!!clips.length && (
                    <button
                      aria-label="Team radio"
                      onClick={() => {
                        if (audio && !audio.paused) {
                          audio.pause();
                          setAudio(undefined);
                          return;
                        }
                        const clip = clips.reduce((a, b) =>
                          Math.abs(b.timestampSec - time.current) < Math.abs(a.timestampSec - time.current)
                            ? b
                            : a,
                        );
                        const sound = new Audio(clip.recordingUrl!);
                        setAudio(sound);
                        sound.play().catch(() => warn('Radio recording unavailable.'));
                      }}
                    >
                      <Radio size={15} />
                    </button>
                  )}
                </div>
                <div className="stint">
                  <b style={{ color: TYRE_COLORS[focus.compound]?.hex }}>
                    {TYRE_COLORS[focus.compound]?.label}
                  </b>{' '}
                  · {focus.tyreAgeLaps} laps · {focus.pitStops} {focus.pitStops === 1 ? 'stop' : 'stops'}
                </div>
                {focus.pit && (
                  <div className="pitStatus">
                    PIT LANE {focus.pit.elapsed.toFixed(1)} / {focus.pit.lane.toFixed(1)} s<br />
                    SERVICE {focus.pit.estimated ? '~' : ''}
                    {(focus.pit.service * focus.pit.progress).toFixed(1)} s
                  </div>
                )}
                <div className="speed">
                  {car.speedKph}
                  <small>KM/H</small>
                  <span className={car.drsOpen ? 'drs' : ''}>DRS</span>
                  <b>{car.gear || 'N'}</b>
                </div>
                {['THR', 'BRK'].map((k, i) => (
                  <div className="pedal" key={k}>
                    {k}
                    <div>
                      <i
                        style={{
                          width: (i ? car.brake : car.throttle) + '%',
                          background: i ? '#ff3044' : '#00ed99',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </section>
            )
          )}
          <PlaybackBar
            isPlaying={playing}
            onTogglePlay={() => {
              follow(false);
              play(!playing);
            }}
            speed={speed}
            onChangeSpeed={(v) => {
              follow(false);
              rate(v);
            }}
            currentTimeSec={snap.sessionTimeSec}
            totalDurationSec={snap.totalDurationSec}
            onSeek={seek}
            keyMoments={events}
            onJumpToMoment={(m) => {
              void seek(m.timeSec);
              if (m.focusDriverNumber) select(m.focusDriverNumber);
              play(true);
            }}
            currentLap={snap.currentLap}
            totalLaps={laps.at(-1)?.lap || 1}
          />
        </>
      )}
      {!focus && !buffering && <div className="notice">No positions at this time. Try another lap.</div>}
      {buffering && <div className="notice">Buffering telemetry…</div>}
    </>
  );
}
