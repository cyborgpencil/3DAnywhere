import type { ReactElement } from 'react';
import { cameraSupported } from '../camera';
import type { MeasureHostPorts } from '../hostPorts';
import { withCalibrateStep, withTool, type MeasureStore } from '../measureStore';
import { MEASURE_TOOL_SPECS, canFinishTool } from '../measureTools';
import type { MeasureState } from '../measureTypes';
import { MEASURE_SNAP_OPTIONS, MEASURE_UNIT_OPTIONS } from '../units';
import { useDeviceTilt } from '../useDeviceTilt';
import { AutoDetectSection } from './AutoDetectSection';
import { CalibrateBody } from './CalibrationFields';
import { LensCalibrationSection } from './LensCalibrationSection';
import { MeasureExtrasSection } from './MeasureExtrasSection';
import { ScanScalePanel } from './ScanScalePanel';
import './measurePanels.css';

export type MeasureSetupPanelProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly ports?: MeasureHostPorts | undefined;
  readonly lastMeasureMm?: number | null | undefined;
  readonly onFinish: () => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function PhotoSection(props: MeasureSetupPanelProps): ReactElement {
  const { store, state } = props;
  const canCamera = cameraSupported();
  return (
    <div className="meas-actions">
      <button
        type="button"
        className={`meas-btn${state.cameraOn ? ' meas-btn--on' : ''}`}
        data-testid="measure-camera"
        disabled={!canCamera}
        title={canCamera ? 'Live camera' : 'Camera needs HTTPS and a camera; use Open photo'}
        onClick={() => store.command('camera')}
      >
        Camera
      </button>
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-open-photo"
        onClick={() => store.command('openPhoto')}
      >
        Open photo
      </button>
      <button
        type="button"
        className="meas-btn meas-btn--primary"
        data-testid="measure-freeze"
        disabled={!state.cameraOn}
        onClick={() => store.command('freeze')}
      >
        Freeze
      </button>
    </div>
  );
}

function CalibrateSection(props: MeasureSetupPanelProps): ReactElement {
  const { store, state, onToast } = props;
  const cal = state.calibration;
  return (
    <>
      {!state.photo ? (
        <p className="meas-hint">Open a photo first.</p>
      ) : state.step === 'calibrate' ? (
        <CalibrateBody store={store} state={state} />
      ) : (
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-recalibrate"
          onClick={() => {
            store.update(withCalibrateStep);
          }}
        >
          Recalibrate
        </button>
      )}
      <p className="meas-scale" data-testid="measure-scale">
        {cal
          ? `Scale: ${cal.mmPerPx.toFixed(4)} mm/px \u00b1${cal.confidenceMm.toFixed(2)} mm`
          : 'Scale: not set'}
      </p>
      <label className="meas-row">
        Parallax Z (mm)
        <input
          type="number"
          step="0.5"
          className="meas-input meas-input--small"
          data-testid="measure-parallax-z"
          value={state.parallaxZMm}
          onChange={(event) => {
            const v = Number(event.target.value);
            store.update((s) => ({ ...s, parallaxZMm: Number.isFinite(v) ? v : 0 }));
          }}
        />
      </label>
      <label className="meas-row">
        Cam height (mm)
        <input
          type="number"
          min="10"
          step="10"
          className="meas-input meas-input--small"
          data-testid="measure-camera-height"
          value={state.cameraHeightMm}
          onChange={(event) => {
            const v = Number(event.target.value);
            store.update((s) => ({
              ...s,
              cameraHeightMm: Number.isFinite(v) && v > 0 ? v : s.cameraHeightMm,
            }));
          }}
        />
      </label>
      <LensCalibrationSection store={store} state={state} onToast={onToast} />
    </>
  );
}

