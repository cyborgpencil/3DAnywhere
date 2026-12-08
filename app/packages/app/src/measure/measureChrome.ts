import { createElement, Fragment, useEffect, type ReactNode } from 'react';
import type { CameraState, Point2D, ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import { LazyMeasureLayer } from './LazyMeasureLayer';
import type { MeasureView } from './measureGeometry';
import { useMeasureElements, type PartMeasureSession } from './useMeasureElements';

/** Adds the measure layer (lazy chunk) on top of the canvas underlay while Measure is active. */
export function withMeasureLayer<T extends { readonly canvasUnderlay: ReactNode }>(
  chrome: T,
  runtime: AppRuntime,
  rt: {
    readonly doc: ProjectDocument;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
  },
  view: MeasureView | null,
  partMeasure?: PartMeasureSession,
  solids?: readonly WorldSolidMesh[],
): T {
  const showPart = Boolean(partMeasure && (partMeasure.armed || partMeasure.hasOverlay));
  if (!view && !showPart) return chrome;
  const layer = createElement(LazyMeasureLayer, {
    runtime,
    view,
    camera: rt.camera,
    viewport: rt.viewport,
    frame: getActivePlaneFrame(rt.doc),
    units: rt.doc.units,
    partStore: partMeasure?.store,
    solids,
  });
  return { ...chrome, canvasUnderlay: createElement(Fragment, null, chrome.canvasUnderlay, layer) };
}

/** Hooks Part-mode Measure and auto-cancels it when any Part dialog opens. */
export function usePartMeasureForController(deps: {
  readonly runtime: AppRuntime;
  readonly modelUi: ModelWorkspace;
  readonly uiMode: 'sketch' | 'part';
  readonly splitOpen: boolean;
  readonly patternOpen?: boolean | undefined;
  readonly onClearPointMeasure: () => void;
}): PartMeasureSession {
  const { runtime, modelUi, uiMode, splitOpen, patternOpen, onClearPointMeasure } = deps;
  const partMeasure = useMeasureElements(runtime, modelUi.solids, uiMode, onClearPointMeasure);
  const anyDialogOpen =
    modelUi.extrudeOpen ||
    modelUi.revolveOpen ||
    modelUi.booleanSession.open ||
    modelUi.moveGizmo.open ||
    splitOpen ||
    Boolean(patternOpen) ||
    modelUi.holeOpen ||
    modelUi.fillet.draft !== null;
  useEffect(() => {
    if (anyDialogOpen) partMeasure.cancel();
  }, [anyDialogOpen, partMeasure]);
  return partMeasure;
}

/** Injects Part-mode Measure hover and pick handlers into `modelUi.renderSelectLayer`. */
export function withPartMeasureModelUi(
  modelUi: ModelWorkspace,
  partMeasure: PartMeasureSession,
  onPointTap: (pointPx: Point2D) => void,
): ModelWorkspace {
  return {
    ...modelUi,
    selectionBar: partMeasure.armed ? null : modelUi.selectionBar,
    selectionBarVisible: partMeasure.armed ? false : modelUi.selectionBarVisible,
    renderSelectLayer: (options) =>
      modelUi.renderSelectLayer({
        ...options,
        measureActive: partMeasure.armed,
        onMeasureHover: partMeasure.onHoverHit,
        onMeasurePick: (hit, pt, mode) => {
          partMeasure.onPickHit(hit, pt, onPointTap, mode);
        },
      }),
  };
}

/** Wraps `uiMode`, `modelUi`, `aux`, and `partMeasure` wiring for `useSketchAppController`. */
export function cancelBothMeasures(
  partMeasure: PartMeasureSession,
  cancelAux: () => boolean,
): boolean {
  const cancelledPart = partMeasure.cancel();
  const cancelledAux = cancelAux();
  return cancelledPart || cancelledAux;
}
