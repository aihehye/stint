import { MapPin, X } from 'lucide-react';
import type { AnalysisOverlays, DriverComparisonData, DriverInfo } from '../types/f1';

export interface CircuitAnalysisPanelProps {
  overlays: AnalysisOverlays;
  onChangeOverlays: (next: AnalysisOverlays) => void;
  drivers: DriverInfo[];
  comparison: DriverComparisonData | null;
  onFocusCorner: (cornerNumber: number) => void;
  onClose: () => void;
}

type OverlayKey =
  | 'showSpeedHeatmap'
  | 'showBrakingZones'
  | 'showDrsZones'
  | 'showCornerMarkers'
  | 'showRacingLineComparison';

const OVERLAY_ITEMS: { key: OverlayKey; label: string; hint: string; color: string }[] = [
  { key: 'showSpeedHeatmap', label: 'Speed Heatmap', hint: 'Track speed gradient', color: '#ff2d2d' },
  { key: 'showBrakingZones', label: 'Braking Zones', hint: 'Heavy braking markers', color: '#f97316' },
  { key: 'showDrsZones', label: 'DRS Zones', hint: 'Recorded activation', color: '#22c55e' },
  { key: 'showCornerMarkers', label: 'Corner Markers', hint: 'Reference braking points', color: '#38bdf8' },
  { key: 'showRacingLineComparison', label: 'Racing Line Comparison', hint: 'A vs B line overlay', color: '#b84dff' },
];

const selectStyle = {
  width: '100%',
  appearance: 'none' as const,
  WebkitAppearance: 'none' as const,
  background: 'rgba(2, 6, 23, 0.72)',
  color: '#e2e8f0',
  border: '1px solid var(--border-subtle)',
  borderRadius: 4,
  padding: '5px 8px',
  fontFamily: 'var(--font-display)',
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: '0.03em',
  cursor: 'pointer',
  colorScheme: 'dark' as const,
};

function Toggle({
  checked,
  onChange,
  label,
  hint,
  color,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint: string;
  color: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        width: '100%',
        padding: '4px 0',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        textAlign: 'left',
      }}
    >
      <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span
          className="font-display"
          style={{ fontSize: 10, fontWeight: 700, color: checked ? '#e2e8f0' : '#94a3b8', letterSpacing: '0.03em' }}
        >
          {label}
        </span>
        <span style={{ fontSize: 7.5, color: '#475569', letterSpacing: '0.04em' }}>{hint}</span>
      </span>
      <span
        style={{
          position: 'relative',
          width: 28,
          height: 15,
          borderRadius: 999,
          flexShrink: 0,
          background: checked ? color : '#1e293b',
          boxShadow: checked ? `0 0 8px ${color}66` : 'none',
          transition: 'background 140ms ease',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: checked ? 15 : 2,
            width: 11,
            height: 11,
            borderRadius: '50%',
            background: checked ? '#fff' : '#64748b',
            transition: 'left 140ms ease',
          }}
        />
      </span>
    </button>
  );
}

function deltaColor(value: number): string {
  if (value < -0.0001) return 'var(--sector-green)';
  if (value > 0.0001) return '#f87171';
  return '#94a3b8';
}

