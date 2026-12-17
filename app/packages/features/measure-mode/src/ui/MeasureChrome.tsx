import { useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import { photoFromFile } from '../camera';
import { buildMeasurement } from '../measureEngine';
import type { OverlayItem } from '../measureOverlay';
import { finishMeasureTool, withPhoto, type MeasureStore } from '../measureStore';
import { MeasureResultsPanel } from './MeasureResultsPanel';
import { MeasureSetupPanel } from './MeasureSetupPanel';
import { MeasureStage } from './MeasureStage';
import { formatMetric, resultLines, type ResultRow } from './resultFormat';
import { useCameraStream, useMeasureCommands, useMeasureKeys } from './useMeasureChrome';
import './measurePanels.css';

export type MeasureChromeProps = {
  readonly store: MeasureStore;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function useRowsAndItems(state: ReturnType<MeasureStore['getState']>) {
  const rows = useMemo<readonly ResultRow[]>(
    () =>
      state.entries.map((entry) => ({
        entry,
        build: state.calibration
          ? buildMeasurement(entry.tool, entry.points, state.calibration)
          : null,
      })),
    [state.entries, state.calibration],
  );
  const items = useMemo<readonly OverlayItem[]>(
    () =>
      rows.flatMap((row) => {
        const head = row.build?.metrics[0];
        return row.build && head
          ? [{ build: row.build, label: formatMetric(head, state.unit, state.snap) }]
          : [];
      }),
    [rows, state.unit, state.snap],
  );
  return { rows, items };
}

/** Measure Mode workspace (lazy chunk): photo stage, setup panel and results panel. */
export function MeasureChrome(props: MeasureChromeProps): ReactElement {
  const { store, onToast } = props;
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { rows, items } = useRowsAndItems(state);
  useCameraStream(store, state.cameraOn, videoRef, onToast);
  useMeasureCommands(store, fileRef, videoRef, onToast);
  useMeasureKeys(store);

  const copy = (): void => {
    const text = resultLines(rows, state.unit, state.snap).join('\n');
    navigator.clipboard.writeText(text).then(
      () => {
        onToast('Copied measurements');
      },
      () => {
        onToast('Copy is not available here.', 'warn');
      },
    );
  };
  const openFile = (file: File | undefined): void => {
    if (!file) return;
    photoFromFile(file).then(
      (photo) => {
        store.update((s) => withPhoto(s, photo));
      },
      () => {
        onToast('That file could not be read as a photo.', 'warn');
      },
    );
  };

  return (
    <div className="meas-root" data-testid="measure-chrome">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="measure-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          openFile(file);
        }}
      />
      <MeasureStage store={store} state={state} items={items} videoRef={videoRef} />
      <MeasureSetupPanel
        store={store}
        state={state}
        onFinish={() => {
          store.update(finishMeasureTool);
        }}
      />
      <MeasureResultsPanel
        store={store}
        rows={rows}
        unit={state.unit}
        snap={state.snap}
        onCopy={copy}
      />
      <p className="meas-status" role="status" data-testid="measure-status">
        {state.status}
      </p>
    </div>
  );
}
