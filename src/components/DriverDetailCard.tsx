import type { ReactNode } from 'react';
import { Play, Square, Video, X } from 'lucide-react';
import type { DriverInfo, DriverRaceState, TeamRadioClip } from '../types/f1';
import { TYRE_COLORS } from '../types/f1';

export interface DriverDetailCardProps {
  driver: DriverInfo;
  state: DriverRaceState;
  radioClips: TeamRadioClip[];
  playingClipId: string | null;
  waveformLevels: number[];
  onPlayClip: (clip: TeamRadioClip) => void;
  onStopRadio: () => void;
  onFollowCar: () => void;
  onClose: () => void;
}

const WAVE_BARS = 24;
const RPM_MAX = 15000;

function fmtDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

function fmtClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 7,
      }}
    >
      <span
        style={{
          fontSize: 9,
          letterSpacing: '0.16em',
          color: '#94a3b8',
          fontWeight: 700,
          textTransform: 'uppercase',
        }}
      >
        {children}
      </span>
      {right}
    </div>
  );
}

function MeterBar({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  const pct = clampPercent(value);
  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginBottom: 3,
          fontSize: 8,
          letterSpacing: '0.1em',
          color: '#94a3b8',
          fontWeight: 700,
        }}
      >
        <span>{label}</span>
        <span className="font-mono-num" style={{ color: '#e2e8f0' }}>
          {Math.round(pct)}%
        </span>
      </div>
      <div style={{ height: 8, borderRadius: 3, background: '#1e293b', overflow: 'hidden' }}>
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 3,
            background: color,
            boxShadow: `0 0 8px ${color}88`,
            transition: 'width 140ms ease',
          }}
        />
      </div>
    </div>
  );
}

function RpmLeds({ rpm }: { rpm: number }) {
  const leds = 15;
  const lit = Math.round(Math.min(1, Math.max(0, rpm / RPM_MAX)) * leds);
  return (
    <div style={{ display: 'flex', gap: 2, flex: 1 }}>
      {Array.from({ length: leds }, (_, index) => {
        const color = index < 6 ? '#00e676' : index < 11 ? '#ff2d2d' : '#3b82f6';
        const on = index < lit;
        return (
          <span
            key={index}
            style={{
              flex: 1,
              height: 10,
              borderRadius: 2,
              background: on ? color : '#1e293b',
              boxShadow: on ? `0 0 6px ${color}88` : 'none',
              transition: 'background 100ms linear',
            }}
          />
        );
      })}
    </div>
  );
}

