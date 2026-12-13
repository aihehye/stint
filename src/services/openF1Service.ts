import type {
  CircuitDefinition,
  DriverComparisonData,
  DriverComparisonSample,
  DriverInfo,
  DriverRaceState,
  DriverTelemetry,
  KeyMoment,
  RaceSessionMeta,
  RaceSnapshot,
  SectorStatus,
  TeamRadioClip,
  TrackFlag,
  TyreCompound,
} from '../types/f1';
import { sampleCircuitAtS } from '../data/silverstoneCircuit';
import {
  DRIVERS_2024,
  PRELOADED_KEY_MOMENTS,
  PRELOADED_RADIO_CLIPS,
  PRELOADED_SESSION,
} from '../data/preloadedRace';

const OPENF1_BASE = 'https://api.openf1.org/v1';
const BRITISH_GP_SESSION_KEY = 9558;
const TWO_PI = Math.PI * 2;
const BASE_LAP_SEC = 90.4;
const TOTAL_DURATION = PRELOADED_SESSION.totalDurationSec;
const TOTAL_LAPS = PRELOADED_SESSION.totalLaps;
const DEFAULT_TIMEOUT_MS = 5000;

// ---------------------------------------------------------------------------
// Small deterministic math helpers
// ---------------------------------------------------------------------------

const clamp = (value: number, min: number, max: number): number =>
  value < min ? min : value > max ? max : value;

const fract = (value: number): number => value - Math.floor(value);

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

/** Wrap a normalized track delta into [-0.5, 0.5). */
const wrapS = (delta: number): number => {
  let d = delta;
  while (d >= 0.5) d -= 1;
  while (d < -0.5) d += 1;
  return d;
};

// ---------------------------------------------------------------------------
// Driver simulation profiles
// ---------------------------------------------------------------------------

interface StintPlan {
  startLap: number;
  compound: TyreCompound;
}

interface DriverSim {
  info: DriverInfo;
  skill: number;
  phase: number;
  gridOffset: number;
  stints: StintPlan[];
}

interface FlagState {
  flag: TrackFlag;
  message: string;
}

/** Rough 2024 competitiveness order, front of the grid first. */
const PACE_ORDER = [1, 4, 44, 16, 81, 63, 55, 11, 14, 22, 23, 3, 10, 31, 27, 18, 2, 20, 77, 24];

/** Grid order for the start of the replay. */
const GRID_ORDER = [1, 4, 16, 81, 44, 63, 55, 11, 14, 22, 3, 23, 27, 10, 31, 18, 2, 20, 77, 24];

function buildStints(index: number): StintPlan[] {
  const startCompound: TyreCompound = index % 5 === 0 ? 'SOFT' : 'MEDIUM';
  const firstPit = 15 + (index % 8);
  if (index % 3 !== 0) {
    return [
      { startLap: 1, compound: startCompound },
      { startLap: firstPit, compound: index % 2 === 0 ? 'HARD' : 'MEDIUM' },
    ];
  }
  const secondPit = firstPit + 16 + (index % 5);
  return [
    { startLap: 1, compound: startCompound },
    { startLap: firstPit, compound: 'HARD' },
    { startLap: secondPit, compound: 'SOFT' },
  ];
}

function buildDriverSims(): DriverSim[] {
  const paceRank = new Map<number, number>();
  PACE_ORDER.forEach((num, i) => paceRank.set(num, i));
  const gridRank = new Map<number, number>();
  GRID_ORDER.forEach((num, i) => gridRank.set(num, i));

  return DRIVERS_2024.map((info, idx) => {
    const pr = paceRank.get(info.driverNumber) ?? idx;
    const gr = gridRank.get(info.driverNumber) ?? idx;
    return {
      info,
      skill: 1 - pr * 0.0008,
      phase: (idx * 2.399963) % TWO_PI,
      gridOffset: -gr * 0.0016,
      stints: buildStints(idx),
    };
  });
}