export default function CircuitAnalysisPanel({
  overlays,
  onChangeOverlays,
  drivers,
  comparison,
  onFocusCorner,
  onClose,
}: CircuitAnalysisPanelProps) {
  const driverA = comparison ? drivers.find((d) => d.driverNumber === comparison.driverA) : undefined;
  const driverB = comparison ? drivers.find((d) => d.driverNumber === comparison.driverB) : undefined;
  const colorA = driverA?.teamColor ?? '#e10600';
  const colorB = driverB?.teamColor ?? '#38bdf8';

  const samples = comparison?.samples ?? [];
  const speeds = samples.flatMap((sample) => [sample.speedA, sample.speedB]);
  const maxSpeed = speeds.length ? Math.max(...speeds) : 320;
  const minSpeed = speeds.length ? Math.min(...speeds) : 60;
  const range = Math.max(1, maxSpeed - minSpeed);

  const lineFor = (key: 'speedA' | 'speedB'): string =>
    samples
      .map(
        (sample) =>
          `${(8 + sample.s * 284).toFixed(1)},${(98 - ((sample[key] - minSpeed) / range) * 86).toFixed(1)}`,
      )
      .join(' ');

  const hasComparison = Boolean(comparison && samples.length > 1);

  return (
    <aside
      className="f1-panel"
      style={{
        position: 'absolute',
        right: 14,
        top: 72,
        width: 384,
        maxHeight: 'calc(100vh - 200px)',
        zIndex: 22,
        borderRadius: 6,
        overflowY: 'auto',
        padding: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 3, height: 13, borderRadius: 2, background: 'var(--f1-red)' }} />
          <span
            className="font-display"
            style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.14em', color: '#e2e8f0' }}
          >
            CIRCUIT ANALYSIS
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close circuit analysis"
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
          }}
        >
          <X size={12} />
        </button>
      </div>

      {/* Overlay switches */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          padding: '2px 8px',
          borderRadius: 4,
          background: 'rgba(2, 6, 23, 0.35)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {OVERLAY_ITEMS.map((item) => (
          <Toggle
            key={item.key}
            checked={overlays[item.key]}
            onChange={(next) => onChangeOverlays({ ...overlays, [item.key]: next })}
            label={item.label}
            hint={item.hint}
            color={item.color}
          />
        ))}
      </div>

      {/* Head-to-head */}
      <div style={{ marginTop: 12 }}>
        <div
          className="font-display"
          style={{
            fontSize: 9,
            fontWeight: 800,
            letterSpacing: '0.14em',
            color: '#94a3b8',
            marginBottom: 6,
          }}
        >
          HEAD-TO-HEAD COMPARISON
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <div>
            <div style={{ fontSize: 7.5, letterSpacing: '0.12em', color: colorA, marginBottom: 2, fontWeight: 700 }}>
              DRIVER A
            </div>
            <select
              aria-label="Comparison driver A"
              value={overlays.compareDriverA ?? ''}
              onChange={(event) =>
                onChangeOverlays({
                  ...overlays,
                  compareDriverA: event.target.value ? Number(event.target.value) : null,
                })
              }
              style={{ ...selectStyle, borderColor: `${colorA}55` }}
            >
              <option value="">Select driver…</option>
              {drivers.map((driver) => (
                <option key={driver.driverNumber} value={driver.driverNumber}>
                  {driver.code} · {driver.driverNumber}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div style={{ fontSize: 7.5, letterSpacing: '0.12em', color: colorB, marginBottom: 2, fontWeight: 700 }}>
              DRIVER B
            </div>
            <select
              aria-label="Comparison driver B"
              value={overlays.compareDriverB ?? ''}
              onChange={(event) =>
                onChangeOverlays({
                  ...overlays,
                  compareDriverB: event.target.value ? Number(event.target.value) : null,
                })
              }
              style={{ ...selectStyle, borderColor: `${colorB}55` }}
            >
              <option value="">Select driver…</option>
              {drivers.map((driver) => (
                <option key={driver.driverNumber} value={driver.driverNumber}>
                  {driver.code} · {driver.driverNumber}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Speed trace */}
        <div
          style={{
            marginTop: 8,
            padding: '6px 8px 4px',
            borderRadius: 4,
            background: 'rgba(2, 6, 23, 0.55)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
            <span style={{ fontSize: 7.5, letterSpacing: '0.1em', color: '#64748b' }}>SPEED TRACE (KM/H)</span>
            <span style={{ display: 'flex', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 7.5, color: '#94a3b8' }}>
                <span style={{ width: 8, height: 2, background: colorA, borderRadius: 1 }} />
                {driverA?.code ?? 'A'}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 7.5, color: '#94a3b8' }}>
                <span style={{ width: 8, height: 2, background: colorB, borderRadius: 1 }} />
                {driverB?.code ?? 'B'}
              </span>
            </span>
          </div>

          {hasComparison ? (
            <svg viewBox="0 0 300 108" preserveAspectRatio="none" style={{ width: '100%', height: 96, display: 'block' }}>
              {[0.25, 0.5, 0.75].map((fraction) => (
                <line
                  key={fraction}
                  x1={8}
                  x2={292}
                  y1={98 - fraction * 86}
                  y2={98 - fraction * 86}
                  stroke="rgba(148, 163, 184, 0.12)"
                  strokeWidth={1}
                />
              ))}
              <polyline
                points={lineFor('speedB')}
                fill="none"
                stroke={colorB}
                strokeWidth={1.6}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={0.9}
              />
              <polyline
                points={lineFor('speedA')}
                fill="none"
                stroke={colorA}
                strokeWidth={1.6}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <text x={10} y={12} fill="#475569" fontSize={7} fontFamily="monospace">
                {Math.round(maxSpeed)}
              </text>
              <text x={10} y={104} fill="#475569" fontSize={7} fontFamily="monospace">
                {Math.round(minSpeed)}
              </text>
            </svg>
          ) : (
            <div
              style={{
                height: 96,
                display: 'grid',
                placeItems: 'center',
                fontSize: 8.5,
                color: '#475569',
                textAlign: 'center',
                padding: '0 18px',
                lineHeight: 1.5,
              }}
            >
              Select two drivers to render the speed trace and corner deltas.
            </div>
          )}
        </div>

        {/* Corner deltas */}
        {comparison && (
          <div style={{ marginTop: 8 }}>
            <div
              className="font-mono-num"
              style={{
                display: 'grid',
                gridTemplateColumns: '1.5fr 0.8fr 0.9fr 0.9fr',
                gap: 4,
                padding: '0 4px 3px',
                fontSize: 7,
                letterSpacing: '0.08em',
                color: '#475569',
                textTransform: 'uppercase',
              }}
            >
              <span>Corner</span>
              <span style={{ textAlign: 'right' }}>Δ Time</span>
              <span style={{ textAlign: 'right' }}>Brake</span>
              <span style={{ textAlign: 'right' }}>Apex</span>
            </div>

            <div style={{ maxHeight: 168, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
              {comparison.cornerDeltas.map((corner) => (
                <div
                  key={corner.cornerNumber}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.5fr 0.8fr 0.9fr 0.9fr',
                    gap: 4,
                    alignItems: 'center',
                    padding: '2px 4px',
                    borderRadius: 2,
                    borderBottom: '1px solid rgba(148, 163, 184, 0.06)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onFocusCorner(corner.cornerNumber)}
                    title={`Focus corner camera on T${corner.cornerNumber}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 3,
                      minWidth: 0,
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      color: '#cbd5e1',
                      cursor: 'pointer',
                      fontSize: 8.5,
                      textAlign: 'left',
                    }}
                  >
                    <MapPin size={8} color="#64748b" style={{ flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      T{corner.cornerNumber} {corner.cornerName}
                    </span>
                  </button>

                  <span
                    className="font-mono-num"
                    style={{ textAlign: 'right', fontSize: 8.5, color: deltaColor(corner.deltaSec) }}
                  >
                    {corner.deltaSec > 0 ? '+' : ''}
                    {corner.deltaSec.toFixed(2)}s
                  </span>

                  <span
                    className="font-mono-num"
                    style={{
                      textAlign: 'right',
                      fontSize: 8,
                      color: corner.brakingDiffMeters <= 0 ? 'var(--sector-green)' : '#f87171',
                    }}
                  >
                    {corner.brakingDiffMeters > 0 ? '+' : ''}
                    {corner.brakingDiffMeters.toFixed(0)}m {corner.brakingDiffMeters <= 0 ? 'later' : 'earlier'}
                  </span>

                  <span
                    className="font-mono-num"
                    style={{
                      textAlign: 'right',
                      fontSize: 8,
                      color: corner.apexSpeedDiffKph >= 0 ? 'var(--sector-green)' : '#f87171',
                    }}
                  >
                    {corner.apexSpeedDiffKph > 0 ? '+' : ''}
                    {corner.apexSpeedDiffKph.toFixed(0)} km/h
                  </span>
                </div>
              ))}
              {comparison.cornerDeltas.length === 0 && (
                <span style={{ fontSize: 8.5, color: '#475569', padding: '6px 4px' }}>
                  No corner deltas available for this lap.
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
