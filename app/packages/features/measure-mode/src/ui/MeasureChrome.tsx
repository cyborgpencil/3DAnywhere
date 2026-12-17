import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import {
  applyHomography,
  imageToMm,
  loadLensProfiles,
  rectifyRgba,
  type Point2,
} from '../../../photo-calibration/src/index';
import { photoFromFile } from '../camera';
import type { MeasureHostPorts } from '../hostPorts';
import { buildMeasurement } from '../measureEngine';
import type { OverlayItem } from '../measureOverlay';
import { finishMeasureTool, withPhoto, type MeasureStore } from '../measureStore';
import { MeasureResultsPanel } from './MeasureResultsPanel';
import { MeasureSetupPanel } from './MeasureSetupPanel';
import { MeasureStage } from './MeasureStage';
import { overlayLabelForRow, resultLines, type ResultRow } from './resultFormat';
import { useCameraStream, useMeasureCommands, useMeasureKeys } from './useMeasureChrome';
import './measurePanels.css';

export type MeasureChromeProps = {
  readonly store: MeasureStore;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function useRowsAndItems(state: ReturnType<MeasureStore['getState']>) {
  const activeLens = state.lensEnabled ? state.lensProfile : null;
  const rows = useMemo<readonly ResultRow[]>(
    () =>
      state.entries.map((entry) => ({
        entry,
        build: state.calibration
          ? buildMeasurement(entry.tool, entry.points, state.calibration, {
              parallaxZMm: state.parallaxZMm,
              cameraHeightMm: state.cameraHeightMm,
              photoWidth: state.photo?.width,
              photoHeight: state.photo?.height,
              lensProfile: activeLens,
              noteText: entry.text,
            })
          : null,
      })),
    [
      state.entries,
      state.calibration,
      state.parallaxZMm,
      state.cameraHeightMm,
      state.photo?.width,
      state.photo?.height,
      activeLens,
    ],
  );
  const items = useMemo<readonly OverlayItem[]>(() => {
    const base = rows.flatMap((row) =>
      row.build
        ? [{ build: row.build, label: overlayLabelForRow(row, state.unit, state.snap) }]
        : [],
    );
    const fh = state.floorHeightPoints;
    if (fh.length >= 2 && fh[0] && fh[1]) {
      const paths = [{ pts: [fh[0], fh[1]], closed: false }];
      if (fh.length >= 4 && fh[2] && fh[3]) paths.push({ pts: [fh[2], fh[3]], closed: false });
      base.push({
        build: { title: 'Floor height', metrics: [], paths, anchor: fh[1] },
        label: fh.length >= 4 ? 'Target' : 'Ref',
      });
    }
    return base;
  }, [rows, state.unit, state.snap, state.floorHeightPoints]);
  return { rows, items };
}

function buildDrawPayload(state: ReturnType<MeasureStore['getState']>, rows: readonly ResultRow[]) {
  const photo = state.photo;
  const cal = state.calibration;
  if (!photo || !cal) return null;
  const homography = cal.imageToPlane;
  if (!homography) {
    const paths = rows.flatMap((row) =>
      (row.build?.paths ?? []).map((p) => ({ pts: p.pts, closed: p.closed })),
    );
    return { photo, pxPerMm: 1 / cal.mmPerPx, paths };
  }
  const cornersMm = [
    { x: 0, y: 0 },
    { x: photo.width, y: 0 },
    { x: photo.width, y: photo.height },
    { x: 0, y: photo.height },
  ].map((p) => applyHomography(homography, p));
  const xs = cornersMm.map((p) => p.x).filter(Number.isFinite);
  const ys = cornersMm.map((p) => p.y).filter(Number.isFinite);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const widthMm = Math.max(10, Math.min(1000, Math.max(...xs) - minX));
  const heightMm = Math.max(10, Math.min(1000, Math.max(...ys) - minY));
  const pxPerMm = Math.min(8, 1600 / Math.max(widthMm, heightMm));
  const originMm = { x: minX, y: minY };
  const rect = rectifyRgba(photo, homography, { pxPerMm, widthMm, heightMm, originMm });
  const toOutPx = (px: Point2): Point2 => {
    const mm = imageToMm(cal, px);
    return { x: (mm.x - originMm.x) * pxPerMm, y: (mm.y - originMm.y) * pxPerMm };
  };
  const paths = rows.flatMap((row) =>
    (row.build?.paths ?? []).map((p) => ({ pts: p.pts.map(toOutPx), closed: p.closed })),
  );
  return {
    photo: {
      width: rect.width,
      height: rect.height,
      data: rect.data,
      label: `${photo.label} (rectified)`,
    },
    pxPerMm,
    paths,
  };
}

function findLastLengthMm(rows: readonly ResultRow[]): number | null {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const m = rows[i]?.build?.metrics.find((metric) => metric.kind === 'length');
    if (m && Number.isFinite(m.value) && m.value > 0) return m.value;
  }
  return null;
}

