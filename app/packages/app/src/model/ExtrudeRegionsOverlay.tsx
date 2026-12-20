import type { ReactElement } from 'react';
import type { CameraState, Vec2Mm } from '@3da/core';
import type { ProfileRegion } from '@3da/sketch';
import { useViewportProjector } from '../camera/ViewportOverlayLayer';
import { projectSketchToCanvas } from '../sketchProjection';
import type { ExtrudeRegionPickBinding } from './extrudeRegionPick';
import type { GhostAxisPickBinding } from './ghostAxisPick';
import type { GhostCurvePickBinding } from './ghostCurvePick';
import type { GhostProfilePickBinding } from './ghostProfilePick';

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

function OwnRegionsPaths(props: {
  readonly regions: readonly ProfileRegion[];
  readonly pickedSet: ReadonlySet<string>;
  readonly hoveredRegionId: string | null;
  readonly project: (pt: Vec2Mm) => { readonly x: number; readonly y: number };
}): ReactElement {
  return (
    <>
      {props.regions.map((region) => {
        const id = region.outer.id;
        const picked = props.pickedSet.has(id);
        const hovered = props.hoveredRegionId === id;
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
            data-depth={String(region.depth)}
            d={regionToSvgPath(region, props.project)}
            fill={fill}
            fillRule="evenodd"
            stroke={stroke}
            strokeWidth={hovered ? 2.2 : 1.5}
            strokeDasharray={picked ? undefined : '5 4'}
          />
        );
      })}
    </>
  );
}

function OpenCurvePaths(props: {
  readonly curves: NonNullable<ExtrudeRegionPickBinding['curves']>;
  readonly pickedCurveSet: ReadonlySet<string>;
  readonly hoveredCurveId: string | null | undefined;
  readonly project: (pt: Vec2Mm) => { readonly x: number; readonly y: number };
}): ReactElement {
  return (
    <g data-testid="extrude-curves">
      {props.curves.map((curve) => {
        const picked = props.pickedCurveSet.has(curve.id);
        const hovered = props.hoveredCurveId === curve.id;
        const d = curve.pointsMm
          .map((pt, idx) => {
            const px = props.project(pt);
            return `${idx === 0 ? 'M' : 'L'}${px.x.toFixed(1)} ${px.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <path
            key={curve.id}
            data-testid={`extrude-curve-${curve.id}`}
            data-picked={picked ? 'true' : 'false'}
            data-hovered={hovered ? 'true' : 'false'}
            d={d}
            fill="none"
            stroke={picked ? '#2ec4c6' : hovered ? '#d9dde1' : '#8b939b'}
            strokeWidth={picked || hovered ? 3.2 : 2}
            strokeDasharray={picked ? undefined : '5 4'}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}

/** Projects closed sketch regions and open curves onto the 3D canvas for Extrude Pick feedback. */
export function ExtrudeRegionsOverlay(props: {
  readonly binding: ExtrudeRegionPickBinding;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement | null {
  const { binding, viewport } = props;
  const { camera, projectSketchToScreen } = useViewportProjector(props.camera, props.viewport);
  const showRegions =
    !binding.suppressOwnRegionsOverlay &&
    binding.pickFilter !== 'curves' &&
    binding.pickFilter !== 'faces' &&
    binding.pickFilter !== 'bodies';
  const showCurves =
    binding.pickFilter === 'curves' && !binding.ghostCurves && (binding.curves?.length ?? 0) > 0;
  const ghostSources = binding.ghosts?.sources ?? [];
  const ghostCurveSources = binding.ghostCurves?.sources ?? [];
  const axisSources = binding.axes?.sources ?? [];
  if (
    (!showRegions || binding.regions.length === 0) &&
    !showCurves &&
    ghostSources.length === 0 &&
    ghostCurveSources.length === 0 &&
    axisSources.length === 0
  ) {
    return null;
  }
  const pickedSet = new Set(binding.pickedIds);
  const pickedCurveSet = new Set(binding.pickedCurveIds ?? []);
  const orderedRegions = showRegions ? [...binding.regions].sort((a, b) => a.depth - b.depth) : [];
  const project = (pt: Vec2Mm) => projectSketchToScreen(pt, binding.frame);
  return (
    <svg
      data-testid="extrude-regions-overlay"
      width={viewport.width}
      height={viewport.height}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 4 }}
    >
      {orderedRegions.length > 0 ? (
        <OwnRegionsPaths
          regions={orderedRegions}
          pickedSet={pickedSet}
          hoveredRegionId={binding.hoveredRegionId}
          project={project}
        />
      ) : null}
      {showCurves && binding.curves ? (
        <OpenCurvePaths
          curves={binding.curves}
          pickedCurveSet={pickedCurveSet}
          hoveredCurveId={binding.hoveredCurveId}
          project={project}
        />
      ) : null}
      {binding.ghosts ? (
        <GhostProfilePaths ghosts={binding.ghosts} camera={camera} viewport={viewport} />
      ) : null}
      {binding.ghostCurves ? (
        <GhostCurvePaths ghostCurves={binding.ghostCurves} camera={camera} viewport={viewport} />
      ) : null}
      {binding.axes ? (
        <GhostAxisPaths axes={binding.axes} camera={camera} viewport={viewport} />
      ) : null}
    </svg>
  );
}

/**
 * Ghost sketch profiles (frame `mt-06`): invisible until hovered, then filled turquoise; the
 * ghost linework itself is drawn by the scene. Paths carry test ids so journeys can aim at them.
 */
function GhostProfilePaths(props: {
  readonly ghosts: GhostProfilePickBinding;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement {
  const { ghosts, camera, viewport } = props;
  return (
    <g data-testid="ghost-profiles">
      {ghosts.sources.flatMap((source) => {
        const project = (pt: Vec2Mm) => projectSketchToCanvas(pt, viewport, camera, source.frame);
        return source.regions.map((region) => {
          const hovered =
            ghosts.hovered?.sketchId === source.sketchId &&
            ghosts.hovered.regionId === region.outer.id;
          return (
            <path
              key={`${source.sketchId}:${region.outer.id}`}
              data-testid="ghost-profile"
              data-sketch-id={source.sketchId}
              data-region-id={region.outer.id}
              data-hovered={hovered ? 'true' : 'false'}
              d={regionToSvgPath(region, project)}
              fill={hovered ? 'rgba(46, 196, 198, 0.2)' : 'none'}
              fillRule="evenodd"
              stroke={hovered ? '#2ec4c6' : 'none'}
              strokeWidth={2.4}
            />
          );
        });
      })}
    </g>
  );
}

function GhostCurvePaths(props: {
  readonly ghostCurves: GhostCurvePickBinding;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement {
  const { ghostCurves, camera, viewport } = props;
  return (
    <g data-testid="ghost-curves">
      {ghostCurves.sources.flatMap((source) => {
        const project = (pt: Vec2Mm) => projectSketchToCanvas(pt, viewport, camera, source.frame);
        return source.curves.map((curve) => {
          const hovered =
            ghostCurves.hovered?.sketchId === source.sketchId &&
            ghostCurves.hovered.curveId === curve.id;
          const d = curve.pointsMm
            .map((pt, idx) => {
              const px = project(pt);
              return `${idx === 0 ? 'M' : 'L'}${px.x.toFixed(1)} ${px.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <path
              key={`${source.sketchId}:${curve.id}`}
              data-testid="ghost-curve"
              data-sketch-id={source.sketchId}
              data-curve-id={curve.id}
              data-hovered={hovered ? 'true' : 'false'}
              d={d}
              fill="none"
              stroke={hovered ? '#2ec4c6' : '#8b939b'}
              strokeWidth={hovered ? 3.2 : 2}
              strokeDasharray="5 4"
              strokeLinecap="round"
            />
          );
        });
      })}
    </g>
  );
}

