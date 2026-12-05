import { useEffect, useMemo, useState, useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, NodeId, ProjectDocument, SketchNode } from '@3da/core';
import { buildProfileRegions, detectSketchProfiles, findProfileRegionAtPoint } from '@3da/sketch';
import type { NumberPadKey, NumberPadState, ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import { createOverlayProjector } from '../overlayProjector';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import { getLoadedHatchFeature, loadHatchFeature, type HatchFeatureModule } from './hatchLoader';
import { isHatchPadInvalid, type HatchDraft } from './hatchNumberPad';

export type LazyHatchChromeProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: HatchDraft;
  readonly padState: NumberPadState | null;
  readonly padVisible: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly showToast: ShowToast;
  readonly onUpdateDraft: (patch: Partial<HatchDraft>) => void;
  readonly onOpenField: (key: 'hatch-spacing' | 'hatch-angle') => void;
  readonly onTogglePad: () => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCanApplyChange: (canApply: boolean) => void;
};

function useLazyHatchModule(showToast: ShowToast, onCancel: () => void): HatchFeatureModule | null {
  const [mod, setMod] = useState<HatchFeatureModule | null>(() => getLoadedHatchFeature());
  useEffect(() => {
    let alive = true;
    if (!mod) {
      void loadHatchFeature().then(
        (loaded) => {
          if (alive) setMod(loaded);
        },
        () => {
          if (alive) {
            showToast('Hatch fill tool could not be loaded.', 'warn');
            onCancel();
          }
        },
      );
    }
    return () => {
      alive = false;
    };
  }, [mod, onCancel, showToast]);
  return mod;
}

function useHatchPreviewState(
  runtime: AppRuntime,
  sketch: SketchNode,
  draft: HatchDraft,
  mod: HatchFeatureModule | null,
  padState: NumberPadState | null,
) {
  const counts = useSyncExternalStore(runtime.subscribeCounts, runtime.getHarnessCounts);
  const regions = useMemo(
    () => buildProfileRegions(detectSketchProfiles(sketch).profiles),
    [sketch],
  );
  const pickedRegions = useMemo(() => {
    const pickedSet = new Set<NodeId>(draft.pickedRegionIds);
    return regions.filter((region) => pickedSet.has(region.outer.id));
  }, [draft.pickedRegionIds, regions]);
  const hoveredRegionId = useMemo(() => {
    if (!counts.lastHoverMm) return null;
    return findProfileRegionAtPoint(counts.lastHoverMm, regions)?.outer.id ?? null;
  }, [counts.lastHoverMm, regions]);
  const generation = useMemo(() => {
    if (!mod) {
      return {
        segments: [],
        totalCount: 0,
        exceededCap: false,
        effectiveSpacingMm: draft.spacingMm,
      };
    }
    return mod.generateHatchForRegions(sketch, pickedRegions, draft);
  }, [draft, mod, pickedRegions, sketch]);
  const canApply =
    mod !== null &&
    pickedRegions.length > 0 &&
    !generation.exceededCap &&
    generation.segments.length > 0 &&
    !isHatchPadInvalid(padState);
  return { regions, pickedRegions, hoveredRegionId, generation, canApply };
}

/** Loads the lazy Hatch fill chunk on demand and renders the canvas overlay + panel. */
export function LazyHatchChrome(props: LazyHatchChromeProps): ReactElement | null {
  const { runtime, doc, sketch, camera, viewport, draft, padState, onCanApplyChange } = props;
  const mod = useLazyHatchModule(props.showToast, props.onCancel);
  const { regions, pickedRegions, hoveredRegionId, generation, canApply } = useHatchPreviewState(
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
  const { HatchOverlay, HatchPanel } = mod;
  const disabledReason = generation.exceededCap
    ? 'OK: exceeds 20,000 segments'
    : pickedRegions.length === 0
      ? 'OK: click a closed region first'
      : 'OK: spacing must be at least 0.10 mm';
  return (
    <>
      <HatchOverlay
        width={viewport.width}
        height={viewport.height}
        sketch={sketch}
        regions={regions}
        pickedRegionIds={draft.pickedRegionIds}
        hoveredRegionId={hoveredRegionId}
        segments={generation.segments}
        exceededCap={generation.exceededCap}
        toScreen={projector.toScreen}
      />
      <HatchPanel
        subtitle={mod.formatHatchSubtitle(sketch, pickedRegions)}
        spacingMm={draft.spacingMm}
        angleDeg={draft.angleDeg}
        crossHatch={draft.crossHatch}
        outline={draft.outline}
        putOn={draft.putOn}
        exceededCap={generation.exceededCap}
        canApply={canApply}
        disabledReason={disabledReason}
        displayUnit={doc.units.displayUnit}
        displayPrecision={doc.units.precision}
        editingFieldKey={padState?.fieldKey ?? null}
        editingBuffer={padState?.buffer ?? ''}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        onTogglePad={props.onTogglePad}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
        onCrossHatch={(crossHatch) => {
          props.onUpdateDraft({ crossHatch });
        }}
        onOutline={(outline) => {
          props.onUpdateDraft({ outline });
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
