import { useState } from 'react';
import type { CameraState, NodeId } from '@3da/core';
import { findProfileRegionAtPoint, type ProfileRegion } from '@3da/sketch';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectCanvasToSketch } from '../sketchProjection';
import { pickGhostAxisAt, type GhostAxisPickBinding } from './ghostAxisPick';
import { pickGhostProfileAt, type GhostProfilePickBinding } from './ghostProfilePick';

export type ExtrudeRegionPickBinding = {
  readonly active: boolean;
  readonly frame: PlaneFrame;
  readonly regions: readonly ProfileRegion[];
  readonly pickedIds: readonly NodeId[];
  readonly hoveredRegionId: NodeId | null;
  readonly onHoverRegion: (id: NodeId | null) => void;
  readonly onToggleRegion: (id: NodeId) => void;
  /** Profiles of eye-on (ghosted) sketches pickable as the Extrude profile (frame `mt-06`). */
  readonly ghosts?: GhostProfilePickBinding | undefined;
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
 * Pointer move while Extrude or Revolve is open: lights a ghost axis line (Revolve), a region of
 * the draft sketch (Pick mode) or a ghost sketch profile. Returns true when the Select layer
 * should not handle the move.
 */
export function hoverExtrudePick(host: PickHost, point: Point): boolean {
  const { extrudeRegionPick: binding, camera, viewport } = host;
  if (!binding) return false;
  const axis = binding.axes ? pickGhostAxisAt(binding.axes.sources, point, camera, viewport) : null;
  if (axis !== null && binding.axes) {
    binding.axes.onHover(axis);
    return true;
  }
  const own = binding.active ? pickExtrudeRegionAt(binding, point, camera, viewport) : null;
  if (own !== null) {
    binding.onHoverRegion(own);
    return true;
  }
  const ghost = binding.ghosts
    ? pickGhostProfileAt(binding.ghosts.sources, point, camera, viewport)
    : null;
  if (binding.ghosts) binding.ghosts.onHover(ghost);
  else if (binding.active || binding.axes) binding.onHoverRegion(null);
  return binding.active || ghost !== null;
}

/** Click while Extrude or Revolve is open; returns true when the click was used (or Pick mode swallows it). */
export function tapExtrudePick(host: PickHost, point: Point): boolean {
  const { extrudeRegionPick: binding, camera, viewport } = host;
  if (!binding) return false;
  const axis = binding.axes ? pickGhostAxisAt(binding.axes.sources, point, camera, viewport) : null;
  if (axis !== null && binding.axes) {
    binding.axes.onPick(axis);
    return true;
  }
  const own = binding.active ? pickExtrudeRegionAt(binding, point, camera, viewport) : null;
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
  return binding.active;
}