export default function DriverDetailCard({
  driver,
  state,
  radioClips,
  playingClipId,
  waveformLevels,
  onPlayClip,
  onStopRadio,
  onFollowCar,
  onClose,
}: DriverDetailCardProps) {
  const tyre = TYRE_COLORS[state.compound];
  const playing = playingClipId !== null;
  const activeClip = radioClips.find((clip) => clip.id === playingClipId) ?? null;
  const badgeClip = activeClip ?? radioClips[0] ?? null;
  const isLiveMp3 = badgeClip?.source === 'openf1' && Boolean(badgeClip.recordingUrl);

  const bars = Array.from({ length: WAVE_BARS }, (_, index) => {
    const level = waveformLevels[index] ?? 0.15;
    return Math.max(0.08, Math.min(1, level));
  });

  return (
    <aside
      className="f1-panel"
      style={{
        position: 'absolute',
        right: 14,
        top: 72,
        width: 342,
        maxHeight: 'calc(100vh - 200px)',
        zIndex: 24,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 6,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          height: 3,
          background: `linear-gradient(90deg, ${driver.teamColor}, ${driver.accentColor})`,
          flexShrink: 0,
        }}
      />

      <div style={{ overflowY: 'auto', minHeight: 0 }}>
        {/* Header */}
        <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <div
              className="font-display"
              style={{
                fontSize: 28,
                fontWeight: 900,
                lineHeight: 1,
                color: driver.teamColor,
                fontStyle: 'italic',
                letterSpacing: '-0.04em',
              }}
            >
              {driver.driverNumber}
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                className="font-display"
                style={{
                  fontSize: 14,
                  fontWeight: 800,
                  letterSpacing: '0.02em',
                  color: '#f8fafc',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {driver.fullName}
              </div>
              <div
                style={{
                  fontSize: 9,
                  letterSpacing: '0.1em',
                  color: '#94a3b8',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {driver.teamName}
              </div>
            </div>

            <span
              className="font-display"
              style={{
                fontSize: 11,
                fontWeight: 800,
                padding: '3px 7px',
                borderRadius: 3,
                background: `${driver.teamColor}22`,
                border: `1px solid ${driver.teamColor}66`,
                color: driver.teamColor,
                flexShrink: 0,
              }}
            >
              P{state.position}
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close driver details"
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 20,
                height: 20,
                padding: 0,
                borderRadius: 3,
                border: '1px solid var(--border-subtle)',
                background: 'rgba(2, 6, 23, 0.6)',
                color: '#94a3b8',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={12} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '2px 6px',
                borderRadius: 3,
                border: `1px solid ${tyre.hex}55`,
                background: `${tyre.hex}14`,
                fontSize: 8.5,
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: tyre.hex,
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  border: `1.5px solid ${tyre.hex}`,
                  background: '#0b0f17',
                }}
              />
              {tyre.label.toUpperCase()}
            </span>

            <span className="font-mono-num" style={{ fontSize: 8.5, color: '#64748b' }}>
              {state.tyreAgeLaps} Laps · {fmtDuration(state.tyreAgeSec)}
            </span>

            <button
              type="button"
              onClick={onFollowCar}
              style={{
                marginLeft: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 7px',
                borderRadius: 3,
                border: '1px solid rgba(225, 6, 0, 0.55)',
                background: 'rgba(225, 6, 0, 0.13)',
                color: '#f87171',
                cursor: 'pointer',
                fontFamily: 'var(--font-display)',
                fontSize: 8.5,
                fontWeight: 800,
                letterSpacing: '0.1em',
              }}
            >
              <Video size={10} />
              FOLLOW
            </button>
          </div>
        </div>

        {/* Telemetry */}
        <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-subtle)' }}>
          <SectionLabel
            right={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 8, color: '#22c55e' }}>
                <span
                  className="animate-flag-pulse"
                  style={{ width: 5, height: 5, borderRadius: '50%', background: '#22c55e' }}
                />
                LIVE
              </span>
            }
          >
            Live Onboard Telemetry
          </SectionLabel>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
            <div style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
              <span
                className="font-mono-num"
                style={{ fontSize: 42, fontWeight: 800, lineHeight: 0.9, color: '#f8fafc' }}
              >
                {Math.round(state.telemetry.speedKph)}
              </span>
              <span style={{ fontSize: 8.5, letterSpacing: '0.12em', color: '#94a3b8', fontWeight: 700 }}>
                KM/H
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
              <div
                className="font-mono-num"
                style={{
                  width: 40,
                  height: 36,
                  display: 'grid',
                  placeItems: 'center',
                  borderRadius: 4,
                  background: '#0f172a',
                  border: '1px solid var(--border-strong)',
                  fontSize: 22,
                  fontWeight: 800,
                  color: '#f8fafc',
                }}
              >
                {state.telemetry.gear}
              </div>
              <span style={{ fontSize: 7.5, letterSpacing: '0.16em', color: '#64748b' }}>GEAR</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <span style={{ fontSize: 8, letterSpacing: '0.1em', color: '#64748b', fontWeight: 700 }}>
              RPM
            </span>
            <RpmLeds rpm={state.telemetry.rpm} />
            <span
              className="font-mono-num"
              style={{ fontSize: 8.5, color: '#cbd5e1', minWidth: 38, textAlign: 'right' }}
            >
              {Math.round(state.telemetry.rpm).toLocaleString('en-US')}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 9 }}>
            <MeterBar label="THROTTLE" value={state.telemetry.throttle} color="#00e676" />
            <MeterBar label="BRAKE" value={state.telemetry.brake} color="#ff2d2d" />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 9 }}>
            <span
              className="font-display"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 7px',
                borderRadius: 3,
                fontSize: 8.5,
                fontWeight: 800,
                letterSpacing: '0.08em',
                whiteSpace: 'nowrap',
                border: `1px solid ${state.telemetry.drsOpen ? '#10b981' : '#334155'}`,
                background: state.telemetry.drsOpen ? 'rgba(16, 185, 129, 0.16)' : 'rgba(15, 23, 42, 0.7)',
                color: state.telemetry.drsOpen ? '#34d399' : '#64748b',
                boxShadow: state.telemetry.drsOpen ? '0 0 14px rgba(16, 185, 129, 0.55)' : 'none',
                transition: 'all 140ms ease',
              }}
            >
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: state.telemetry.drsOpen ? '#34d399' : '#475569',
                }}
              />
              {state.telemetry.drsOpen ? 'DRS OPEN' : 'DRS CLOSED'}
            </span>

            <div style={{ flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 7.5,
                  letterSpacing: '0.1em',
                  color: '#64748b',
                  fontWeight: 700,
                  marginBottom: 2,
                }}
              >
                <span>ERS DEPLOY</span>
                <span className="font-mono-num" style={{ color: '#e2e8f0' }}>
                  {Math.round(clampPercent(state.telemetry.ersDeploy))}%
                </span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: '#1e293b', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${clampPercent(state.telemetry.ersDeploy)}%`,
                    borderRadius: 3,
                    background: 'linear-gradient(90deg, #ffd600, #00e676)',
                    transition: 'width 140ms ease',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Team radio */}
        <div style={{ padding: '10px 12px' }}>
          <SectionLabel
            right={
              <span
                className="font-mono-num"
                style={{
                  padding: '2px 5px',
                  borderRadius: 2,
                  fontSize: 7,
                  letterSpacing: '0.08em',
                  fontWeight: 700,
                  border: `1px solid ${isLiveMp3 ? 'rgba(56, 189, 248, 0.5)' : 'rgba(148, 163, 184, 0.3)'}`,
                  background: isLiveMp3 ? 'rgba(56, 189, 248, 0.12)' : 'rgba(148, 163, 184, 0.08)',
                  color: isLiveMp3 ? '#38bdf8' : '#94a3b8',
                }}
              >
                {isLiveMp3 ? 'OPENF1 LIVE MP3' : 'RADIO SIM'}
              </span>
            }
          >
            Team Radio
          </SectionLabel>

          {/* Waveform */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: 2,
              height: 34,
              padding: '4px 6px',
              borderRadius: 4,
              background: 'rgba(2, 6, 23, 0.55)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {bars.map((level, index) => {
              const color = index < 16 ? '#00e676' : index < 21 ? '#ffd600' : '#ff2d2d';
              return (
                <span
                  key={index}
                  style={{
                    flex: 1,
                    height: `${Math.max(8, level * 100)}%`,
                    borderRadius: 1,
                    background: color,
                    opacity: playing ? 1 : 0.32,
                    boxShadow: playing ? `0 0 4px ${color}66` : 'none',
                    transition: 'height 110ms ease, opacity 110ms ease',
                  }}
                />
              );
            })}
          </div>

          {/* Transport */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 7 }}>
            <button
              type="button"
              disabled={radioClips.length === 0}
              onClick={() => {
                const clip = activeClip ?? radioClips[0];
                if (clip) onPlayClip(clip);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 9px',
                borderRadius: 3,
                border: '1px solid rgba(0, 230, 118, 0.5)',
                background: 'rgba(0, 230, 118, 0.12)',
                color: '#00e676',
                cursor: radioClips.length === 0 ? 'not-allowed' : 'pointer',
                opacity: radioClips.length === 0 ? 0.4 : 1,
                fontFamily: 'var(--font-display)',
                fontSize: 8.5,
                fontWeight: 800,
                letterSpacing: '0.08em',
              }}
            >
              <Play size={10} />
              PLAY
            </button>

            <button
              type="button"
              onClick={onStopRadio}
              disabled={!playing}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 9px',
                borderRadius: 3,
                border: '1px solid var(--border-subtle)',
                background: 'rgba(2, 6, 23, 0.6)',
                color: playing ? '#e2e8f0' : '#475569',
                cursor: playing ? 'pointer' : 'not-allowed',
                fontFamily: 'var(--font-display)',
                fontSize: 8.5,
                fontWeight: 800,
                letterSpacing: '0.08em',
              }}
            >
              <Square size={9} />
              STOP
            </button>

            <span className="font-mono-num" style={{ marginLeft: 'auto', fontSize: 8, color: '#64748b' }}>
              {activeClip ? fmtClock(activeClip.timestampSec) : '--:--'} ·{' '}
              {activeClip ? `L${activeClip.lap}` : 'NO CLIP'}
            </span>
          </div>

          {/* Transcript */}
          <div
            style={{
              marginTop: 7,
              minHeight: 52,
              padding: '6px 8px',
              borderRadius: 4,
              background: 'rgba(2, 6, 23, 0.55)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            {activeClip ? (
              <>
                <div style={{ fontSize: 9, lineHeight: 1.35 }}>
                  <span style={{ color: driver.teamColor, fontWeight: 800 }}>{driver.code}: </span>
                  <span style={{ color: '#e2e8f0' }}>{activeClip.transcript}</span>
                </div>
                {activeClip.engineerTranscript && (
                  <div style={{ fontSize: 9, lineHeight: 1.35 }}>
                    <span style={{ color: '#94a3b8', fontWeight: 800 }}>ENGINEER: </span>
                    <span style={{ color: '#94a3b8' }}>{activeClip.engineerTranscript}</span>
                  </div>
                )}
              </>
            ) : (
              <span style={{ fontSize: 9, color: '#64748b' }}>
                Select a radio clip to play and read the transcript.
              </span>
            )}
          </div>

          {/* Clip list */}
          <div style={{ marginTop: 7, maxHeight: 128, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
            {radioClips.map((clip) => {
              const isActive = clip.id === playingClipId;
              return (
                <button
                  key={clip.id}
                  type="button"
                  onClick={() => onPlayClip(clip)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    width: '100%',
                    textAlign: 'left',
                    padding: '4px 6px',
                    borderRadius: 3,
                    cursor: 'pointer',
                    border: `1px solid ${isActive ? 'rgba(225, 6, 0, 0.55)' : 'rgba(148, 163, 184, 0.12)'}`,
                    background: isActive ? 'rgba(225, 6, 0, 0.12)' : 'rgba(2, 6, 23, 0.4)',
                    color: '#cbd5e1',
                    fontSize: 8.5,
                  }}
                >
                  <span
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 13,
                      height: 13,
                      borderRadius: '50%',
                      background: isActive ? 'var(--f1-red)' : 'rgba(148, 163, 184, 0.18)',
                      color: isActive ? '#fff' : '#94a3b8',
                      flexShrink: 0,
                    }}
                  >
                    {isActive ? <Square size={6} /> : <Play size={6} />}
                  </span>
                  <span className="font-mono-num" style={{ fontSize: 7.5, color: '#64748b', flexShrink: 0 }}>
                    L{clip.lap} {fmtClock(clip.timestampSec)}
                  </span>
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    {clip.transcript}
                  </span>
                  <span
                    className="font-mono-num"
                    style={{ fontSize: 7, color: clip.source === 'openf1' ? '#38bdf8' : '#64748b', flexShrink: 0 }}
                  >
                    {clip.source === 'openf1' ? 'OF1' : 'SIM'}
                  </span>
                </button>
              );
            })}
            {radioClips.length === 0 && (
              <span style={{ fontSize: 8.5, color: '#475569', padding: '2px 4px' }}>
                No team radio available for this driver.
              </span>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
