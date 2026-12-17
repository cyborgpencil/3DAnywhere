import { useRef, type ReactElement } from 'react';
import {
  deleteLensProfile,
  detectCheckerboard,
  fitLensProfile,
  rgbaToGray,
  saveLensProfile,
} from '../../../photo-calibration/src/index';
import { photoFromFile } from '../camera';
import type { MeasureStore } from '../measureStore';
import type { MeasureState } from '../measureTypes';

export type LensCalibrationSectionProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function processCheckerboardFile(
  file: File | undefined,
  store: MeasureStore,
  onToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  if (!file) return;
  void photoFromFile(file).then(
    (photo) => {
      const gray = rgbaToGray(photo);
      const corners = detectCheckerboard(gray, 9, 6);
      if (!corners) {
        onToast('No 9x6 checkerboard found in that photo.', 'warn');
        return;
      }
      const profile = fitLensProfile(
        [{ corners, cols: 9, rows: 6, squareMm: 20 }],
        { width: photo.width, height: photo.height },
        file.name,
      );
      if (!profile) {
        onToast('Could not fit lens distortion from that checkerboard.', 'warn');
        return;
      }
      saveLensProfile(profile);
      store.update((s) => ({
        ...s,
        lensProfile: profile,
        lensEnabled: true,
        status: `Lens profile saved (RMS ${profile.rmsPx.toFixed(2)} px).`,
      }));
      onToast(`Lens profile fitted (RMS ${profile.rmsPx.toFixed(2)} px)`, 'success');
    },
    () => {
      onToast('Could not read checkerboard photo.', 'warn');
    },
  );
}

/** Per-camera checkerboard lens distortion fitting (`9x6` inner corners) saved locally. */
export function LensCalibrationSection(props: LensCalibrationSectionProps): ReactElement {
  const { store, state, onToast } = props;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prof = state.lensProfile;

  return (
    <div className="meas-subcard" data-testid="measure-lens-section">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="measure-lens-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          processCheckerboardFile(f, store, onToast);
        }}
      />
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-lens-fit"
          onClick={() => inputRef.current?.click()}
        >
          {prof ? 'Refit lens (9x6)' : 'Lens profile (9x6)...'}
        </button>
        {prof ? (
          <button
            type="button"
            className="meas-btn"
            data-testid="measure-lens-clear"
            onClick={() => {
              deleteLensProfile(prof.id);
              store.update((s) => ({ ...s, lensProfile: null }));
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      {prof ? (
        <>
          <p className="meas-hint" data-testid="measure-lens-info">
            k1={prof.k1.toFixed(3)} k2={prof.k2.toFixed(3)} RMS={prof.rmsPx.toFixed(2)} px
          </p>
          <label className="meas-row meas-row--check">
            Apply lens profile
            <input
              type="checkbox"
              data-testid="measure-lens-toggle"
              checked={state.lensEnabled}
              onChange={(e) => {
                store.update((s) => ({ ...s, lensEnabled: e.target.checked }));
              }}
            />
          </label>
        </>
      ) : null}
    </div>
  );
}
