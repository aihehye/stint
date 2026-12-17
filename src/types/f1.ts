export type TyreCompound = 'SOFT' | 'MEDIUM' | 'HARD' | 'INTERMEDIATE' | 'WET' | 'UNKNOWN';

export type TrackFlag = 'GREEN' | 'YELLOW' | 'DOUBLE_YELLOW' | 'VSC' | 'SAFETY_CAR' | 'RED' | 'CHECKERED';

export type SectorStatus = 'PURPLE' | 'GREEN' | 'YELLOW' | 'NONE';

export type TeamId =
  | 'red_bull'
  | 'ferrari'
  | 'mercedes'
  | 'mclaren'
  | 'aston_martin'
  | 'alpine'
  | 'williams'
  | 'rb'
  | 'sauber'
  | 'haas'
  | 'custom';

export type CameraMode = 'TOP_DOWN' | 'ORBIT' | 'FOLLOW_CAR' | 'CORNER_CAM' | 'ONBOARD' | 'TYRES';

export interface DriverInfo {
  driverNumber: number;
  code: string;
  fullName: string;
  teamId: TeamId;
  teamName: string;
  teamColor: string;
  accentColor: string;
  secondaryColor: string;
  helmetColor: string;
  headshotUrl?: string;
}

export interface DriverTelemetry {
  speedKph: number;
  rpm: number;
  gear: number; // 1..8
  throttle: number; // 0..100
  brake: number; // 0..100
  drsOpen: boolean;
  ersDeploy: number; // 0..100
}

export interface DriverRaceState {
  driverNumber: number;
  position: number;
  lap: number;
  /** Normalized progress around current lap in [0, 1) */
  trackProgress: number;
  /** Lateral offset from centerline in meters (-left, +right) */
  lateralOffset: number;
  /** World space [x, y, z] in meters */
  worldPos: [number, number, number];
  /** Heading in radians around Y axis (atan2(dx, dz)) */
  headingRad: number;
  /** Pitch in radians from elevation slope */
  pitchRad: number;
  /** Accumulated wheel spin in radians */
  wheelSpinRad: number;
  gapToLeaderSec: number;
  intervalSec: number;
  lastLapTimeSec: number | null;
  bestLapTimeSec: number | null;
  sectorTimes: [number | null, number | null, number | null];
  sectorStatus: [SectorStatus, SectorStatus, SectorStatus];
  compound: TyreCompound;
  tyreAgeLaps: number;
  tyreAgeSec: number;
  stintNumber: number;
  inPit: boolean;
  pitRoute?: boolean;
  pit?: {
    oldTyre: TyreCompound;
    newTyre: TyreCompound;
    elapsed: number;
    lane: number;
    service: number;
    progress: number;
    estimated: boolean;
    box: [number, number, number];
    yaw: number;
  };
  pitStops: number;
  telemetry: DriverTelemetry;
  hasUnreadRadio?: boolean;
}

export interface TeamRadioClip {
  id: string;
  driverNumber: number;
  timestampSec: number;
  lap: number;
  /** Real OpenF1 .mp3 URL if available, or null when using radio fallback */
  recordingUrl: string | null;
  transcript: string;
  engineerTranscript?: string;
  durationSec: number;
  source: 'openf1' | 'fallback';
}

export interface KeyMoment {
  id: string;
  timeSec: number;
  lap: number;
  title: string;
  description: string;
  type: 'OVERTAKE' | 'FLAG' | 'PIT' | 'RADIO' | 'FASTEST_LAP';
  focusDriverNumber?: number;
}

export interface CircuitPoint {
  x: number;
  y: number;
  z: number;
  /** Normalized lap progress [0, 1) */
  s: number;
  /** Track width in meters at this point */
  width: number;
  /** Banking angle in radians */
  banking?: number;
  /** Reference racing speed in km/h (used for heatmap & sim) */
  speedRef: number;
  /** Reference throttle 0..100 */
  throttleRef: number;
  /** Reference brake 0..100 */
  brakeRef: number;
  drs?: boolean;
  sector: 1 | 2 | 3;
}

