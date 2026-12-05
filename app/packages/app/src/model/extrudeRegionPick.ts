import { useState } from 'react';
import type { CameraState, NodeId } from '@3da/core';
import { findProfileRegionAtPoint, type ProfileRegion } from '@3da/sketch';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectCanvasToSketch } from '../sketchProjection';

export type ExtrudeRegionPickBinding = {
  readonly active: boolean;
  readonly frame: PlaneFrame;
  readonly regions: readonly ProfileRegion[];
  readonly pickedIds: readonly NodeId[];
  readonly hoveredRegionId: NodeId | null;
  readonly onHoverRegion: (id: NodeId | null) => void;
  readonly onToggleRegion: (id: NodeId) => void;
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
