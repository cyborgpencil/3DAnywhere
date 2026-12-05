import type { ReactElement } from 'react';
import type { CameraState, Vec2Mm } from '@3da/core';
import type { ProfileRegion } from '@3da/sketch';
import { projectSketchToCanvas } from '../sketchProjection';
import type { ExtrudeRegionPickBinding } from './extrudeRegionPick';

function ringToSvgPath(
  ring: readonly Vec2Mm[],
  project: (pt: Vec2Mm) => { readonly x: number; readonly y: number },
): string {
  if (ring.length === 0) return '';
  const cmds = ring.map((pt, idx) => {
    const px = project(pt);
    return `${idx === 0 ? 'M' : 'L'}${px.x.toFixed(1)} ${px.y.toFixed(1)}`;
  });
  return `${cmds.join('')}Z`;
}

function regionToSvgPath(
  region: ProfileRegion,
  project: (pt: Vec2Mm) => { readonly x: number; readonly y: number },
): string {
  const outer = ringToSvgPath(region.outer.polygonMm, project);
  const holes = region.holes.map((hole) => ringToSvgPath(hole.polygonMm, project)).join(' ');
  return holes === '' ? outer : `${outer} ${holes}`;
}

/** Projects closed sketch regions (with even-odd holes) onto the 3D canvas for Extrude Pick feedback. */
export function ExtrudeRegionsOverlay(props: {
  readonly binding: ExtrudeRegionPickBinding;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement | null {
  const { binding, camera, viewport } = props;
  if (binding.regions.length === 0) return null;
  const pickedSet = new Set(binding.pickedIds);
  const project = (pt: Vec2Mm) => projectSketchToCanvas(pt, viewport, camera, binding.frame);
  return (
    <svg
      data-testid="extrude-regions-overlay"
      width={viewport.width}
      height={viewport.height}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 4,
      }}
    >
      {binding.regions.map((region) => {
        const id = region.outer.id;
        const picked = pickedSet.has(id);
        const hovered = binding.hoveredRegionId === id;
        const stroke = picked ? '#2ec4c6' : hovered ? '#d9dde1' : '#8b939b';
        const fill = picked
          ? hovered
            ? 'rgba(46, 196, 198, 0.28)'
            : 'rgba(46, 196, 198, 0.16)'
          : hovered
            ? 'rgba(217, 221, 225, 0.14)'
            : 'rgba(139, 147, 155, 0.05)';
        return (
          <path
            key={id}
            data-testid={`extrude-region-${id}`}
            data-picked={picked ? 'true' : 'false'}
            d={regionToSvgPath(region, project)}
            fill={fill}
            fillRule="evenodd"
            stroke={stroke}
            strokeWidth={hovered ? 2.2 : 1.5}
            strokeDasharray={picked ? undefined : '5 4'}
          />
        );
      })}
    </svg>
  );
}
