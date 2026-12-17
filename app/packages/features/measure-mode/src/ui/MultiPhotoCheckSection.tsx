import { useState, type ReactElement } from 'react';
import type { MeasureHostPorts } from '../hostPorts';
import type { MeasureStore } from '../measureStore';
import type { MeasureState } from '../measureTypes';
import {
  compareScaleReadings,
  type ScaleCheckComparison,
  type ScaleCheckSnapshot,
} from '../multiPhotoCheck';
import './measurePhase3.css';

export type MultiPhotoCheckSectionProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly lastMeasureMm: number | null;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function ComparisonCard(props: {
  readonly comparison: ScaleCheckComparison;
  readonly hasPorts: boolean;
  readonly onSendMean: () => void;
}): ReactElement {
  const { comparison, hasPorts, onSendMean } = props;
  return (
    <div
      className={`meas-p3-badge meas-p3-badge--${comparison.status}`}
      data-testid="measure-scale-check-result"
    >
      <div>{comparison.message}</div>
      <div>
        Cur: {comparison.second.valueMm.toFixed(2)} mm | Mean: {comparison.meanMm.toFixed(2)} mm
      </div>
      {hasPorts ? (
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-scale-check-send-param"
          onClick={onSendMean}
        >
          Mean to Params
        </button>
      ) : null}
    </div>
  );
}

function MultiPhotoBody(props: {
  readonly refSnap: ScaleCheckSnapshot | null;
  readonly currentSnap: ScaleCheckSnapshot | null;
  readonly comparison: ScaleCheckComparison | null;
  readonly hasPorts: boolean;
  readonly onPin: () => void;
  readonly onClear: () => void;
  readonly onSendMean: () => void;
}): ReactElement {
  const { refSnap, currentSnap, comparison, hasPorts, onPin, onClear, onSendMean } = props;
  return (
    <div className="meas-subcard__body">
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-scale-check-pin"
          disabled={!currentSnap}
          title={
            currentSnap
              ? 'Pin latest length measurement as Photo A reference'
              : 'Measure a length first'
          }
          onClick={onPin}
        >
          Pin ref
        </button>
        {refSnap ? (
          <button
            type="button"
            className="meas-btn"
            data-testid="measure-scale-check-clear"
            onClick={onClear}
          >
            Clear
          </button>
        ) : null}
      </div>
      {refSnap ? (
        <p className="meas-hint" data-testid="measure-scale-check-ref">
          Ref: {refSnap.valueMm.toFixed(2)} mm ({refSnap.photoLabel})
        </p>
      ) : (
        <p className="meas-hint">
          Pin a length on Photo 1, then open Photo 2 and measure the same feature.
        </p>
      )}
      {comparison ? (
        <ComparisonCard comparison={comparison} hasPorts={hasPorts} onSendMean={onSendMean} />
      ) : null}
    </div>
  );
}

/** Cross-photo repeatability check: pin a known feature in Photo A, then re-check in Photo B. */
export function MultiPhotoCheckSection(props: MultiPhotoCheckSectionProps): ReactElement {
  const { store, state, lastMeasureMm, ports, onToast } = props;
  const [open, setOpen] = useState(false);

  const refSnap = state.scaleCheckRef;
  const currentSnap =
    state.photo && lastMeasureMm !== null
      ? { photoLabel: state.photo.label, featureLabel: 'Measured feature', valueMm: lastMeasureMm }
      : null;

  const comparison =
    refSnap &&
    currentSnap &&
    (refSnap.photoLabel !== currentSnap.photoLabel ||
      Math.abs(refSnap.valueMm - currentSnap.valueMm) > 1e-6)
      ? compareScaleReadings(refSnap, currentSnap)
      : null;

  const pinRef = (): void => {
    if (!currentSnap) {
      onToast('Measure one length on a calibrated photo first.', 'warn');
      return;
    }
    store.update((s) => ({
      ...s,
      scaleCheckRef: currentSnap,
      status: `Pinned scale check ref ${currentSnap.valueMm.toFixed(2)} mm (${currentSnap.photoLabel}).`,
    }));
    onToast(`Pinned ${currentSnap.valueMm.toFixed(2)} mm for multi-photo check`, 'success');
  };

  return (
    <div className="meas-subcard" data-testid="measure-scale-check-section">
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-scale-check-toggle"
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        {open ? 'Hide scale check' : 'Multi-photo scale check...'}
      </button>
      {open ? (
        <MultiPhotoBody
          refSnap={refSnap}
          currentSnap={currentSnap}
          comparison={comparison}
          hasPorts={Boolean(ports)}
          onPin={pinRef}
          onClear={() => {
            store.update((s) => ({ ...s, scaleCheckRef: null }));
          }}
          onSendMean={() => {
            if (!ports || !comparison) return;
            ports.params.set('checked_span', comparison.meanMm);
            onToast(`Saved checked_span = ${comparison.meanMm.toFixed(2)} mm`, 'success');
          }}
        />
      ) : null}
    </div>
  );
}
