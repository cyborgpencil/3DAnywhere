import type { ElectronicsPointMm } from '@3da/core';
import { getLibraryPart } from '../library';

import { useEffect, type RefObject } from 'react';

/** Attaches a non-passive `wheel` listener so wheel zooming never triggers Chromium passive errors. */
export function useNonPassiveWheelPreventDefault(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent): void => {
      ev.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [ref]);
}

export type SchematicViewportState = {
  /** Screen X offset (CSS px) of world origin `(0, 0)`. */
  readonly panX: number;
  /** Screen Y offset (CSS px) of world origin `(0, 0)`. */
  readonly panY: number;
  /** CSS pixels per schematic millimetre. */
  readonly pxPerMm: number;
};

export const MIN_PX_PER_MM = 2.0;
export const MAX_PX_PER_MM = 28.0;

/** Projects a schematic world coordinate (mm) into canvas-local CSS pixels. */
export function worldToScreen(
  xMm: number,
  yMm: number,
  view: SchematicViewportState,
): { readonly x: number; readonly y: number } {
  return {
    x: view.panX + xMm * view.pxPerMm,
    y: view.panY + yMm * view.pxPerMm,
  };
}

/** Unprojects a canvas-local CSS pixel coordinate into schematic world mm. */
export function screenToWorld(
  sx: number,
  sy: number,
  view: SchematicViewportState,
): ElectronicsPointMm {
  const scale = Math.max(view.pxPerMm, 0.01);
  return {
    xMm: (sx - view.panX) / scale,
    yMm: (sy - view.panY) / scale,
  };
}

/** Zooms the schematic viewport while keeping `(anchorX, anchorY)` stationary on screen. */
export function zoomViewportAt(
  view: SchematicViewportState,
  factor: number,
  anchorX: number,
  anchorY: number,
): SchematicViewportState {
  const nextScale = Math.max(MIN_PX_PER_MM, Math.min(MAX_PX_PER_MM, view.pxPerMm * factor));
  const world = screenToWorld(anchorX, anchorY, view);
  return {
    pxPerMm: nextScale,
    panX: anchorX - world.xMm * nextScale,
    panY: anchorY - world.yMm * nextScale,
  };
}

/** Fits the centered schematic work area into a viewport of `(widthPx, heightPx)`. */
export function fitSheetViewport(
  sheetWidthMm: number,
  sheetHeightMm: number,
  widthPx: number,
  heightPx: number,
): SchematicViewportState {
  const pxPerMm = Math.max(
    MIN_PX_PER_MM,
    Math.min(
      10,
      Math.min(
        (widthPx - 48) / Math.max(sheetWidthMm, 1),
        (heightPx - 48) / Math.max(sheetHeightMm, 1),
      ),
    ),
  );
  return {
    pxPerMm,
    panX: (widthPx - sheetWidthMm * pxPerMm) / 2,
    panY: (heightPx - sheetHeightMm * pxPerMm) / 2,
  };
}

/** Builds a ghost symbol instance while the Place or Power tool is active. */
export function buildGhostPart(
  tool: string,
  libraryPartId: string,
  snapPt: ElectronicsPointMm,
  rotationDeg: 0 | 90 | 180 | 270,
) {
  if (tool !== 'place' && tool !== 'power') return null;
  const lib = getLibraryPart(libraryPartId);
  if (!lib) return null;
  return {
    lib,
    part: {
      id: 'ghost',
      libraryPartId: lib.id,
      refDes: lib.refPrefix,
      value: lib.defaultValue,
      mpn: '',
      xMm: snapPt.xMm,
      yMm: snapPt.yMm,
      rotationDeg,
      mirrored: false,
      powerSymbol: lib.powerSymbol,
    },
  };
}

/** Formats the SVG viewBox string corresponding to the current pan/zoom viewport. */
export function viewBoxFor(
  view: SchematicViewportState,
  size: { readonly width: number; readonly height: number },
): string {
  return `${String(-view.panX / view.pxPerMm)} ${String(-view.panY / view.pxPerMm)} ${String(size.width / view.pxPerMm)} ${String(size.height / view.pxPerMm)}`;
}
