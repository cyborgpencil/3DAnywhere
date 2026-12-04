import { createElement, Fragment, type ReactNode } from 'react';
import type { CameraState, ProjectDocument } from '@3da/core';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import { LazyMeasureLayer } from './LazyMeasureLayer';
import type { MeasureView } from './measureGeometry';

/** Adds the measure layer (lazy chunk) on top of the canvas underlay while Measure has a point. */
export function withMeasureLayer<T extends { readonly canvasUnderlay: ReactNode }>(
  chrome: T,
  runtime: AppRuntime,
  rt: {
    readonly doc: ProjectDocument;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
  },
  view: MeasureView | null,
): T {
  if (!view) return chrome;
  const layer = createElement(LazyMeasureLayer, {
    runtime,
    view,
    camera: rt.camera,
    viewport: rt.viewport,
    frame: getActivePlaneFrame(rt.doc),
    units: rt.doc.units,
  });
  return { ...chrome, canvasUnderlay: createElement(Fragment, null, chrome.canvasUnderlay, layer) };
}