export interface CircuitCorner {
  number: number;
  name: string;
  s: number;
  x: number;
  y: number;
  z: number;
  brakingStartS: number;
  apexS: number;
  exitS: number;
  minSpeedKph: number;
  gear: number;
  camPos: [number, number, number];
  camLookAt: [number, number, number];
}

export interface DrsZone {
  id: string;
  name: string;
  detectionS: number;
  startS: number;
  endS: number;
}

export interface BrakingZone {
  id: string;
  cornerNumber: number;
  startS: number;
  endS: number;
  peakG: number;
  entrySpeedKph: number;
  apexSpeedKph: number;
}

export interface CircuitDefinition {
  id: string;
  name: string;
  country: string;
  lengthMeters: number;
  totalLaps: number;
  points: CircuitPoint[];
  pitLanePoints: { x: number; y: number; z: number }[];
  corners: CircuitCorner[];
  drsZones: DrsZone[];
  brakingZones: BrakingZone[];
  startFinishS: number;
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    radius: number;
  };
}

export interface RaceSessionMeta {
  sessionKey: number | 'preloaded';
  label: string;
  meetingName: string;
  circuitId: string;
  year: number;
  dateLabel: string;
  source: 'openf1' | 'preloaded';
  isLive?: boolean;
  totalDurationSec: number;
  totalLaps: number;
}

export interface DriverComparisonSample {
  s: number;
  lateralOffsetA: number;
  lateralOffsetB: number;
  speedA: number;
  speedB: number;
  brakeA: number;
  brakeB: number;
  throttleA: number;
  throttleB: number;
  /** Positive means Driver A is ahead by deltaSec */
  deltaSec: number;
}

export interface DriverComparisonData {
  driverA: number;
  driverB: number;
  lap: number;
  samples: DriverComparisonSample[];
  cornerDeltas: {
    cornerNumber: number;
    cornerName: string;
    deltaSec: number;
    brakingDiffMeters: number;
    apexSpeedDiffKph: number;
  }[];
}

export interface AnalysisOverlays {
  showSpeedHeatmap: boolean;
  showBrakingZones: boolean;
  showDrsZones: boolean;
  showCornerMarkers: boolean;
  showRacingLineComparison: boolean;
  compareDriverA: number | null;
  compareDriverB: number | null;
}

export interface RaceSnapshot {
  sessionTimeSec: number;
  totalDurationSec: number;
  currentLap: number;
  totalLaps: number;
  flag: TrackFlag;
  flagMessage: string;
  drivers: DriverRaceState[];
  activeRadioClips: TeamRadioClip[];
}

export const TYRE_COLORS: Record<TyreCompound, { hex: string; label: string; short: string }> = {
  UNKNOWN: { hex: '#89909e', label: 'Unknown', short: '?' },
  SOFT: { hex: '#ff2d2d', label: 'Soft', short: 'S' },
  MEDIUM: { hex: '#ffd12a', label: 'Medium', short: 'M' },
  HARD: { hex: '#f1f5f9', label: 'Hard', short: 'H' },
  INTERMEDIATE: { hex: '#22c55e', label: 'Inter', short: 'I' },
  WET: { hex: '#3b82f6', label: 'Wet', short: 'W' },
};

export const FLAG_META: Record<TrackFlag, { label: string; bg: string; fg: string; border: string }> = {
  GREEN: { label: 'GREEN FLAG', bg: '#052e16', fg: '#4ade80', border: '#22c55e' },
  YELLOW: { label: 'YELLOW FLAG', bg: '#422006', fg: '#facc15', border: '#eab308' },
  DOUBLE_YELLOW: { label: 'DOUBLE YELLOW', bg: '#451a03', fg: '#fde047', border: '#f59e0b' },
  VSC: { label: 'VIRTUAL SAFETY CAR', bg: '#422006', fg: '#fde047', border: '#facc15' },
  SAFETY_CAR: { label: 'SAFETY CAR', bg: '#713f12', fg: '#fef08a', border: '#facc15' },
  RED: { label: 'RED FLAG', bg: '#450a0a', fg: '#f87171', border: '#ef4444' },
  CHECKERED: { label: 'CHEQUERED FLAG', bg: '#0f172a', fg: '#f8fafc', border: '#cbd5e1' },
};