/** Smooth, deterministic race distance in laps for a driver at replay time `t`. */
function raceDistance(sim: DriverSim, t: number): number {
  const rate = TOTAL_LAPS / TOTAL_DURATION;
  const mod = (time: number): number =>
    0.006 * 19 * Math.sin(time / 19 + sim.phase) +
    0.004 * 7.3 * Math.sin(time / 7.3 + sim.phase * 2);
  const modulation = mod(t) - mod(0);
  return sim.gridOffset + rate * sim.skill * (t + modulation);
}

function flagStateAt(t: number): FlagState {
  if (t >= TOTAL_DURATION - 18) {
    return { flag: 'CHECKERED', message: 'Chequered flag — race complete' };
  }
  if (t >= 300 && t < 312) {
    return { flag: 'VSC', message: 'Virtual Safety Car — debris at Stowe' };
  }
  if (t >= 150 && t < 192) {
    return { flag: 'SAFETY_CAR', message: 'Safety Car — incident at Copse' };
  }
  if (t >= 140 && t < 150) {
    return { flag: 'DOUBLE_YELLOW', message: 'Double yellow — Copse sector 2' };
  }
  if (t >= 136 && t < 140) {
    return { flag: 'YELLOW', message: 'Yellow flag — Copse sector 2' };
  }
  return { flag: 'GREEN', message: 'Track clear — green flag' };
}

function lapAtTime(t: number): number {
  return clamp(1 + Math.floor((t / TOTAL_DURATION) * TOTAL_LAPS), 1, TOTAL_LAPS);
}

// ---------------------------------------------------------------------------
// Public engine shape
// ---------------------------------------------------------------------------

export interface RaceEngine {
  getDrivers(): DriverInfo[];
  getSessions(): RaceSessionMeta[];
  getActiveSession(): RaceSessionMeta;
  getKeyMoments(): KeyMoment[];
  getRadioClips(driverNumber?: number): TeamRadioClip[];
  getSnapshot(timeSec: number): RaceSnapshot;
  getDriverComparison(driverA: number, driverB: number, lap?: number): DriverComparisonData;
  fetchOpenF1Sessions(): Promise<RaceSessionMeta[]>;
  hydrateRealOpenF1Radio(sessionKey?: number): Promise<number>;
  loadOpenF1Session(sessionKey: number | 'preloaded'): Promise<RaceSessionMeta>;
}

// ---------------------------------------------------------------------------
// OpenF1 raw payload shapes (everything optional: the API is best-effort)
// ---------------------------------------------------------------------------

interface OpenF1SessionRaw {
  session_key?: number;
  meeting_key?: number;
  session_name?: string;
  session_type?: string;
  date_start?: string;
  date_end?: string;
  location?: string;
  country_name?: string;
  circuit_short_name?: string;
  year?: number;
}

interface OpenF1RadioRaw {
  driver_number?: number;
  recording_url?: string;
  date?: string;
}

interface OpenF1DriverRaw {
  driver_number?: number;
  full_name?: string;
  name_acronym?: string;
  team_name?: string;
  team_colour?: string;
}

interface OpenF1StintRaw {
  driver_number?: number;
  stint_number?: number;
  lap_start?: number;
  lap_end?: number;
  compound?: string;
}

interface OpenF1ControlRaw {
  message?: string;
  category?: string;
  flag?: string;
  date?: string;
}

