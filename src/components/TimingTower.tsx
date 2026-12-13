import { useState } from 'react';
import { Radio } from 'lucide-react';
import type { DriverInfo, DriverRaceState, SectorStatus } from '../types/f1';
import { TYRE_COLORS } from '../types/f1';

export interface TimingTowerProps {
  drivers: DriverRaceState[];
  driversMap: Map<number, DriverInfo>;
  selectedDriverNumber: number | null;
  onSelectDriver: (driverNumber: number) => void;
  radioDriverNumbers: Set<number>;
  onPlayDriverRadio: (driverNumber: number) => void;
}

type GapMode = 'INTERVAL' | 'LEADER';

const SECTOR_COLORS: Record<SectorStatus, string> = {
  PURPLE: 'var(--sector-purple)',
  GREEN: 'var(--sector-green)',
  YELLOW: 'var(--sector-yellow)',
  NONE: 'rgba(100, 116, 139, 0.35)',
};

function fmtLapTime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '--:--.---';
  const minutes = Math.floor(sec / 60);
  const seconds = sec - minutes * 60;
  return `${minutes}:${seconds.toFixed(3).padStart(6, '0')}`;
}

function fmtGap(sec: number): string {
  if (!Number.isFinite(sec)) return '+--.---';
  return `+${sec.toFixed(3)}`;
}