const AXIS_COLOR = '#ff8a3d';

/**
 * Ghost sketch lines pickable as the Revolve axis (frame `mt-15`): invisible until hovered, then
 * orange; the line already used as the axis stays orange and dashed. Paths carry test ids so
 * journeys can aim at them.
 */
function GhostAxisPaths(props: {
  readonly axes: GhostAxisPickBinding;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement {
  const { axes, camera, viewport } = props;
  return (
    <g data-testid="ghost-axes">
      {axes.sources.flatMap((source) =>
        source.lines.map((line) => {
          const a = projectSketchToCanvas(line.startMm, viewport, camera, source.frame);
          const b = projectSketchToCanvas(line.endMm, viewport, camera, source.frame);
          const hovered =
            axes.hovered?.sketchId === source.sketchId && axes.hovered.entityId === line.entityId;
          const picked =
            axes.picked?.sketchId === source.sketchId && axes.picked.entityId === line.entityId;
          return (
            <path
              key={`${source.sketchId}:${line.entityId}`}
              data-testid="ghost-axis"
              data-sketch-id={source.sketchId}
              data-entity-id={line.entityId}
              data-hovered={hovered ? 'true' : 'false'}
              data-picked={picked ? 'true' : 'false'}
              d={`M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`}
              fill="none"
              stroke={hovered || picked ? AXIS_COLOR : 'none'}
              strokeWidth={hovered ? 3 : 2}
              strokeDasharray={picked && !hovered ? '8 6' : undefined}
            />
          );
        }),
      )}
    </g>
  );
}
