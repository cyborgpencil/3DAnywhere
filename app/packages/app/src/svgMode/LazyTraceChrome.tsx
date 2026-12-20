import { useMemo, type ReactElement } from 'react';
import {
  getActiveSketchLayerId,
  getSketchLayers,
  type CameraState,
  type ImageNode,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import { useViewportProjector } from '../camera/ViewportOverlayLayer';
import type { ShowToast } from '../files/projectFileActions';
import { useLazyFeatureModule } from '../machine/artworkSessionHelpers';
import { createOverlayProjector } from '../overlayProjector';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import {
  getLoadedSvgModeFeature,
  loadSvgModeFeature,
  type SvgModeFeatureModule,
} from './svgModeLoader';
import type {
  TraceBoundarySource,
  TraceLayerTarget,
  TraceParams,
  TracePresetId,
  TraceResult,
} from './svgModeFeature';

export type LazyTraceChromeProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly images: readonly ImageNode[];
  readonly selectedImageId: NodeId | null;
  readonly targetLayerId: NodeId | null;
  readonly boundarySource: TraceBoundarySource;
  readonly boundaryMm: readonly Vec2Mm[];
  readonly boundaryClosed: boolean;
  readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
  readonly activeExcludeMm: readonly Vec2Mm[];
  readonly drawingExclude: boolean;
  readonly hoverMm: Vec2Mm | null;
  readonly params: TraceParams;
  readonly result: TraceResult | null;
  readonly tracing: boolean;
  readonly allowOverCap: boolean;
  readonly showToast: ShowToast;
  readonly onSelectImage: (imageId: NodeId) => void;
  readonly onSelectTargetLayer: (layerId: NodeId, putOn: TraceLayerTarget) => void;
  readonly onChangeBoundarySource: (source: TraceBoundarySource) => void;
  readonly onClearBoundary: () => void;
  readonly onToggleDrawExclude: () => void;
  readonly onClearExcludes: () => void;
  readonly onSelectPreset: (preset: Exclude<TracePresetId, 'custom'>) => void;
  readonly onUpdateParams: (patch: Partial<TraceParams>) => void;
  readonly onConfirmOverCap: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const SVG_MODE_LOADER = {
  load: loadSvgModeFeature,
  getLoaded: getLoadedSvgModeFeature,
};

/** Lazily renders TraceOverlay and TracePanel from the svg-mode chunk. */
export function LazyTraceChrome(props: LazyTraceChromeProps): ReactElement | null {
  const mod: SvgModeFeatureModule | null = useLazyFeatureModule(
    SVG_MODE_LOADER,
    'Image Trace could not be loaded.',
    props.showToast,
    props.onCancel,
  );
  const { camera } = useViewportProjector(props.camera, props.viewport);
  const projector = useMemo(
    () =>
      createOverlayProjector({
        camera,
        viewport: props.viewport,
        planeFrame: getActivePlaneFrame(props.doc),
      }),
    [camera, props.doc, props.viewport],
  );
  const layers = useMemo(() => getSketchLayers(props.sketch), [props.sketch]);
  const resolvedLayerId = props.targetLayerId ?? getActiveSketchLayerId(props.sketch);

  if (!mod) return null;
  const subtitle = mod.formatTraceSubtitle(
    props.boundaryClosed,
    props.boundaryMm.length,
    props.result,
  );
  const canApply =
    props.boundaryClosed &&
    props.selectedImageId !== null &&
    props.result !== null &&
    props.result.primitives.length > 0;

  return (
    <>
      <mod.TraceOverlay
        width={props.viewport.width}
        height={props.viewport.height}
        boundaryMm={props.boundaryMm}
        boundaryClosed={props.boundaryClosed}
        excludePolysMm={props.excludePolysMm}
        activeExcludeMm={props.activeExcludeMm}
        hoverMm={props.hoverMm}
        result={props.result}
        toScreen={projector.toScreen}
      />
      <mod.TracePanel
        subtitle={subtitle}
        images={props.images}
        selectedImageId={props.selectedImageId}
        layers={layers}
        targetLayerId={resolvedLayerId}
        boundarySource={props.boundarySource}
        boundaryClosed={props.boundaryClosed}
        excludeCount={props.excludePolysMm.length}
        drawingExclude={props.drawingExclude}
        params={props.params}
        result={props.result}
        tracing={props.tracing}
        allowOverCap={props.allowOverCap}
        canApply={canApply}
        onSelectImage={props.onSelectImage}
        onSelectTargetLayer={props.onSelectTargetLayer}
        onChangeBoundarySource={props.onChangeBoundarySource}
        onClearBoundary={props.onClearBoundary}
        onToggleDrawExclude={props.onToggleDrawExclude}
        onClearExcludes={props.onClearExcludes}
        onSelectPreset={props.onSelectPreset}
        onUpdateParams={props.onUpdateParams}
        onConfirmOverCap={props.onConfirmOverCap}
        onApply={props.onApply}
        onCancel={props.onCancel}
      />
    </>
  );
}
