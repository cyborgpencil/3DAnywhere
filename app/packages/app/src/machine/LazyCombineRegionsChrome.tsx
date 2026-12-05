import { useEffect, useMemo, useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, NodeId, ProjectDocument, SketchNode } from '@3da/core';
import { buildProfileRegions, detectSketchProfiles, findProfileRegionAtPoint } from '@3da/sketch';
import type { ViewportRect } from '@3da/ui';
import type {
  CombineLayerTarget,
  CombineOperation,
  CombineOriginalMode,
} from '../../../features/svg-outputs/src/index';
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
  getLoadedCombineRegionsFeature,
  loadCombineRegionsFeature,
  type CombineRegionsFeatureModule,
} from './combineRegionsLoader';

export type CombineRegionsDraft = {
  readonly sketchId: NodeId;
  readonly pickedRegionIds: readonly NodeId[];
  readonly operation: CombineOperation;
  readonly original: CombineOriginalMode;
  readonly putOn: CombineLayerTarget;
};

export type LazyCombineRegionsChromeProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: CombineRegionsDraft;
  readonly isDesktopInput?: boolean | undefined;
  readonly showToast: ShowToast;
  readonly onUpdateDraft: (patch: Partial<CombineRegionsDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCanApplyChange: (canApply: boolean) => void;
};

const combineLoader: LazyFeatureLoader<CombineRegionsFeatureModule> = {
  load: loadCombineRegionsFeature,
  getLoaded: getLoadedCombineRegionsFeature,
};

function useCombineRegionsPreviewState(
  runtime: AppRuntime,
  sketch: SketchNode,
  draft: CombineRegionsDraft,
  mod: CombineRegionsFeatureModule | null,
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
      return { loops: [], segmentCount: 0, exceededCap: false, isEmpty: false };
    }
    return mod.combineProfileRegions(sketch, pickedRegions, draft.operation);
  }, [draft.operation, mod, pickedRegions, sketch]);
  const canApply =
    mod !== null &&
    pickedRegions.length >= 2 &&
    !generation.exceededCap &&
    !generation.isEmpty &&
    generation.loops.length > 0;
  return { regions, pickedRegions, hoveredRegionId, generation, canApply };
}

/** Loads the lazy Combine regions chunk on demand and renders overlay + panel. */
export function LazyCombineRegionsChrome(
  props: LazyCombineRegionsChromeProps,
): ReactElement | null {
  const { runtime, doc, sketch, camera, viewport, draft, onCanApplyChange } = props;
  const mod = useLazyFeatureModule(
    combineLoader,
    'Combine regions tool could not be loaded.',
    props.showToast,
    props.onCancel,
  );
  const { regions, pickedRegions, hoveredRegionId, generation, canApply } =
    useCombineRegionsPreviewState(runtime, sketch, draft, mod);
  useEffect(() => {
    onCanApplyChange(canApply);
  }, [canApply, onCanApplyChange]);
  const projector = useMemo(
    () => createOverlayProjector({ camera, viewport, planeFrame: getActivePlaneFrame(doc) }),
    [camera, doc, viewport],
  );
  if (!mod) return null;
  const { CombineRegionsOverlay, CombineRegionsPanel } = mod;
  const disabledReason = generation.exceededCap
    ? 'OK: exceeds 20,000 segments'
    : pickedRegions.length < 2
      ? 'OK: click at least two closed regions'
      : 'OK: nothing left';
  return (
    <>
      <CombineRegionsOverlay
        width={viewport.width}
        height={viewport.height}
        sketch={sketch}
        regions={regions}
        pickedRegions={pickedRegions}
        hoveredRegionId={hoveredRegionId}
        loops={generation.loops}
        segmentCount={generation.segmentCount}
        exceededCap={generation.exceededCap}
        toScreen={projector.toScreen}
        onToggleRegion={(regionId) => {
          const exists = draft.pickedRegionIds.includes(regionId);
          props.onUpdateDraft({
            pickedRegionIds: exists
              ? draft.pickedRegionIds.filter((id) => id !== regionId)
              : [...draft.pickedRegionIds, regionId],
          });
        }}
      />
      <CombineRegionsPanel
        subtitle={mod.formatCombineRegionsSubtitle(sketch, pickedRegions)}
        operation={draft.operation}
        original={draft.original}
        putOn={draft.putOn}
        isEmpty={pickedRegions.length >= 2 && generation.isEmpty}
        exceededCap={generation.exceededCap}
        canApply={canApply}
        disabledReason={disabledReason}
        isDesktopInput={props.isDesktopInput}
        onOperation={(operation) => {
          props.onUpdateDraft({ operation });
        }}
        onOriginal={(original) => {
          props.onUpdateDraft({ original });
        }}
        onPutOn={(putOn) => {
          props.onUpdateDraft({ putOn });
        }}
        onApply={props.onApply}
        onCancel={props.onCancel}
      />
    </>
  );
}