async function fetchJson(url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function mapOpenF1Session(raw: OpenF1SessionRaw): RaceSessionMeta {
  const start = raw.date_start ? new Date(raw.date_start) : null;
  const end = raw.date_end ? new Date(raw.date_end) : null;
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
  const validEnd = end && !Number.isNaN(end.getTime()) ? end : null;
  const duration =
    validStart && validEnd
      ? Math.max(600, (validEnd.getTime() - validStart.getTime()) / 1000)
      : 5400;
  const location = raw.location ?? 'OpenF1';
  const circuitId = location.toLowerCase().includes('silverstone')
    ? 'silverstone'
    : (raw.circuit_short_name ?? location).toLowerCase().replace(/\s+/g, '-');

  return {
    sessionKey: raw.session_key ?? 0,
    label: `${raw.year ?? ''} ${location} ${raw.session_name ?? 'Race'}`.trim(),
    meetingName: raw.country_name
      ? `Formula 1 ${raw.country_name} Grand Prix`
      : `${location} Grand Prix`,
    circuitId,
    year: raw.year ?? new Date().getFullYear(),
    dateLabel: validStart
      ? validStart.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
      : 'Date TBC',
    source: 'openf1',
    totalDurationSec: duration,
    totalLaps: 52,
  };
}

function normalizeRecordingUrl(url: string | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('/')) return `https://livetiming.formula1.com${url}`;
  return null;
}

function normalizeCompound(compound: string | undefined): TyreCompound {
  const c = (compound ?? '').toUpperCase();
  if (c.includes('SOFT')) return 'SOFT';
  if (c.includes('HARD')) return 'HARD';
  if (c.includes('INTER')) return 'INTERMEDIATE';
  if (c.includes('WET')) return 'WET';
  return 'MEDIUM';
}

// ---------------------------------------------------------------------------
// Engine factory
// ---------------------------------------------------------------------------

