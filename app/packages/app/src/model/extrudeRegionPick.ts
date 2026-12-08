import { useState } from 'react';
import type { CameraState, NodeId, Vec2Mm } from '@3da/core';
import { findProfileRegionAtPoint, type ProfileRegion } from '@3da/sketch';
import type { ExtrudePickFilter } from '../../../features/extrude/src/index';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectCanvasToSketch, projectSketchToCanvas } from '../sketchProjection';
import { pickGhostAxisAt, type GhostAxisPickBinding } from './ghostAxisPick';
import { pickGhostCurveAt, type GhostCurvePickBinding } from './ghostCurvePick';
import { pickGhostProfileAt, type GhostProfilePickBinding } from './ghostProfilePick';

export type OpenCurvePickItem = {
  readonly id: NodeId;
  readonly label: string;
  readonly pointsMm: readonly Vec2Mm[];
};

export type ExtrudeRegionPickBinding = {
  readonly active: boolean;
  readonly frame: PlaneFrame;
  readonly regions: readonly ProfileRegion[];
  readonly pickedIds: readonly NodeId[];
  readonly hoveredRegionId: NodeId | null;
  readonly onHoverRegion: (id: NodeId | null) => void;
  readonly onToggleRegion: (id: NodeId) => void;
  readonly pickFilter?: ExtrudePickFilter | undefined;
  readonly curves?: readonly OpenCurvePickItem[] | undefined;
  readonly pickedCurveIds?: readonly NodeId[] | undefined;
  readonly hoveredCurveId?: NodeId | null | undefined;
  readonly onHoverCurve?: ((id: NodeId | null) => void) | undefined;
  readonly onToggleCurve?: ((id: NodeId) => void) | undefined;
  /** Hides own-sketch regions overlay when ghost-profile overlay already covers them (`mt-06`). */
  readonly suppressOwnRegionsOverlay?: boolean | undefined;
  /** Profiles of eye-on (ghosted) sketches pickable as the Extrude profile (frame `mt-06`). */
  readonly ghosts?: GhostProfilePickBinding | undefined;
  /** Edges/curves of visible sketches pickable when `All visible sketches` is in Edges filter (`spb-04`). */
  readonly ghostCurves?: GhostCurvePickBinding | undefined;
  /** Lines of eye-on sketches pickable as the Revolve axis (frame `mt-15`); Revolve only. */
  readonly axes?: GhostAxisPickBinding | undefined;
};

/** Maps a canvas pointer position onto the Extrude sketch plane and returns the hit region id. */
export function pickExtrudeRegionAt(
  binding: Pick<ExtrudeRegionPickBinding, 'frame' | 'regions'>,
  point: { readonly x: number; readonly y: number },
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): NodeId | null {
  const ptMm = projectCanvasToSketch(point, viewport, camera, binding.frame);
  return findProfileRegionAtPoint(ptMm, binding.regions)?.outer.id ?? null;
}

function pointToSegmentDistPx(
  pt: { readonly x: number; readonly y: number },
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

/** Returns the closest open chain curve id within `tolerancePx` on screen, or null. */
export function pickOpenCurveAt(
  curves: readonly OpenCurvePickItem[],
  frame: PlaneFrame,
  point: { readonly x: number; readonly y: number },
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  tolerancePx = 10,
): NodeId | null {
  let bestId: NodeId | null = null;
  let bestDist = tolerancePx;
  for (const curve of curves) {
    const pts = curve.pointsMm.map((pt) => projectSketchToCanvas(pt, viewport, camera, frame));
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      if (!a || !b) continue;
      const d = pointToSegmentDistPx(point, a, b);
      if (d <= bestDist) {
        bestDist = d;
        bestId = curve.id;
      }
    }
  }
  return bestId;
}

export type SvgExtrudeTarget = { readonly sketchId: NodeId; readonly fileName: string };

export function useHoveredRegionState(): readonly [NodeId | null, (id: NodeId | null) => void] {
  return useState<NodeId | null>(null);
}