function UnitRows(props: MeasureSetupPanelProps): ReactElement {
  const { store, state } = props;
  return (
    <>
      <div className="meas-row">
        <span>Units</span>
        <div className="meas-seg" role="group" aria-label="Units">
          {MEASURE_UNIT_OPTIONS.map((u) => (
            <button
              key={u.id}
              type="button"
              data-testid={`measure-unit-${u.id}`}
              aria-pressed={state.unit === u.id}
              className={`meas-seg__btn${state.unit === u.id ? ' meas-seg__btn--active' : ''}`}
              onClick={() => {
                store.update((s) => ({ ...s, unit: u.id }));
              }}
            >
              {u.label}
            </button>
          ))}
        </div>
      </div>
      <label className="meas-row">
        Snap
        <select
          className="meas-select"
          data-testid="measure-snap"
          value={state.snap}
          onChange={(event) => {
            const next = MEASURE_SNAP_OPTIONS.find((o) => o.id === event.target.value);
            if (next) store.update((s) => ({ ...s, snap: next.id }));
          }}
        >
          {MEASURE_SNAP_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="meas-row meas-row--check">
        Edge snap
        <input
          type="checkbox"
          data-testid="measure-edge-snap"
          checked={state.edgeSnap}
          onChange={(event) => {
            store.update((s) => ({ ...s, edgeSnap: event.target.checked }));
          }}
        />
      </label>
    </>
  );
}

function ToolSection(props: MeasureSetupPanelProps): ReactElement {
  const { store, state, onFinish } = props;
  const spec = MEASURE_TOOL_SPECS.find((t) => t.id === state.tool);
  return (
    <>
      <div className="meas-toolstrip" role="toolbar" aria-label="Measuring tools">
        {MEASURE_TOOL_SPECS.map((t) => (
          <button
            key={t.id}
            type="button"
            title={t.hint}
            data-testid={`measure-tool-${t.id}`}
            aria-pressed={state.tool === t.id}
            disabled={!state.calibration}
            className={`meas-seg__btn${state.tool === t.id ? ' meas-seg__btn--active' : ''}`}
            onClick={() => {
              store.update((s) => withTool(s, t.id));
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {state.tool === 'note' ? (
        <label className="meas-row">
          Note text
          <input
            type="text"
            className="meas-input"
            placeholder="Callout label"
            data-testid="measure-note-input"
            value={state.noteText}
            onChange={(event) => {
              store.update((s) => ({ ...s, noteText: event.target.value }));
            }}
          />
        </label>
      ) : null}
      <p className="meas-hint">
        {!state.calibration
          ? 'Set the scale to unlock the tools.'
          : (spec?.hint ?? 'Choose a tool.')}
      </p>
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-finish"
          disabled={!state.tool || !canFinishTool(state.tool, state.pending.length)}
          onClick={onFinish}
        >
          Finish
        </button>
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-undo-pick"
          disabled={state.pending.length === 0}
          onClick={() => {
            store.update((s) => ({ ...s, pending: s.pending.slice(0, -1) }));
          }}
        >
          Undo pick
        </button>
      </div>
    </>
  );
}

/** Left panel: photo source, calibration steps, corrections, scan scale, units, and measuring tools. */
export function MeasureSetupPanel(props: MeasureSetupPanelProps): ReactElement {
  const { state, ports, lastMeasureMm = null, onToast } = props;
  const tilt = useDeviceTilt(state.cameraOn || state.photo !== null);
  return (
    <aside
      className="meas-panel meas-panel--setup"
      data-testid="measure-panel"
      aria-label="Measure"
    >
      <div className="meas-panel__hd">
        <h2 className="meas-panel__title">Measure</h2>
        <span className="meas-panel__sub">{state.photo ? state.photo.label : 'No photo'}</span>
      </div>
      {state.cameraOn || tilt.reading.status !== 'unavailable' ? (
        <div
          className={`meas-tilt meas-tilt--${tilt.reading.status}`}
          data-testid="measure-tilt-badge"
          role="status"
        >
          <span>{tilt.reading.message}</span>
          {tilt.needsPermission ? (
            <button type="button" className="meas-seg__btn" onClick={tilt.requestPermission}>
              Enable tilt
            </button>
          ) : null}
        </div>
      ) : null}
      <h3 className="meas-step">1 Photo</h3>
      <PhotoSection {...props} />
      <h3 className="meas-step">2 Calibrate</h3>
      <CalibrateSection {...props} />
      <ScanScalePanel ports={ports} lastMeasureMm={lastMeasureMm} onToast={onToast} />
      <h3 className="meas-step">3 Measure</h3>
      <UnitRows {...props} />
      <ToolSection {...props} />
      <AutoDetectSection store={props.store} state={state} onToast={onToast} />
      <MeasureExtrasSection
        store={props.store}
        state={state}
        lastMeasureMm={lastMeasureMm}
        ports={ports}
        onToast={onToast}
      />
    </aside>
  );
}
