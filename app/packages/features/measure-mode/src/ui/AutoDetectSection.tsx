import type { ReactElement } from 'react';
import { detectAutoContour, detectAutoRectangle } from '../autoDetect';
import { commitAutoEntry, type MeasureStore } from '../measureStore';
import type { MeasureState } from '../measureTypes';
import './measurePhase3.css';

export type AutoDetectSectionProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

/** One-click Auto rectangle and Auto contour extraction on the calibrated photo. */
export function AutoDetectSection(props: AutoDetectSectionProps): ReactElement {
  const { store, state, onToast } = props;
  const ready = Boolean(state.photo && state.calibration);
  const seed = state.pending[0];
  const disabledReason = !state.photo
    ? 'Open a photo first'
    : !state.calibration
      ? 'Set the photo scale first'
      : '';

  const runAutoRect = (): void => {
    if (!state.photo || !state.calibration) return;
    const rect = detectAutoRectangle(state.photo, seed);
    if (!rect) {
      onToast('No clear rectangle detected; try picking corners manually.', 'warn');
      return;
    }
    store.update((s) => commitAutoEntry(s, 'box', rect.corners, 'Auto rectangle'));
    onToast('Auto rectangle detected.', 'success');
  };

  const runAutoContour = (): void => {
    if (!state.photo || !state.calibration) return;
    const contour = detectAutoContour(state.photo, seed);
    if (!contour) {
      onToast('No clear object contour detected; try picking points manually.', 'warn');
      return;
    }
    store.update((s) => commitAutoEntry(s, 'area', contour.points, 'Auto contour'));
    onToast(`Auto contour extracted (${contour.points.length.toString()} pts).`, 'success');
  };

  return (
    <div className="meas-actions">
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-auto-rect"
        disabled={!ready}
        title={disabledReason || 'Auto-detect primary rectangle from photo'}
        onClick={runAutoRect}
      >
        Auto rectangle
      </button>
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-auto-contour"
        disabled={!ready}
        title={disabledReason || 'Auto-trace primary object contour area'}
        onClick={runAutoContour}
      >
        Auto contour
      </button>
    </div>
  );
}
