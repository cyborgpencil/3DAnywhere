import { useEffect, useMemo, useState, useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, ProjectDocument, SketchNode } from '@3da/core';
import type { NumberPadKey, NumberPadState, ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import { createOverlayProjector } from '../overlayProjector';
import type { AppRuntime } from '../runtime';
import { CANVAS_PX_PER_MM, getActivePlaneFrame } from '../sketchProjection';
import {
  getLoadedStrokeOutlineFeature,
  loadStrokeOutlineFeature,
  type StrokeOutlineFeatureModule,
} from './strokeOutlineLoader';
import { isStrokeOutlinePadInvalid, type StrokeOutlineDraft } from './strokeOutlineNumberPad';

export type LazyStrokeOutlineChromeProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: StrokeOutlineDraft;
  readonly padState: NumberPadState | null;
  readonly padVisible: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly showToast: ShowToast;
  readonly onUpdateDraft: (patch: Partial<StrokeOutlineDraft>) => void;
  readonly onOpenField: (key: 'stroke-outline-width') => void;
  readonly onTogglePad: () => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCanApplyChange: (canApply: boolean) => void;
};

function useLazyStrokeOutlineModule(
  showToast: ShowToast,
  onCancel: () => void,
): StrokeOutlineFeatureModule | null {
  const [mod, setMod] = useState<StrokeOutlineFeatureModule | null>(() =>
    getLoadedStrokeOutlineFeature(),
  );
  useEffect(() => {
    let alive = true;
    if (!mod) {
      void loadStrokeOutlineFeature().then(
        (loaded) => {
          if (alive) setMod(loaded);
        },
        () => {
          if (alive) {
            showToast('Stroke to outline tool could not be loaded.', 'warn');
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

function useStrokeOutlinePreviewState(
  runtime: AppRuntime,
  sketch: SketchNode,
  zoom: number,
  draft: StrokeOutlineDraft,
  mod: StrokeOutlineFeatureModule | null,
  padState: NumberPadState | null,
) {
  const counts = useSyncExternalStore(runtime.subscribeCounts, runtime.getHarnessCounts);
  const chains = useMemo(() => (mod ? mod.extractSketchChains(sketch) : []), [mod, sketch]);
  const pickedChains = useMemo(() => {
    const byId = new Map(chains.map((c) => [c.id, c]));
    return draft.pickedChainIds
      .map((id) => byId.get(id))
      .filter((c): c is NonNullable<typeof c> => c !== undefined);
  }, [chains, draft.pickedChainIds]);
  const hoveredChainId = useMemo(() => {
    if (!mod || !counts.lastHoverMm) return null;
    return mod.findChainAtPoint(chains, counts.lastHoverMm, CANVAS_PX_PER_MM * zoom)?.id ?? null;
  }, [chains, counts.lastHoverMm, mod, zoom]);
  const generation = useMemo(() => {
    if (!mod) {
      return {
        chainResults: [],
        loops: [],
        segmentCount: 0,
        exceededCap: false,
        effectiveWidthMm: draft.widthMm,
      };
    }
    return mod.generateStrokeOutlines(pickedChains, draft);
  }, [draft, mod, pickedChains]);
  const canApply =
    mod !== null &&
    pickedChains.length > 0 &&
    !generation.exceededCap &&
    generation.loops.length > 0 &&
    !isStrokeOutlinePadInvalid(padState);
  return { chains, pickedChains, hoveredChainId, generation, canApply };
}

/** Loads the lazy Stroke to outline chunk on demand and renders overlay + panel. */
export function LazyStrokeOutlineChrome(props: LazyStrokeOutlineChromeProps): ReactElement | null {
  const { runtime, doc, sketch, camera, viewport, draft, padState, onCanApplyChange } = props;
  const mod = useLazyStrokeOutlineModule(props.showToast, props.onCancel);
  const { chains, pickedChains, hoveredChainId, generation, canApply } =
    useStrokeOutlinePreviewState(runtime, sketch, camera.zoom, draft, mod, padState);
  useEffect(() => {
    onCanApplyChange(canApply);
  }, [canApply, onCanApplyChange]);
  const projector = useMemo(
    () => createOverlayProjector({ camera, viewport, planeFrame: getActivePlaneFrame(doc) }),
    [camera, doc, viewport],
  );
  if (!mod) return null;
  const { StrokeOutlineOverlay, StrokeOutlinePanel } = mod;
  const disabledReason = generation.exceededCap
    ? 'OK: exceeds 20,000 segments'
    : pickedChains.length === 0
      ? 'OK: click a line or path first'
      : 'OK: width must be at least 0.05 mm';
  return (
    <>
      <StrokeOutlineOverlay
        width={viewport.width}
        height={viewport.height}
        chains={chains}
        pickedChainIds={draft.pickedChainIds}
        hoveredChainId={hoveredChainId}
        chainResults={generation.chainResults}
        loopCount={generation.loops.length}
        segmentCount={generation.segmentCount}
        exceededCap={generation.exceededCap}
        toScreen={projector.toScreen}
      />
      <StrokeOutlinePanel
        subtitle={mod.formatStrokeOutlineSubtitle(sketch, pickedChains)}
        widthMm={draft.widthMm}
        join={draft.join}
        caps={draft.caps}
        original={draft.original}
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
        onJoin={(join) => {
          props.onUpdateDraft({ join });
        }}
        onCaps={(caps) => {
          props.onUpdateDraft({ caps });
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