export default function TimingTower({
  drivers,
  driversMap,
  selectedDriverNumber,
  onSelectDriver,
  radioDriverNumbers,
  onPlayDriverRadio,
}: TimingTowerProps) {
  const [gapMode, setGapMode] = useState<GapMode>('INTERVAL');
  const sorted = [...drivers].sort((a, b) => a.position - b.position);

  return (
    <aside
      className="f1-panel"
      style={{
        position: 'absolute',
        left: 14,
        top: 72,
        width: 312,
        maxHeight: 'calc(100vh - 200px)',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 6,
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '8px 10px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'rgba(2, 6, 23, 0.5)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 3, height: 13, borderRadius: 2, background: 'var(--f1-red)' }} />
          <span
            className="font-display"
            style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.14em', color: '#e2e8f0' }}
          >
            TIMING TOWER
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 2,
            padding: 2,
            borderRadius: 4,
            background: 'rgba(2, 6, 23, 0.7)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {(['INTERVAL', 'LEADER'] as const).map((mode) => {
            const active = gapMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setGapMode(mode)}
                style={{
                  border: 'none',
                  borderRadius: 3,
                  padding: '3px 6px',
                  cursor: 'pointer',
                  background: active ? 'rgba(225, 6, 0, 0.2)' : 'transparent',
                  color: active ? '#f87171' : '#64748b',
                  fontFamily: 'var(--font-display)',
                  fontSize: 8,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                {mode}
              </button>
            );
          })}
        </div>
      </div>

      {/* Column header */}
      <div
        className="font-mono-num"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          padding: '3px 8px',
          fontSize: 7,
          letterSpacing: '0.1em',
          color: '#475569',
          borderBottom: '1px solid rgba(148, 163, 184, 0.08)',
          textTransform: 'uppercase',
        }}
      >
        <span style={{ width: 16, textAlign: 'right' }}>P</span>
        <span style={{ width: 3 }} />
        <span style={{ width: 30 }}>DRV</span>
        <span style={{ flex: 1, textAlign: 'right' }}>{gapMode === 'LEADER' ? 'GAP' : 'INT'}</span>
        <span style={{ width: 52, textAlign: 'right' }}>LAST</span>
        <span style={{ width: 28, textAlign: 'center' }}>SEC</span>
        <span style={{ width: 16, textAlign: 'center' }}>TYR</span>
        <span style={{ width: 48, textAlign: 'right' }}>STINT</span>
        <span style={{ width: 16 }} />
      </div>

      {/* Rows */}
      <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
        {sorted.map((state) => {
          const info = driversMap.get(state.driverNumber);
          const teamColor = info?.teamColor ?? '#64748b';
          const selected = selectedDriverNumber === state.driverNumber;
          const hasRadio = radioDriverNumbers.has(state.driverNumber);
          const tyre = TYRE_COLORS[state.compound];
          const gapText =
            gapMode === 'LEADER'
              ? state.position === 1
                ? 'LEADER'
                : fmtGap(state.gapToLeaderSec)
              : state.position === 1
                ? 'LEADER'
                : fmtGap(state.intervalSec);

          return (
            <div
              key={state.driverNumber}
              role="button"
              tabIndex={0}
              onClick={() => onSelectDriver(state.driverNumber)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectDriver(state.driverNumber);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 8px',
                cursor: 'pointer',
                background: selected ? 'rgba(225, 6, 0, 0.14)' : 'transparent',
                boxShadow: selected ? 'inset 2px 0 0 var(--f1-red)' : 'none',
                borderBottom: '1px solid rgba(148, 163, 184, 0.07)',
                transition: 'background 100ms ease',
              }}
            >
              <span
                className="font-mono-num"
                style={{
                  width: 16,
                  textAlign: 'right',
                  fontSize: 11,
                  fontWeight: 700,
                  color: state.position === 1 ? '#f8fafc' : '#cbd5e1',
                }}
              >
                {state.position}
              </span>

              <span
                style={{
                  width: 3,
                  height: 18,
                  borderRadius: 1,
                  background: teamColor,
                  flexShrink: 0,
                }}
              />

              <span
                className="font-display"
                style={{
                  width: 30,
                  fontSize: 10.5,
                  fontWeight: 800,
                  letterSpacing: '0.03em',
                  color: '#f1f5f9',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {info?.code ?? `#${state.driverNumber}`}
              </span>

              <span
                className="font-mono-num"
                style={{
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'right',
                  fontSize: 9.5,
                  color: state.inPit ? '#fb923c' : '#94a3b8',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {state.inPit ? 'PIT' : gapText}
              </span>

              <span
                className="font-mono-num"
                style={{
                  width: 52,
                  textAlign: 'right',
                  fontSize: 9,
                  color: '#cbd5e1',
                  whiteSpace: 'nowrap',
                }}
              >
                {state.lastLapTimeSec === null ? '--:--.--' : fmtLapTime(state.lastLapTimeSec).slice(0, -1)}
              </span>

              <span style={{ width: 28, display: 'flex', gap: 2, justifyContent: 'center' }}>
                {state.sectorStatus.map((status, index) => (
                  <span
                    key={index}
                    title={`S${index + 1} · ${status}`}
                    style={{
                      width: 7,
                      height: 9,
                      borderRadius: 1.5,
                      background: SECTOR_COLORS[status],
                      boxShadow:
                        status === 'PURPLE' ? '0 0 5px rgba(184, 77, 255, 0.8)' : 'none',
                    }}
                  />
                ))}
              </span>

              <span
                title={`${tyre.label} · ${state.tyreAgeLaps} laps`}
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  border: `2px solid ${tyre.hex}`,
                  background: '#0b0f17',
                  color: tyre.hex,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 7.5,
                  fontWeight: 800,
                  fontFamily: 'var(--font-display)',
                  flexShrink: 0,
                  boxShadow: `0 0 5px ${tyre.hex}33`,
                }}
              >
                {tyre.short}
              </span>

              <span
                className="font-mono-num"
                style={{
                  width: 48,
                  textAlign: 'right',
                  fontSize: 8,
                  color: '#64748b',
                  whiteSpace: 'nowrap',
                }}
              >
                {state.tyreAgeLaps}L · {Math.round(state.tyreAgeSec / 60)}m
              </span>

              <span style={{ width: 16, display: 'flex', justifyContent: 'center' }}>
                {hasRadio && (
                  <button
                    type="button"
                    title="Play team radio"
                    onClick={(event) => {
                      event.stopPropagation();
                      onPlayDriverRadio(state.driverNumber);
                    }}
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 16,
                      height: 16,
                      padding: 0,
                      borderRadius: 3,
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: 'rgba(56, 189, 248, 0.1)',
                      color: '#38bdf8',
                      cursor: 'pointer',
                    }}
                  >
                    <Radio size={9} />
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
