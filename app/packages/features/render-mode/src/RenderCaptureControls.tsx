import type { ReactElement } from 'react';
import type { RenderSnapshotScale, RenderTurntableSpeed } from '@3da/core';
import {
  RENDER_SNAPSHOT_SCALES,
  RENDER_TURNTABLE_SPEEDS,
  type RenderModePrefs,
} from './renderModePresets';

export type RenderCaptureControlsProps = {
  readonly prefs: RenderModePrefs;
  readonly hasCarvedStock: boolean;
  readonly showCarvedStock: boolean;
  readonly cleanView: boolean;
  readonly turntablePlaying: boolean;
  readonly onToggleCarvedStock: () => void;
  readonly onToggleCleanView: () => void;
  readonly onToggleTurntable: () => void;
  readonly onSelectTurntableSpeed: (speed: RenderTurntableSpeed) => void;
  readonly onSelectSnapshotScale: (scale: RenderSnapshotScale) => void;
  readonly onCaptureSnapshot: () => void;
};

function RenderSpeedScalePills(p: RenderCaptureControlsProps): ReactElement {
  return (
    <>
      <div className="render-field">
        <span className="render-label">Turntable speed</span>
        <div className="render-pill-row">
          {RENDER_TURNTABLE_SPEEDS.map((spd) => (
            <button
              key={spd}
              type="button"
              className={`render-pill${p.prefs.turntableSpeed === spd ? ' render-pill--active' : ''}`}
              data-testid={`render-speed-${String(spd)}`}
              aria-pressed={p.prefs.turntableSpeed === spd}
              onClick={() => {
                p.onSelectTurntableSpeed(spd);
              }}
            >
              {String(spd)}×
            </button>
          ))}
        </div>
      </div>
      <div className="render-field">
        <span className="render-label">Snapshot scale</span>
        <div className="render-pill-row">
          {RENDER_SNAPSHOT_SCALES.map((sc) => (
            <button
              key={sc}
              type="button"
              className={`render-pill${p.prefs.snapshotScale === sc ? ' render-pill--active' : ''}`}
              data-testid={`render-scale-${String(sc)}x`}
              aria-pressed={p.prefs.snapshotScale === sc}
              onClick={() => {
                p.onSelectSnapshotScale(sc);
              }}
            >
              {String(sc)}× PNG
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

export function RenderCaptureControls(p: RenderCaptureControlsProps): ReactElement {
  return (
    <>
      {p.hasCarvedStock ? (
        <label className="render-check">
          <input
            type="checkbox"
            checked={p.showCarvedStock}
            data-testid="render-stock-toggle"
            onChange={p.onToggleCarvedStock}
          />
          <span>Show carved CAM stock</span>
        </label>
      ) : null}
      <RenderSpeedScalePills {...p} />
      <div className="render-actions">
        <button
          type="button"
          className={`render-btn${p.cleanView ? ' render-btn--active' : ''}`}
          data-testid="render-panel-clean-btn"
          onClick={p.onToggleCleanView}
        >
          Clean View
        </button>
        <button
          type="button"
          className={`render-btn${p.turntablePlaying ? ' render-btn--active' : ''}`}
          data-testid="render-panel-turntable-btn"
          onClick={p.onToggleTurntable}
        >
          {p.turntablePlaying ? 'Pause' : 'Turntable'}
        </button>
        <button
          type="button"
          className="render-btn render-btn--primary"
          data-testid="render-panel-snapshot-btn"
          onClick={p.onCaptureSnapshot}
        >
          Snapshot
        </button>
      </div>
    </>
  );
}
