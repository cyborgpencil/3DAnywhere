import { useCallback, useSyncExternalStore, type ReactElement } from 'react';
import { isFeatureEnabled, type Vec2Mm } from '@3da/core';
import type { PhotoTraceResult } from '../../../features/photo-trace/src/index';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import type { ShowToast } from '../files/projectFileActions';
import { useLazyFeatureModule } from '../machine/artworkSessionHelpers';
import type { AppRuntime } from '../runtime';
import { resolveActiveUnlockedDocumentId } from './drawLayersState';
import {
  getLoadedPhotoTraceModule,
  loadPhotoTraceModule,
  type PhotoTraceModule,
} from './photoTraceLoader';
import { closePhotoTrace, getPhotoTraceUiSnapshot, subscribePhotoTraceUi } from './photoTraceState';

const PHOTO_TRACE_LOADER = {
  load: loadPhotoTraceModule,
  getLoaded: getLoadedPhotoTraceModule,
};

function triggerSvgDownload(svg: string, filename: string): void {
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function resolveArtboardCenterOffset(runtime: AppRuntime): Vec2Mm {
  const doc = runtime.store.getDocument();
  const activeDocId = resolveActiveUnlockedDocumentId(doc);
  if (!activeDocId) return { x: 0, y: 0 };
  const node = doc.nodes[activeDocId];
  if (node?.kind !== 'svg-document') return { x: 0, y: 0 };
  const vb = node.viewBox;
  return { x: vb.x + vb.width / 2, y: -(vb.y + vb.height / 2) };
}

function LazyPhotoTraceChrome({
  runtime,
  ensureSketchReady,
  showToast,
}: {
  readonly runtime: AppRuntime;
  readonly ensureSketchReady: () => void;
  readonly showToast: ShowToast;
}): ReactElement | null {
  const mod: PhotoTraceModule | null = useLazyFeatureModule(
    PHOTO_TRACE_LOADER,
    'Photo Trace could not be loaded.',
    showToast,
    closePhotoTrace,
  );

  const handleApplyToDraw = useCallback(
    (result: PhotoTraceResult) => {
      if (!mod) return;
      ensureSketchReady();
      const doc = runtime.store.getDocument();
      const sketchId = doc.activeSketchId;
      if (!sketchId) {
        showToast('Open or create a Draw sketch first.', 'warn');
        return;
      }
      const offsetMm = resolveArtboardCenterOffset(runtime);
      const applied = mod.applyPhotoTraceToDocument(
        runtime.store,
        sketchId,
        result,
        runtime.nextId,
        {
          offsetMm,
        },
      );
      if (!applied.ok) {
        showToast('Could not insert Photo Trace geometry into sketch.', 'warn');
        return;
      }
      closePhotoTrace();
      showToast(`Added ${String(applied.entityCount)} Photo Trace entities (1:1 mm).`, 'success');
    },
    [ensureSketchReady, mod, runtime, showToast],
  );

  const handleExportSvg = useCallback(
    (svg: string, filename: string) => {
      triggerSvgDownload(svg, filename);
      showToast(`Exported ${filename} (1:1 mm).`, 'success');
    },
    [showToast],
  );

  if (!mod) return null;
  return (
    <mod.PhotoTraceWorkspace
      onApplyToDraw={handleApplyToDraw}
      onExportSvg={handleExportSvg}
      onClose={closePhotoTrace}
    />
  );
}

const NOOP = (): void => {};
const NOOP_TOAST: ShowToast = () => {};

/**
 * Isolated Draw Mode Photo Trace host: subscribes to external `photoTraceState` so toggling it
 * never triggers re-renders on `App`, and keeps `photo-trace` out of the initial bundle.
 */
export function DrawPhotoTraceHost({
  runtime,
  isDrawMode,
}: {
  readonly runtime: AppRuntime;
  readonly isDrawMode: boolean;
}): ReactElement | null {
  const ui = useSyncExternalStore(subscribePhotoTraceUi, getPhotoTraceUiSnapshot);
  if (!isFeatureEnabled('photoTrace') || !isDrawMode || !ui.open) return null;
  return (
    <PanelErrorBoundary
      boundaryId="draw-photo-trace-workspace"
      panelLabel="Photo Trace workspace"
      placement="workspace"
      modeLabel="draw"
      onResetPanel={() => {
        closePhotoTrace();
        resetRegisteredMode('svg');
      }}
    >
      <LazyPhotoTraceChrome
        runtime={runtime}
        ensureSketchReady={ui.ensureSketchReady ?? NOOP}
        showToast={ui.showToast ?? NOOP_TOAST}
      />
    </PanelErrorBoundary>
  );
}