function sendMeasuredUnderlay(
  state: ReturnType<MeasureStore['getState']>,
  rows: readonly ResultRow[],
  ports: MeasureHostPorts | undefined,
  onToast: MeasureChromeProps['onToast'],
): void {
  if (!ports) return;
  const payload = buildDrawPayload(state, rows);
  if (!payload) {
    onToast('Open a photo and set its scale first.', 'warn');
    return;
  }
  void ports.draw.send(payload).then(
    (res) => {
      onToast(res.message, res.ok ? 'success' : 'warn');
    },
    () => {
      onToast('Could not send underlay to Draw Mode.', 'warn');
    },
  );
}

function copyResultText(
  rows: readonly ResultRow[],
  state: ReturnType<MeasureStore['getState']>,
  onToast: MeasureChromeProps['onToast'],
): void {
  navigator.clipboard.writeText(resultLines(rows, state.unit, state.snap).join('\n')).then(
    () => {
      onToast('Copied measurements');
    },
    () => {
      onToast('Copy is not available here.', 'warn');
    },
  );
}

function openPhotoFile(
  file: File | undefined,
  store: MeasureStore,
  onToast: MeasureChromeProps['onToast'],
): void {
  if (!file) return;
  void photoFromFile(file).then(
    (photo) => {
      store.update((s) => withPhoto(s, photo));
    },
    () => {
      onToast('That file could not be read as a photo.', 'warn');
    },
  );
}

/** Measure Mode workspace (lazy chunk): photo stage, setup panel and results panel. */
export function MeasureChrome(props: MeasureChromeProps): ReactElement {
  const { store, ports, onToast } = props;
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { rows, items } = useRowsAndItems(state);
  useCameraStream(store, state.cameraOn, videoRef, onToast);
  useMeasureCommands(store, fileRef, videoRef, onToast);
  useMeasureKeys(store);

  useEffect(() => {
    if (store.getState().lensProfile) return;
    const saved = loadLensProfiles()[0];
    if (saved) store.update((s) => ({ ...s, lensProfile: saved }));
  }, [store]);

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
          openPhotoFile(file, store, onToast);
        }}
      />
      <MeasureStage store={store} state={state} items={items} videoRef={videoRef} />
      <MeasureSetupPanel
        store={store}
        state={state}
        ports={ports}
        lastMeasureMm={findLastLengthMm(rows)}
        onFinish={() => {
          store.update(finishMeasureTool);
        }}
        onToast={onToast}
      />
      <MeasureResultsPanel
        store={store}
        rows={rows}
        photo={state.photo}
        calibration={state.calibration}
        unit={state.unit}
        snap={state.snap}
        activeSetId={state.activeSetId}
        activeSetName={state.activeSetName}
        ports={ports}
        onCopy={() => {
          copyResultText(rows, state, onToast);
        }}
        onSendToDraw={() => {
          sendMeasuredUnderlay(state, rows, ports, onToast);
        }}
        onToast={onToast}
      />
      <p className="meas-status" role="status" data-testid="measure-status">
        {state.status}
      </p>
    </div>
  );
}
