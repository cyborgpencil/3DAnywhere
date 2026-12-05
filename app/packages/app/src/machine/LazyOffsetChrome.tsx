import { useEffect, useMemo, useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, ProjectDocument, SketchNode } from '@3da/core';
import { buildProfileRegions, detectSketchProfiles, findProfileRegionAtPoint } from '@3da/sketch';
import type { NumberPadKey, NumberPadState, ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import { createOverlayProjector } from '../overlayProjector';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import {
  resolveRegionsInPickOrder,
  useLazyFeatureModule,
  type LazyFeatureLoader,
} from './artworkSessionHelpers';
import {
  getLoadedOffsetFeature,
  loadOffsetFeature,
  type OffsetFeatureModule,
} from './offsetLoader';
import { isOffsetPadInvalid, type OffsetDraft } from './offsetNumberPad';

export type LazyOffsetChromeProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: OffsetDraft;
  readonly padState: NumberPadState | null;
  readonly padVisible: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly showToast: ShowToast;
  readonly onUpdateDraft: (patch: Partial<OffsetDraft>) => void;
  readonly onOpenField: (key: 'offset-distance') => void;
  readonly onTogglePad: () => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCanApplyChange: (canApply: boolean) => void;
};

const offsetLoader: LazyFeatureLoader<OffsetFeatureModule> = {
  load: loadOffsetFeature,
  getLoaded: getLoadedOffsetFeature,
};

function useOffsetPreviewState(
  runtime: AppRuntime,
  sketch: SketchNode,
  draft: OffsetDraft,
  mod: OffsetFeatureModule | null,
  padState: NumberPadState | null,
) {
  const counts = useSyncExternalStore(runtime.subscribeCounts, runtime.getHarnessCounts);
  const regions = useMemo(
    () => buildProfileRegions(detectSketchProfiles(sketch).profiles),
    [sketch],
  );
  const pickedRegions = useMemo(
    () => resolveRegionsInPickOrder(regions, draft.pickedRegionIds),
    [draft.pickedRegionIds, regions],
  );
  const hoveredRegionId = useMemo(() => {
    if (!counts.lastHoverMm) return null;
    return findProfileRegionAtPoint(counts.lastHoverMm, regions)?.outer.id ?? null;
  }, [counts.lastHoverMm, regions]);
  const generation = useMemo(() => {
    if (!mod) {
      return {
        loops: [],
        segmentCount: 0,
        exceededCap: false,
        isEmpty: false,
        effectiveDistanceMm: draft.distanceMm,
      };
    }
    return mod.offsetProfileRegions(sketch, pickedRegions, draft);
  }, [draft, mod, pickedRegions, sketch]);
  const canApply =
    mod !== null &&
    pickedRegions.length >= 1 &&
    !generation.exceededCap &&
    !generation.isEmpty &&
    generation.loops.length > 0 &&
    !isOffsetPadInvalid(padState);
  return { regions, pickedRegions, hoveredRegionId, generation, canApply };
}

function resolveOffsetDisabledReason(
  exceededCap: boolean,
  pickedCount: number,
  padState: NumberPadState | null,
): string {
  if (exceededCap) return 'OK: exceeds 20,000 segments';
  if (pickedCount === 0) return 'OK: click at least one closed region';
  if (isOffsetPadInvalid(padState)) return 'OK: distance must be between 0.01 and 100 mm';
  return 'OK: nothing left';
}

function renderOffsetPanelProps(
  props: LazyOffsetChromeProps,
  mod: OffsetFeatureModule,
  sketch: SketchNode,
  pickedRegions: ReturnType<typeof useOffsetPreviewState>['pickedRegions'],
  generation: ReturnType<typeof useOffsetPreviewState>['generation'],
  canApply: boolean,
) {
  const { doc, draft, padState } = props;
  return {
    subtitle: mod.formatOffsetSubtitle(sketch, pickedRegions),
    distanceMm: draft.distanceMm,
    side: draft.side,
    corners: draft.corners,
    original: draft.original,
    putOn: draft.putOn,
    isEmpty: pickedRegions.length >= 1 && generation.isEmpty,
    exceededCap: generation.exceededCap,
    canApply,
    disabledReason: resolveOffsetDisabledReason(
      generation.exceededCap,
      pickedRegions.length,
      padState,
    ),
    displayUnit: doc.units.displayUnit,
    displayPrecision: doc.units.precision,
    editingFieldKey: padState?.fieldKey ?? null,
    editingBuffer: padState?.buffer ?? '',
    showKeypadButton: props.showKeypadButton,
    padVisible: props.padVisible,
    onTogglePad: props.onTogglePad,
    onOpenField: props.onOpenField,
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
    onSide: (side: OffsetDraft['side']) => {
      props.onUpdateDraft({ side });
    },
    onCorners: (corners: OffsetDraft['corners']) => {
      props.onUpdateDraft({ corners });
    },
    onOriginal: (original: OffsetDraft['original']) => {
      props.onUpdateDraft({ original });
    },
    onPutOn: (putOn: OffsetDraft['putOn']) => {
      props.onUpdateDraft({ putOn });
    },
    onApply: props.onApply,
    onCancel: props.onCancel,
  };
}

/** Loads the lazy Offset chunk on demand and renders overlay + panel. */
export function LazyOffsetChrome(props: LazyOffsetChromeProps): ReactElement | null {
  const { runtime, doc, sketch, camera, viewport, draft, padState, onCanApplyChange } = props;
  const mod = useLazyFeatureModule(
    offsetLoader,
    'Offset tool could not be loaded.',
    props.showToast,
    props.onCancel,
  );
  const { regions, pickedRegions, hoveredRegionId, generation, canApply } = useOffsetPreviewState(
    runtime,
    sketch,
    draft,
    mod,
    padState,
  );
  useEffect(() => {
    onCanApplyChange(canApply);
  }, [canApply, onCanApplyChange]);
  const projector = useMemo(
    () => createOverlayProjector({ camera, viewport, planeFrame: getActivePlaneFrame(doc) }),
    [camera, doc, viewport],
  );
  if (!mod) return null;
  const { OffsetOverlay, OffsetPanel } = mod;
  const panelProps = renderOffsetPanelProps(
    props,
    mod,
    sketch,
    pickedRegions,
    generation,
    canApply,
  );
  return (
    <>
      <OffsetOverlay
        width={viewport.width}
        height={viewport.height}
        sketch={sketch}
        regions={regions}
        pickedRegionIds={draft.pickedRegionIds}
        hoveredRegionId={hoveredRegionId}
        loops={generation.loops}
        segmentCount={generation.segmentCount}
        exceededCap={generation.exceededCap}
        toScreen={projector.toScreen}
      />
      <OffsetPanel {...panelProps} />
    </>
  );
}