type Point = { readonly x: number; readonly y: number };
type Viewport = { readonly width: number; readonly height: number };
type PickHost = {
  readonly extrudeRegionPick?: ExtrudeRegionPickBinding | null | undefined;
  readonly camera: CameraState;
  readonly viewport: Viewport;
};

/**
 * Pointer move while Extrude or Revolve is open: lights a ghost axis line (Revolve), an open curve
 * (`Curves` filter), a region of the draft sketch (`Pick` mode), or a ghost sketch profile. Returns
 * false for `faces` / `bodies` filter so `ModelSelectChrome` handles 3D body/face hover.
 */
export function hoverExtrudePick(host: PickHost, point: Point): boolean {
  const { extrudeRegionPick: binding, camera, viewport } = host;
  if (!binding) return false;
  if (binding.pickFilter === 'faces' || binding.pickFilter === 'bodies') return false;
  if (binding.pickFilter === 'curves') {
    if (binding.ghostCurves) {
      const hit = pickGhostCurveAt(binding.ghostCurves.sources, point, camera, viewport);
      binding.ghostCurves.onHover(hit);
      return hit !== null;
    }
    const curve =
      binding.curves && binding.curves.length > 0
        ? pickOpenCurveAt(binding.curves, binding.frame, point, camera, viewport)
        : null;
    binding.onHoverCurve?.(curve);
    return curve !== null;
  }
  const axis = binding.axes ? pickGhostAxisAt(binding.axes.sources, point, camera, viewport) : null;
  if (axis !== null && binding.axes) {
    binding.axes.onHover(axis);
    return true;
  }
  const own =
    binding.active && !binding.suppressOwnRegionsOverlay
      ? pickExtrudeRegionAt(binding, point, camera, viewport)
      : null;
  if (own !== null) {
    binding.onHoverRegion(own);
    return true;
  }
  const ghost = binding.ghosts
    ? pickGhostProfileAt(binding.ghosts.sources, point, camera, viewport)
    : null;
  if (binding.ghosts) binding.ghosts.onHover(ghost);
  else if (binding.active || binding.axes) binding.onHoverRegion(null);
  return (binding.active && !binding.suppressOwnRegionsOverlay) || ghost !== null;
}

/** Click while Extrude or Revolve is open; returns true when consumed by profile/curve/axis pick. */
export function tapExtrudePick(host: PickHost, point: Point): boolean {
  const { extrudeRegionPick: binding, camera, viewport } = host;
  if (!binding) return false;
  if (binding.pickFilter === 'faces' || binding.pickFilter === 'bodies') return false;
  if (binding.pickFilter === 'curves') {
    if (binding.ghostCurves) {
      const hit = pickGhostCurveAt(binding.ghostCurves.sources, point, camera, viewport);
      if (hit !== null) {
        binding.ghostCurves.onPick(hit);
        return true;
      }
      return true;
    }
    const curve =
      binding.curves && binding.curves.length > 0
        ? pickOpenCurveAt(binding.curves, binding.frame, point, camera, viewport)
        : null;
    if (curve !== null) {
      binding.onToggleCurve?.(curve);
      return true;
    }
    return true;
  }
  const axis = binding.axes ? pickGhostAxisAt(binding.axes.sources, point, camera, viewport) : null;
  if (axis !== null && binding.axes) {
    binding.axes.onPick(axis);
    return true;
  }
  const own =
    binding.active && !binding.suppressOwnRegionsOverlay
      ? pickExtrudeRegionAt(binding, point, camera, viewport)
      : null;
  if (own !== null) {
    binding.onToggleRegion(own);
    return true;
  }
  const ghost = binding.ghosts
    ? pickGhostProfileAt(binding.ghosts.sources, point, camera, viewport)
    : null;
  if (ghost !== null && binding.ghosts) {
    binding.ghosts.onPick(ghost);
    return true;
  }
  return binding.active && !binding.suppressOwnRegionsOverlay;
}
