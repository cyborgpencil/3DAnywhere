import { useState, type ReactElement } from 'react';
import { KNOWN_OBJECT_PRESETS } from '../../../photo-calibration/src/index';
import {
  calibrateFromPicks,
  calibrateFromSheet,
  downloadFiducialSheet,
  rectifyToSheet,
} from '../calibrationActions';
import { withCalibration, type MeasureStore } from '../measureStore';
import { CALIBRATION_PICKS, type CalibrationMethod, type MeasureState } from '../measureTypes';
import './measurePanels.css';

export type CalibrationFieldsProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
};

const METHODS: readonly { readonly id: CalibrationMethod; readonly label: string }[] = [
  { id: 'two-point', label: 'Two points' },
  { id: 'preset', label: 'Known object' },
  { id: 'fiducial', label: 'Fiducial sheet' },
];

function say(store: MeasureStore, status: string): void {
  store.update((s) => ({ ...s, status }));
}

function MethodTabs(props: CalibrationFieldsProps): ReactElement {
  const { store, state } = props;
  return (
    <div className="meas-seg" role="tablist" aria-label="Calibration method">
      {METHODS.map((m) => (
        <button
          key={m.id}
          type="button"
          role="tab"
          aria-selected={state.calMethod === m.id}
          data-testid={`measure-method-${m.id}`}
          className={`meas-seg__btn${state.calMethod === m.id ? ' meas-seg__btn--active' : ''}`}
          onClick={() => {
            store.update((s) => ({ ...s, calMethod: m.id, calPoints: [] }));
          }}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

function KnownLengthField(props: CalibrationFieldsProps): ReactElement {
  const { store, state } = props;
  return (
    <label className="meas-row">
      Known length (mm)
      <input
        className="meas-input meas-input--small"
        type="number"
        min="0"
        step="0.01"
        data-testid="measure-known-mm"
        value={state.knownMm}
        onChange={(event) => {
          const v = Number(event.target.value);
          store.update((s) => ({ ...s, knownMm: Number.isFinite(v) ? v : s.knownMm }));
        }}
      />
    </label>
  );
}

function PresetFields(props: CalibrationFieldsProps): ReactElement {
  const { store, state } = props;
  return (
    <>
      <label className="meas-row">
        Object
        <select
          className="meas-select"
          data-testid="measure-preset"
          value={state.presetId}
          onChange={(event) => {
            store.update((s) => ({ ...s, presetId: event.target.value }));
          }}
        >
          {KNOWN_OBJECT_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label className="meas-row">
        Picked side
        <select
          className="meas-select"
          data-testid="measure-preset-side"
          value={state.presetSide}
          onChange={(event) => {
            const side = event.target.value === 'width' ? 'width' : 'length';
            store.update((s) => ({ ...s, presetSide: side }));
          }}
        >
          <option value="length">Long side</option>
          <option value="width">Short side</option>
        </select>
      </label>
    </>
  );
}

function PickFields(props: CalibrationFieldsProps): ReactElement {
  const { store, state } = props;
  const picks = state.calPoints.length;
  const need = CALIBRATION_PICKS[state.calMethod];
  const apply = (): void => {
    const cal = calibrateFromPicks(state);
    if (cal) store.update((s) => withCalibration(s, cal));
    else say(store, 'Pick two points and check the known length.');
  };
  return (
    <>
      {state.calMethod === 'two-point' ? (
        <KnownLengthField {...props} />
      ) : (
        <PresetFields {...props} />
      )}
      <p className="meas-hint">
        {picks < need
          ? `Tap both ends of the known length (${picks.toString()} of ${need.toString()}).`
          : 'Both ends picked.'}
      </p>
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn meas-btn--primary"
          data-testid="measure-set-scale"
          disabled={picks < need}
          onClick={apply}
        >
          Set scale
        </button>
      </div>
    </>
  );
}

function useSheetActions(props: CalibrationFieldsProps) {
  const { store, state } = props;
  const [busy, setBusy] = useState(false);
  const detect = (): void => {
    const photo = state.photo;
    if (!photo) return;
    setBusy(true);
    say(store, 'Looking for the marker sheet...');
    void calibrateFromSheet(photo, state.paper)
      .then((result) => {
        const cal = result.calibration;
        if (cal) {
          store.update((s) => withCalibration(s, cal));
          say(store, `${result.message} Scale set: ${cal.label}`);
        } else {
          say(store, result.message);
        }
      })
      .catch(() => {
        say(store, 'Marker detection failed. Use two points instead.');
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const rectify = (): void => {
    const { photo, calibration } = state;
    const flat = photo && calibration ? rectifyToSheet(photo, calibration, state.paper) : null;
    if (flat) store.update((s) => withCalibration(s, flat.calibration, flat.photo));
    else say(store, 'Rectify needs a fiducial-sheet scale. Detect the markers first.');
  };
  const print = (): void => {
    const name = downloadFiducialSheet(state.paper);
    say(store, `Saved ${name}. Print at 100 percent scale and check the 100 mm bar.`);
  };
  return { busy, detect, rectify, print };
}

function SheetFields(props: CalibrationFieldsProps): ReactElement {
  const { store, state } = props;
  const sheet = useSheetActions(props);
  return (
    <>
      <label className="meas-row">
        Sheet paper
        <select
          className="meas-select"
          data-testid="measure-paper"
          value={state.paper}
          onChange={(event) => {
            const paper = event.target.value === 'letter' ? 'letter' : 'a4';
            store.update((s) => ({ ...s, paper }));
          }}
        >
          <option value="a4">A4</option>
          <option value="letter">US Letter</option>
        </select>
      </label>
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn meas-btn--primary"
          data-testid="measure-detect"
          disabled={sheet.busy}
          onClick={sheet.detect}
        >
          Detect markers
        </button>
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-print-sheet"
          onClick={sheet.print}
        >
          Print sheet...
        </button>
      </div>
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-rectify"
          disabled={!state.calibration?.imageToPlane}
          onClick={sheet.rectify}
        >
          Rectify photo
        </button>
      </div>
    </>
  );
}

/** The calibrate step: method tabs plus the fields of the chosen method. */
export function CalibrateBody(props: CalibrationFieldsProps): ReactElement {
  return (
    <>
      <MethodTabs {...props} />
      {props.state.calMethod === 'fiducial' ? (
        <SheetFields {...props} />
      ) : (
        <PickFields {...props} />
      )}
    </>
  );
}
