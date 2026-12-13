import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SILVERSTONE_CIRCUIT } from './data/silverstoneCircuit';
import { createRaceEngine } from './services/openF1Service';
import { radioAudioEngine } from './services/radioAudioEngine';
import type {
  AnalysisOverlays,
  CameraMode,
  DriverComparisonData,
  DriverInfo,
  DriverRaceState,
  KeyMoment,
  RaceSessionMeta,
  RaceSnapshot,
  TeamRadioClip,
} from './types/f1';
import { F1Viewport3D } from './components/F1Viewport3D';
import FlagBanner from './components/FlagBanner';
import TopControlBar from './components/TopControlBar';
import TimingTower from './components/TimingTower';
import DriverDetailCard from './components/DriverDetailCard';
import CircuitAnalysisPanel from './components/CircuitAnalysisPanel';
import PlaybackBar from './components/PlaybackBar';

const EMPTY_WAVEFORM = new Array<number>(24).fill(0.06);

export default function App() {
  const engine = useMemo(() => createRaceEngine(SILVERSTONE_CIRCUIT), []);

  const [drivers, setDrivers] = useState<DriverInfo[]>(() => engine.getDrivers());
  const [sessions, setSessions] = useState<RaceSessionMeta[]>(() => engine.getSessions());
  const [activeSession, setActiveSession] = useState<RaceSessionMeta>(() =>
    engine.getActiveSession()
  );
  const [loadingSession, setLoadingSession] = useState(false);
  const [realRadioCount, setRealRadioCount] = useState(0);
  const [radioVersion, setRadioVersion] = useState(0);

  // Playback & race clock state
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const timeRef = useRef<number>(24); // Start right in the Lap 1/2 action
  const isPlayingRef = useRef<boolean>(isPlaying);
  const speedRef = useRef<number>(speed);
  isPlayingRef.current = isPlaying;
  speedRef.current = speed;

  // Live 60fps race states ref for Three.js + throttled HUD snapshot
  const initialSnapshot = useMemo(() => engine.getSnapshot(timeRef.current), [engine]);
  const raceStatesRef = useRef<DriverRaceState[]>(initialSnapshot.drivers);
  const [snapshot, setSnapshot] = useState<RaceSnapshot>(initialSnapshot);

  // Camera & selection state
  const [cameraMode, setCameraMode] = useState<CameraMode>('ORBIT');
  const [selectedCornerNumber, setSelectedCornerNumber] = useState<number>(
    SILVERSTONE_CIRCUIT.corners[0].number
  );
  const [selectedDriverNumber, setSelectedDriverNumber] = useState<number | null>(1); // Default to #1 VER

  // Circuit & corner analysis state
  const [showAnalysisPanel, setShowAnalysisPanel] = useState(false);
  const [overlays, setOverlays] = useState<AnalysisOverlays>({
    showSpeedHeatmap: false,
    showBrakingZones: true,
    showDrsZones: true,
    showCornerMarkers: true,
    showRacingLineComparison: false,
    compareDriverA: 1,
    compareDriverB: 4,
  });

  // Team Radio playback state
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(EMPTY_WAVEFORM);

  const driversMap = useMemo(() => {
    const map = new Map<number, DriverInfo>();
    for (const d of drivers) map.set(d.driverNumber, d);
    return map;
  }, [drivers]);

  const keyMoments = useMemo(() => engine.getKeyMoments(), [engine, activeSession]);

  const allRadioClips = useMemo(() => engine.getRadioClips(), [engine, radioVersion, activeSession]);

  const radioDriverNumbers = useMemo(() => {
    const set = new Set<number>();
    for (const clip of allRadioClips) set.add(clip.driverNumber);
    return set;
  }, [allRadioClips]);

  const selectedDriverInfo = useMemo(
    () => (selectedDriverNumber !== null ? driversMap.get(selectedDriverNumber) ?? null : null),
    [selectedDriverNumber, driversMap]
  );

  const selectedDriverState = useMemo(
    () =>
      selectedDriverNumber !== null
        ? snapshot.drivers.find((d) => d.driverNumber === selectedDriverNumber) ?? null
        : null,
    [selectedDriverNumber, snapshot.drivers]
  );

  const selectedDriverRadioClips = useMemo(
    () =>
      selectedDriverNumber !== null
        ? allRadioClips.filter((c) => c.driverNumber === selectedDriverNumber)
        : [],
    [selectedDriverNumber, allRadioClips]
  );

  const comparison: DriverComparisonData | null = useMemo(() => {
    if (overlays.compareDriverA === null || overlays.compareDriverB === null) return null;
    if (overlays.compareDriverA === overlays.compareDriverB) return null;
    return engine.getDriverComparison(
      overlays.compareDriverA,
      overlays.compareDriverB,
      snapshot.currentLap
    );
  }, [engine, overlays.compareDriverA, overlays.compareDriverB, snapshot.currentLap]);

  // Background OpenF1 discovery & real .mp3 team radio hydration on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [fetchedSessions, hydratedCount] = await Promise.all([
        engine.fetchOpenF1Sessions().catch(() => engine.getSessions()),
        engine.hydrateRealOpenF1Radio().catch(() => 0),
      ]);
      if (cancelled) return;
      setSessions(fetchedSessions);
      setRealRadioCount(hydratedCount);
      setRadioVersion((v) => v + 1);
    })();
    return () => {
      cancelled = true;
      radioAudioEngine.stop();
    };
  }, [engine]);

  // Main 60fps simulation loop + 15fps HUD/waveform sync
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastHudSync = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const totalDur = activeSession.totalDurationSec || 480;
      if (isPlayingRef.current) {
        timeRef.current += dt * speedRef.current;
        if (timeRef.current > totalDur) {
          timeRef.current = 0;
        }
      }

      const snap = engine.getSnapshot(timeRef.current);
      raceStatesRef.current = snap.drivers;

      if (now - lastHudSync >= 65) {
        lastHudSync = now;
        setSnapshot(snap);
        if (radioAudioEngine.isPlaying()) {
          setWaveformLevels(radioAudioEngine.getWaveformLevels(24));
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [engine, activeSession]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === '1') {
        setCameraMode('TOP_DOWN');
      } else if (e.key === '2') {
        setCameraMode('ORBIT');
      } else if (e.key === '3') {
        setCameraMode('FOLLOW_CAR');
      } else if (e.key === '4') {
        setCameraMode('CORNER_CAM');
      } else if (e.key.toLowerCase() === 'a') {
        setShowAnalysisPanel((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectSession = useCallback(
    async (sessionKey: number | 'preloaded') => {
      setLoadingSession(true);
      radioAudioEngine.stop();
      setPlayingClipId(null);
      setWaveformLevels(EMPTY_WAVEFORM);
      try {
        const nextMeta = await engine.loadOpenF1Session(sessionKey);
        setActiveSession(nextMeta);
        setDrivers(engine.getDrivers());
        const clips = engine.getRadioClips();
        setRealRadioCount(clips.filter((c) => c.source === 'openf1' && Boolean(c.recordingUrl)).length);
        setRadioVersion((v) => v + 1);
        timeRef.current = 18;
        const fresh = engine.getSnapshot(timeRef.current);
        raceStatesRef.current = fresh.drivers;
        setSnapshot(fresh);
      } finally {
        setLoadingSession(false);
      }
    },
    [engine]
  );

  const handlePlayClip = useCallback((clip: TeamRadioClip) => {
    setPlayingClipId(clip.id);
    void radioAudioEngine.playClip(clip, () => {
      setPlayingClipId(null);
      setWaveformLevels(EMPTY_WAVEFORM);
    });
  }, []);

  const handleStopRadio = useCallback(() => {
    radioAudioEngine.stop();
    setPlayingClipId(null);
    setWaveformLevels(EMPTY_WAVEFORM);
  }, []);

  const handleSelectDriver = useCallback((driverNumber: number) => {
    setSelectedDriverNumber(driverNumber);
  }, []);

  const handlePlayDriverRadio = useCallback(
    (driverNumber: number) => {
      setSelectedDriverNumber(driverNumber);
      const clips = engine.getRadioClips(driverNumber);
      if (clips.length === 0) return;
      // Pick the clip closest to current race time, preferring real OpenF1 MP3s
      const curTime = timeRef.current;
      const sorted = [...clips].sort((a, b) => {
        const realBoostA = a.recordingUrl ? -30 : 0;
        const realBoostB = b.recordingUrl ? -30 : 0;
        return Math.abs(a.timestampSec - curTime) + realBoostA - (Math.abs(b.timestampSec - curTime) + realBoostB);
      });
      handlePlayClip(sorted[0]);
    },
    [engine, handlePlayClip]
  );

  const handleSeek = useCallback(
    (timeSec: number) => {
      timeRef.current = Math.max(0, Math.min(activeSession.totalDurationSec, timeSec));
      const snap = engine.getSnapshot(timeRef.current);
      raceStatesRef.current = snap.drivers;
      setSnapshot(snap);
    },
    [engine, activeSession.totalDurationSec]
  );

  const handleJumpToMoment = useCallback(
    (moment: KeyMoment) => {
      handleSeek(moment.timeSec);
      if (moment.focusDriverNumber !== undefined) {
        setSelectedDriverNumber(moment.focusDriverNumber);
      }
      setIsPlaying(true);
    },
    [handleSeek]
  );

  const handleFocusCorner = useCallback((cornerNumber: number) => {
    setSelectedCornerNumber(cornerNumber);
    setCameraMode('CORNER_CAM');
  }, []);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {/* Full-bleed 3D WebGL Circuit & Cars */}
      <F1Viewport3D
        circuit={SILVERSTONE_CIRCUIT}
        drivers={drivers}
        driversMap={driversMap}
        raceStatesRef={raceStatesRef}
        cameraMode={cameraMode}
        selectedCornerNumber={selectedCornerNumber}
        selectedDriverNumber={selectedDriverNumber}
        overlays={overlays}
        comparison={comparison}
        onSelectDriver={handleSelectDriver}
      />

      {/* Top Broadcast Control Bar */}
      <TopControlBar
        cameraMode={cameraMode}
        onCameraModeChange={setCameraMode}
        corners={SILVERSTONE_CIRCUIT.corners}
        selectedCornerNumber={selectedCornerNumber}
        onSelectCorner={setSelectedCornerNumber}
        sessions={sessions}
        activeSession={activeSession}
        onSelectSession={handleSelectSession}
        loadingSession={loadingSession}
        realRadioCount={realRadioCount}
        showAnalysisPanel={showAnalysisPanel}
        onToggleAnalysisPanel={() => setShowAnalysisPanel((v) => !v)}
      />

      {/* Race Control Flag Banner */}
      <FlagBanner
        flag={snapshot.flag}
        message={snapshot.flagMessage}
        lap={snapshot.currentLap}
        totalLaps={snapshot.totalLaps}
      />

      {/* Left Broadcast Timing Tower */}
      <TimingTower
        drivers={snapshot.drivers}
        driversMap={driversMap}
        selectedDriverNumber={selectedDriverNumber}
        onSelectDriver={handleSelectDriver}
        radioDriverNumbers={radioDriverNumbers}
        onPlayDriverRadio={handlePlayDriverRadio}
      />

      {/* Right Panel: Circuit Analysis OR Selected Driver Telemetry & Team Radio */}
      {showAnalysisPanel ? (
        <CircuitAnalysisPanel
          overlays={overlays}
          onChangeOverlays={setOverlays}
          drivers={drivers}
          comparison={comparison}
          onFocusCorner={handleFocusCorner}
          onClose={() => setShowAnalysisPanel(false)}
        />
      ) : (
        selectedDriverInfo &&
        selectedDriverState && (
          <DriverDetailCard
            driver={selectedDriverInfo}
            state={selectedDriverState}
            radioClips={selectedDriverRadioClips}
            playingClipId={playingClipId}
            waveformLevels={waveformLevels}
            onPlayClip={handlePlayClip}
            onStopRadio={handleStopRadio}
            onFollowCar={() => setCameraMode('FOLLOW_CAR')}
            onClose={() => setSelectedDriverNumber(null)}
          />
        )
      )}

      {/* Bottom Broadcast Playback & Key Moments Scrubber */}
      <PlaybackBar
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        speed={speed}
        onChangeSpeed={setSpeed}
        currentTimeSec={snapshot.sessionTimeSec}
        totalDurationSec={snapshot.totalDurationSec}
        onSeek={handleSeek}
        keyMoments={keyMoments}
        onJumpToMoment={handleJumpToMoment}
        currentLap={snapshot.currentLap}
        totalLaps={snapshot.totalLaps}
      />
    </div>
  );
}