export function createRaceEngine(circuit: CircuitDefinition): RaceEngine {
  const sims = buildDriverSims();
  const simByNumber = new Map<number, DriverSim>(sims.map((sim) => [sim.info.driverNumber, sim]));
  const drivers: DriverInfo[] = DRIVERS_2024;
  const radioClips: TeamRadioClip[] = PRELOADED_RADIO_CLIPS.map((clip) => ({ ...clip }));

  let sessions: RaceSessionMeta[] = [PRELOADED_SESSION];
  let activeSession: RaceSessionMeta = PRELOADED_SESSION;
  let realStints: OpenF1StintRaw[] = [];
  let realRaceControl: OpenF1ControlRaw[] = [];

  // -------------------------------------------------------------------------
  // Geometry helpers
  // -------------------------------------------------------------------------

  function racingLineAt(sim: DriverSim, s: number, width: number, battling: boolean, t: number): number {
    const base =
      Math.sin(TWO_PI * s * 2 + sim.phase) * width * 0.16 +
      Math.sin(TWO_PI * s * 5 + sim.phase * 1.7) * width * 0.05;

    let apex = 0;
    for (const corner of circuit.corners) {
      const d = wrapS(s - corner.s);
      const span = 0.028;
      if (Math.abs(d) < span) {
        const k = Math.cos((d / span) * (Math.PI / 2));
        const side = corner.number % 2 === 0 ? 1 : -1;
        apex += side * k * width * 0.2;
      }
    }

    const battle = battling ? Math.sin(t * 1.7 + sim.phase) * width * 0.14 : 0;
    return clamp(base + apex + battle, -width * 0.42, width * 0.42);
  }

  function inDrsZone(s: number): boolean {
    return circuit.drsZones.some((zone) => s >= zone.startS && s <= zone.endS);
  }

  function pitLaneSample(t: number): { x: number; y: number; z: number; headingRad: number } {
    const pts = circuit.pitLanePoints;
    const f = clamp(t, 0, 1) * (pts.length - 1);
    const i = Math.min(pts.length - 1, Math.floor(f));
    const j = Math.min(pts.length - 1, i + 1);
    const u = f - i;
    const a = pts[i];
    const b = pts[j];
    return {
      x: a.x + (b.x - a.x) * u,
      y: a.y + (b.y - a.y) * u,
      z: a.z + (b.z - a.z) * u,
      headingRad: Math.atan2(b.x - a.x, b.z - a.z),
    };
  }

  function gearForSpeed(speed: number): number {
    if (speed > 280) return 8;
    if (speed > 240) return 7;
    if (speed > 200) return 6;
    if (speed > 165) return 5;
    if (speed > 130) return 4;
    if (speed > 100) return 3;
    if (speed > 70) return 2;
    return 1;
  }

  function currentStint(sim: DriverSim, lap: number): { stint: StintPlan; index: number } {
    let index = 0;
    for (let i = 0; i < sim.stints.length; i++) {
      if (sim.stints[i].startLap <= lap) index = i;
    }
    return { stint: sim.stints[index], index };
  }

  // -------------------------------------------------------------------------
  // Snapshot
  // -------------------------------------------------------------------------

  function getSnapshot(timeSec: number): RaceSnapshot {
    const t = clamp(timeSec, 0, TOTAL_DURATION);
    const distances = sims.map((sim) => raceDistance(sim, t));
    const order = sims.map((_, i) => i).sort((a, b) => distances[b] - distances[a]);
    const leaderDistance = distances[order[0]];
    const flag = flagStateAt(t);
    const lapNow = lapAtTime(t);

    interface TempState {
      sim: DriverSim;
      index: number;
      position: number;
      lap: number;
      s: number;
      trackProgress: number;
      lateralOffset: number;
      worldPos: [number, number, number];
      headingRad: number;
      pitchRad: number;
      wheelSpinRad: number;
      gapToLeaderSec: number;
      intervalSec: number;
      lastLapTimeSec: number | null;
      bestLapTimeSec: number | null;
      sectorTimes: [number | null, number | null, number | null];
      compound: TyreCompound;
      tyreAgeLaps: number;
      tyreAgeSec: number;
      stintNumber: number;
      inPit: boolean;
      pitStops: number;
      telemetry: DriverTelemetry;
    }

    const temps: TempState[] = order.map((simIndex, pos) => {
      const sim = sims[simIndex];
      const distance = distances[simIndex];
      const ahead = pos > 0 ? distances[order[pos - 1]] : distance;
      const intervalSec = pos > 0 ? Math.max(0, (ahead - distance) * BASE_LAP_SEC) : 0;
      const gapToLeaderSec = Math.max(0, (leaderDistance - distance) * BASE_LAP_SEC);
      const battling = intervalSec > 0 && intervalSec < 0.9;

      const lap = clamp(Math.floor(distance) + 1, 1, TOTAL_LAPS);
      const trackProgress = fract(distance + circuit.startFinishS);

      const { stint, index: stintIndex } = currentStint(sim, lap);
      const tyreAgeLaps = Math.max(0, lap - stint.startLap);
      const lapTime =
        BASE_LAP_SEC / sim.skill +
        tyreAgeLaps * 0.055 +
        0.18 * Math.sin(t / 13 + sim.phase);
      const lastLapTimeSec = lap > 1 ? lapTime : null;
      const bestLapTimeSec = lap > 2 ? BASE_LAP_SEC / sim.skill - 0.22 : null;

      const s1 = lapTime * 0.318 + 0.09 * Math.sin(sim.phase + lap);
      const s2 = lapTime * 0.352 + 0.08 * Math.cos(sim.phase * 1.3 + lap);
      const s3 = Math.max(1, lapTime - s1 - s2);

      const pitEntry =
        trackProgress > 0.965 &&
        sim.stints.some((st) => st.startLap > 1 && st.startLap === lap + 1);
      const pitExit =
        trackProgress < 0.045 &&
        sim.stints.some((st) => st.startLap > 1 && st.startLap === lap);
      const inPit = pitEntry || pitExit;

      let worldPos: [number, number, number];
      let headingRad: number;
      let pitchRad: number;
      let lateralOffset: number;

      if (inPit) {
        const pitT =
          trackProgress > 0.5
            ? clamp((trackProgress - 0.965) / 0.08, 0, 1)
            : clamp((trackProgress + 0.045) / 0.08, 0, 1);
        const p = pitLaneSample(pitT);
        worldPos = [p.x, p.y, p.z];
        headingRad = p.headingRad;
        pitchRad = 0;
        lateralOffset = 0;
      } else {
        const sample = sampleCircuitAtS(circuit, trackProgress, 0);
        const width = sample.point.width || 14;
        lateralOffset = racingLineAt(sim, trackProgress, width, battling, t);
        const placed = sampleCircuitAtS(circuit, trackProgress, lateralOffset);
        worldPos = [placed.x, placed.y, placed.z];
        headingRad = placed.headingRad;
        pitchRad = placed.pitchRad;
      }

      const pt = sampleCircuitAtS(circuit, trackProgress, 0).point;
      const paceJitter =
        1 + 0.012 * Math.sin(t / 4.7 + sim.phase) + 0.006 * Math.sin(t / 1.9 + sim.phase * 3);
      let speedKph = clamp(
        pt.speedRef * (1 + (sim.skill - 1) * 4) * paceJitter * (battling ? 0.985 : 1),
        55,
        345
      );
      if (inPit) speedKph = Math.min(speedKph, 80);

      const brake = inPit
        ? 12
        : clamp(pt.brakeRef * (0.9 + 0.1 * Math.sin(t / 3 + sim.phase)), 0, 100);
      const throttle = inPit
        ? 28
        : brake > 8
          ? 0
          : clamp(pt.throttleRef * (0.97 + 0.03 * Math.cos(t / 5 + sim.phase)), 0, 100);
      const gear = inPit ? Math.min(3, gearForSpeed(speedKph)) : gearForSpeed(speedKph);
      const rpm = clamp(4200 + (speedKph / 345) * 7600 + (gear - 4) * 180, 3000, 13500);
      const drsOpen =
        flag.flag === 'GREEN' && !inPit && lap > 2 && inDrsZone(trackProgress) && intervalSec < 1.0;
      const ersDeploy =
        throttle > 20
          ? clamp(40 + 60 * Math.abs(Math.sin(t / 2.6 + sim.phase)), 0, 100)
          : clamp(10 + 10 * Math.abs(Math.sin(t / 1.4 + sim.phase)), 0, 100);

      const wheelSpinRad = (distance * circuit.lengthMeters) / 0.34 + t * 1.5;

      return {
        sim,
        index: simIndex,
        position: pos + 1,
        lap,
        s: trackProgress,
        trackProgress,
        lateralOffset,
        worldPos,
        headingRad,
        pitchRad,
        wheelSpinRad,
        gapToLeaderSec,
        intervalSec,
        lastLapTimeSec,
        bestLapTimeSec,
        sectorTimes: [s1, s2, s3],
        compound: stint.compound,
        tyreAgeLaps,
        tyreAgeSec: tyreAgeLaps * lapTime,
        stintNumber: stintIndex + 1,
        inPit,
        pitStops: stintIndex,
        telemetry: {
          speedKph: Math.round(speedKph),
          rpm: Math.round(rpm),
          gear,
          throttle: Math.round(throttle),
          brake: Math.round(brake),
          drsOpen,
          ersDeploy: Math.round(ersDeploy),
        },
      };
    });

    const sectorBest: [number, number, number] = [Infinity, Infinity, Infinity];
    for (const temp of temps) {
      for (let i = 0; i < 3; i++) {
        const value = temp.sectorTimes[i];
        if (value !== null && value < sectorBest[i]) sectorBest[i] = value;
      }
    }

    const statusFor = (value: number | null, sector: number): SectorStatus => {
      if (value === null || !Number.isFinite(sectorBest[sector])) return 'NONE';
      if (value <= sectorBest[sector] + 0.0001) return 'PURPLE';
      if (value <= sectorBest[sector] + 0.35) return 'GREEN';
      return 'YELLOW';
    };

    const activeRadioClips = radioClips
      .filter(
        (clip) =>
          clip.timestampSec <= t &&
          t - clip.timestampSec < Math.max(3, Math.min(clip.durationSec, 8))
      )
      .slice(-3);

    const driverStates: DriverRaceState[] = temps.map((temp) => {
      const hasUnreadRadio = activeRadioClips.some(
        (clip) => clip.driverNumber === temp.sim.info.driverNumber
      );
      return {
        driverNumber: temp.sim.info.driverNumber,
        position: temp.position,
        lap: temp.lap,
        trackProgress: temp.trackProgress,
        lateralOffset: temp.lateralOffset,
        worldPos: temp.worldPos,
        headingRad: temp.headingRad,
        pitchRad: temp.pitchRad,
        wheelSpinRad: temp.wheelSpinRad,
        gapToLeaderSec: temp.gapToLeaderSec,
        intervalSec: temp.intervalSec,
        lastLapTimeSec: temp.lastLapTimeSec,
        bestLapTimeSec: temp.bestLapTimeSec,
        sectorTimes: temp.sectorTimes,
        sectorStatus: [
          statusFor(temp.sectorTimes[0], 0),
          statusFor(temp.sectorTimes[1], 1),
          statusFor(temp.sectorTimes[2], 2),
        ],
        compound: temp.compound,
        tyreAgeLaps: temp.tyreAgeLaps,
        tyreAgeSec: temp.tyreAgeSec,
        stintNumber: temp.stintNumber,
        inPit: temp.inPit,
        pitStops: temp.pitStops,
        telemetry: temp.telemetry,
        hasUnreadRadio,
      };
    });

    return {
      sessionTimeSec: t,
      totalDurationSec: TOTAL_DURATION,
      currentLap: lapNow,
      totalLaps: TOTAL_LAPS,
      flag: flag.flag,
      flagMessage: flag.message,
      drivers: driverStates,
      activeRadioClips,
    };
  }

  // -------------------------------------------------------------------------
  // Driver comparison
  // -------------------------------------------------------------------------

  function comparisonSpeed(s: number, sim: DriverSim, lap: number, side: number): number {
    const pt = sampleCircuitAtS(circuit, s).point;
    const wear = 1 - Math.min(0.02, ((lap % 22) / 22) * 0.02);
    const jitter = 0.006 * Math.sin(s * TWO_PI * 7 + sim.phase + side * 1.3);
    return clamp(pt.speedRef * (1 + (sim.skill - 1) * 2) * (1 + jitter) * wear, 55, 355);
  }

  function comparisonBrake(s: number, sim: DriverSim, lap: number): number {
    const pt = sampleCircuitAtS(circuit, s).point;
    if (pt.brakeRef <= 0) return 0;
    const wear = Math.min(1.12, 1 + ((lap % 22) / 22) * 0.12);
    return clamp(pt.brakeRef * wear * (0.94 + 0.06 * Math.sin(sim.phase + s * 40)), 0, 100);
  }

  function brakingPoint(sim: DriverSim, cornerS: number, brakingStartS: number, lap: number): number {
    for (let s = Math.max(0, brakingStartS - 0.025); s <= cornerS; s += 0.001) {
      if (comparisonBrake(s, sim, lap) > 50) return s;
    }
    return cornerS;
  }

  function getDriverComparison(driverA: number, driverB: number, lap = 20): DriverComparisonData {
    const simA = simByNumber.get(driverA) ?? sims[0];
    const simB = simByNumber.get(driverB) ?? sims[1];
    const N = 180;
    const ds = circuit.lengthMeters / N;
    const samples: DriverComparisonSample[] = [];
    const localDelta: number[] = [];
    let delta = 0;

    for (let i = 0; i < N; i++) {
      const s = i / N;
      const pt = sampleCircuitAtS(circuit, s);
      const width = pt.point.width || 14;
      const speedA = comparisonSpeed(s, simA, lap, 0);
      const speedB = comparisonSpeed(s, simB, lap, 1);
      const brakeA = comparisonBrake(s, simA, lap);
      const brakeB = comparisonBrake(s, simB, lap);
      const throttleA = brakeA > 8 ? 0 : clamp(100 - (s * 37) % 25, 0, 100);
      const throttleB = brakeB > 8 ? 0 : clamp(100 - (s * 41) % 25, 0, 100);

      const tA = ds / (speedA / 3.6);
      const tB = ds / (speedB / 3.6);
      const dt = tB - tA;
      delta += dt;
      localDelta.push(dt);

      samples.push({
        s,
        lateralOffsetA: racingLineAt(simA, s, width, false, lap * 90 + i * 0.1),
        lateralOffsetB: racingLineAt(simB, s, width, false, lap * 90 + i * 0.1 + 0.6),
        speedA,
        speedB,
        brakeA,
        brakeB,
        throttleA,
        throttleB,
        deltaSec: delta,
      });
    }

    const cornerDeltas = circuit.corners.map((corner) => {
      let cornerDelta = 0;
      for (let i = 0; i < N; i++) {
        const s = i / N;
        const inWindow =
          corner.brakingStartS <= corner.exitS
            ? s >= corner.brakingStartS && s <= corner.exitS
            : s >= corner.brakingStartS || s <= corner.exitS;
        if (inWindow) cornerDelta += localDelta[i];
      }
      const bpA = brakingPoint(simA, corner.s, corner.brakingStartS, lap);
      const bpB = brakingPoint(simB, corner.s, corner.brakingStartS, lap);
      return {
        cornerNumber: corner.number,
        cornerName: corner.name,
        deltaSec: cornerDelta,
        brakingDiffMeters: (bpA - bpB) * circuit.lengthMeters,
        apexSpeedDiffKph:
          comparisonSpeed(corner.s, simA, lap, 0) - comparisonSpeed(corner.s, simB, lap, 1),
      };
    });

    return {
      driverA,
      driverB,
      lap,
      samples,
      cornerDeltas,
    };
  }

  // -------------------------------------------------------------------------
  // OpenF1 network integration
  // -------------------------------------------------------------------------

  async function fetchOpenF1Sessions(): Promise<RaceSessionMeta[]> {
    try {
      const data = await fetchJson(
        `${OPENF1_BASE}/sessions?session_type=Race&year=2024`,
        DEFAULT_TIMEOUT_MS
      );
      if (!Array.isArray(data)) return sessions.slice();
      const mapped = (data as OpenF1SessionRaw[])
        .filter((raw) => typeof raw.session_key === 'number')
        .map(mapOpenF1Session);
      if (mapped.length > 0) {
        const byKey = new Map<number | 'preloaded', RaceSessionMeta>();
        byKey.set(PRELOADED_SESSION.sessionKey, PRELOADED_SESSION);
        for (const meta of [...mapped, ...sessions]) byKey.set(meta.sessionKey, meta);
        sessions = Array.from(byKey.values());
      }
      return sessions.slice();
    } catch {
      return sessions.slice();
    }
  }

  async function hydrateRealOpenF1Radio(
    sessionKey: number = BRITISH_GP_SESSION_KEY
  ): Promise<number> {
    try {
      const data = await fetchJson(
        `${OPENF1_BASE}/team_radio?session_key=${sessionKey}`,
        DEFAULT_TIMEOUT_MS
      );
      if (!Array.isArray(data)) return 0;
      const list = data as OpenF1RadioRaw[];
      let count = 0;
      let seq = 0;

      for (const raw of list) {
        const url = normalizeRecordingUrl(raw.recording_url);
        if (!url || typeof raw.driver_number !== 'number') continue;
        const info = drivers.find((d) => d.driverNumber === raw.driver_number);
        if (!info) continue;

        const matching = radioClips.filter((c) => c.driverNumber === raw.driver_number);
        let target = matching.find((c) => !c.recordingUrl);
        if (!target) {
          const fraction = list.length > 0 ? seq / list.length : 0;
          target = {
            id: `openf1-radio-${sessionKey}-${raw.driver_number}-${seq}`,
            driverNumber: raw.driver_number,
            timestampSec: fraction * TOTAL_DURATION,
            lap: clamp(1 + Math.floor(fraction * TOTAL_LAPS), 1, TOTAL_LAPS),
            recordingUrl: url,
            transcript: 'Team radio',
            durationSec: 4,
            source: 'openf1',
          };
          radioClips.push(target);
        } else {
          target.recordingUrl = url;
        }
        target.source = 'openf1';
        count++;
        seq++;
      }
      return count;
    } catch {
      return 0;
    }
  }

  async function loadOpenF1Session(sessionKey: number | 'preloaded'): Promise<RaceSessionMeta> {
    if (sessionKey === 'preloaded') {
      activeSession = PRELOADED_SESSION;
      return activeSession;
    }

    try {
      const [sessionRes, driversRes, stintsRes, controlRes] = await Promise.allSettled([
        fetchJson(`${OPENF1_BASE}/sessions?session_key=${sessionKey}`),
        fetchJson(`${OPENF1_BASE}/drivers?session_key=${sessionKey}`),
        fetchJson(`${OPENF1_BASE}/stints?session_key=${sessionKey}`),
        fetchJson(`${OPENF1_BASE}/race_control?session_key=${sessionKey}`),
      ]);

      let meta: RaceSessionMeta | null = null;
      if (
        sessionRes.status === 'fulfilled' &&
        Array.isArray(sessionRes.value) &&
        sessionRes.value.length > 0
      ) {
        meta = mapOpenF1Session(sessionRes.value[0] as OpenF1SessionRaw);
      }

      if (meta) {
        activeSession = meta;
        if (!sessions.some((s) => s.sessionKey === meta!.sessionKey)) sessions.unshift(meta);
      } else {
        activeSession = {
          ...PRELOADED_SESSION,
          sessionKey,
          source: 'openf1',
          label: `OpenF1 session ${sessionKey}`,
        };
      }

      if (driversRes.status === 'fulfilled' && Array.isArray(driversRes.value)) {
        for (const raw of driversRes.value as OpenF1DriverRaw[]) {
          const existing = drivers.find((d) => d.driverNumber === raw.driver_number);
          if (!existing) continue;
          if (raw.full_name) existing.fullName = raw.full_name;
          if (raw.name_acronym) existing.code = raw.name_acronym;
          if (raw.team_name) existing.teamName = raw.team_name;
          if (raw.team_colour) existing.teamColor = `#${raw.team_colour.replace(/^#/, '')}`;
        }
      }

      if (stintsRes.status === 'fulfilled' && Array.isArray(stintsRes.value)) {
        realStints = stintsRes.value as OpenF1StintRaw[];
        for (const sim of sims) {
          const list = realStints
            .filter(
              (st) =>
                st.driver_number === sim.info.driverNumber && typeof st.lap_start === 'number'
            )
            .sort((a, b) => (a.lap_start ?? 0) - (b.lap_start ?? 0));
          if (list.length > 0) {
            sim.stints = list.map((st) => ({
              startLap: Math.max(1, st.lap_start ?? 1),
              compound: normalizeCompound(st.compound),
            }));
          }
        }
      }

      if (controlRes.status === 'fulfilled' && Array.isArray(controlRes.value)) {
        realRaceControl = controlRes.value as OpenF1ControlRaw[];
      }

      // Blend in real team radio MP3s for the selected session.
      await hydrateRealOpenF1Radio(sessionKey);
      return activeSession;
    } catch {
      activeSession = PRELOADED_SESSION;
      return activeSession;
    }
  }

  return {
    getDrivers: () => drivers,
    getSessions: () => sessions.slice(),
    getActiveSession: () => activeSession,
    getKeyMoments: () => PRELOADED_KEY_MOMENTS.map((moment) => ({ ...moment })),
    getRadioClips: (driverNumber?: number) =>
      (driverNumber === undefined
        ? radioClips
        : radioClips.filter((clip) => clip.driverNumber === driverNumber)
      ).map((clip) => ({ ...clip })),
    getSnapshot,
    getDriverComparison,
    fetchOpenF1Sessions,
    hydrateRealOpenF1Radio,
    loadOpenF1Session,
  };
}
