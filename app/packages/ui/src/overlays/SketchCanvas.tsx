import type { ReactElement } from 'react';
import type { Point2D, SnapResult } from '@3da/core';
import {
  buildArcSvgPath,
  computeLoupePosition,
  type GridLineDescriptor,
  type ViewportRect,
} from './canvasGeometry';
import {
  DimensionArrowDefs,
  DimensionLeaderGroup,
  type RenderDimensionLeader,
} from './DimensionLeaders';
import { BlockedDragIndicator, type RenderBlockedDrag } from './BlockedDragIndicator';
import { GhostFlatLayer, type RenderGhostFlatBody } from './GhostFlatLayer';
import {
  appliedStrokeStyle,
  renderAppliedSplines,
  renderSketchGridAndAxes,
  type RenderSpline,
} from './sketchStrokeStyle';
import './canvas.css';

export type { RenderBlockedDrag } from './BlockedDragIndicator';

export type RenderPoint = {
  readonly id: string;
  readonly posPx: Point2D;
  readonly selected?: boolean | undefined;
  readonly hovered?: boolean | undefined;
  readonly openEnd?: boolean | undefined;
  readonly construction?: boolean | undefined;
  readonly reference?: boolean | undefined;
  readonly referenceBroken?: boolean | undefined;
  readonly highlighted?: boolean | undefined;
  readonly blocked?: boolean | undefined;
};

export type RenderLine = {
  readonly id: string;
  readonly startPx: Point2D;
  readonly endPx: Point2D;
  readonly construction?: boolean | undefined;
  readonly reference?: boolean | undefined;
  readonly referenceBroken?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly preview?: boolean | undefined;
  readonly highlighted?: boolean | undefined;
  readonly blocked?: boolean | undefined;
  readonly layerColor?: string | undefined;
};

export type RenderCircle = {
  readonly id: string;
  readonly centerPx: Point2D;
  readonly radiusPx: number;
  readonly construction?: boolean | undefined;
  readonly reference?: boolean | undefined;
  readonly referenceBroken?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly preview?: boolean | undefined;
  readonly fillClosed?: boolean | undefined;
  readonly highlighted?: boolean | undefined;
  readonly blocked?: boolean | undefined;
  readonly layerColor?: string | undefined;
};

export type RenderArc = {
  readonly id: string;
  readonly startPx: Point2D;
  readonly endPx: Point2D;
  readonly radiusPx: number;
  readonly sweepDeg: number;
  readonly ccw: boolean;
  readonly construction?: boolean | undefined;
  readonly reference?: boolean | undefined;
  readonly referenceBroken?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly preview?: boolean | undefined;
  readonly highlighted?: boolean | undefined;
  readonly blocked?: boolean | undefined;
  readonly layerColor?: string | undefined;
};

export type RenderProfileRegion = {
  readonly id: string;
  readonly outerPx: readonly Point2D[];
  readonly holesPx: readonly (readonly Point2D[])[];
  readonly hovered?: boolean | undefined;
};

export type SketchSceneData = {
  readonly viewport: ViewportRect;
  readonly originPx: Point2D;
  readonly gridLines: readonly GridLineDescriptor[];
  readonly closedRegionsPx: readonly RenderProfileRegion[];
  readonly previewPolygonPx: readonly Point2D[] | null;
  readonly ghostFlatBodies?: readonly RenderGhostFlatBody[] | undefined;
  readonly ghostFlatTransform?: string | undefined;
  readonly appliedLines: readonly RenderLine[];
  readonly appliedCircles: readonly RenderCircle[];
  readonly appliedArcs: readonly RenderArc[];
  readonly appliedSplines?: readonly RenderSpline[] | undefined;
  readonly appliedPoints: readonly RenderPoint[];
  readonly previewLines: readonly RenderLine[];
  readonly previewCircles: readonly RenderCircle[];
  readonly previewArcs: readonly RenderArc[];
  readonly previewPoints: readonly RenderPoint[];
  readonly dimensionLeaders?: readonly RenderDimensionLeader[] | undefined;
  readonly snap: { readonly posPx: Point2D; readonly result: SnapResult } | null;
  readonly loupeTargetPx: Point2D | null;
  readonly blockedDrag?: RenderBlockedDrag | null | undefined;
};

function renderAppliedCirclesAndArcs(scene: SketchSceneData): ReactElement {
  return (
    <>
      {scene.appliedCircles.map((circle) => {
        const s = appliedStrokeStyle(circle);
        return (
          <g
            key={circle.id}
            data-blocked={circle.blocked ? 'true' : undefined}
            data-reference={circle.reference ? 'true' : undefined}
          >
            {s.glowColor ? (
              <circle
                cx={circle.centerPx.x}
                cy={circle.centerPx.y}
                r={circle.radiusPx}
                fill="none"
                stroke={s.glowColor}
                strokeWidth={6}
                strokeOpacity={s.glowOpacity}
              />
            ) : null}
            <circle
              cx={circle.centerPx.x}
              cy={circle.centerPx.y}
              r={circle.radiusPx}
              fill="none"
              fillOpacity={0}
              stroke={s.stroke}
              strokeWidth={s.strokeWidth}
              strokeDasharray={circle.reference ? '8 5' : circle.construction ? '6 5' : undefined}
            />
          </g>
        );
      })}
      {scene.appliedArcs.map((arc) => {
        const d = buildArcSvgPath(arc.startPx, arc.endPx, arc.radiusPx, arc.sweepDeg, arc.ccw);
        const s = appliedStrokeStyle(arc);
        return (
          <g
            key={arc.id}
            data-blocked={arc.blocked ? 'true' : undefined}
            data-reference={arc.reference ? 'true' : undefined}
          >
            {s.glowColor ? (
              <path
                d={d}
                fill="none"
                stroke={s.glowColor}
                strokeWidth={7}
                strokeOpacity={s.glowOpacity}
              />
            ) : null}
            <path
              d={d}
              fill="none"
              stroke={s.stroke}
              strokeWidth={s.strokeWidth}
              strokeDasharray={arc.reference ? '8 5' : arc.construction ? '6 5' : undefined}
            />
          </g>
        );
      })}
    </>
  );
}

function buildLoopSvgSubpath(points: readonly Point2D[]): string {
  const first = points[0];
  if (!first || points.length < 3) {
    return '';
  }
  const cmds = [`M${first.x.toFixed(1)} ${first.y.toFixed(1)}`];
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt) {
      cmds.push(`L${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
    }
  }
  cmds.push('Z');
  return cmds.join(' ');
}

function buildRegionSvgPath(
  outerPx: readonly Point2D[],
  holesPx: readonly (readonly Point2D[])[],
): string {
  return [outerPx, ...holesPx].map(buildLoopSvgSubpath).filter(Boolean).join(' ');
}

function renderPointsAndLines(scene: SketchSceneData): ReactElement {
  return (
    <>
      {scene.closedRegionsPx.map((region) => (
        <path
          key={`region-${region.id}`}
          data-testid={`profile-region-${region.id}`}
          data-hovered={region.hovered ? 'true' : 'false'}
          data-hole-count={String(region.holesPx.length)}
          d={buildRegionSvgPath(region.outerPx, region.holesPx)}
          fill="#1fd1c1"
          fillOpacity={region.hovered ? 0.28 : 0.16}
          fillRule="evenodd"
        />
      ))}

      {scene.previewPolygonPx ? (
        <polygon
          points={scene.previewPolygonPx
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ')}
          fill="#1fd1c1"
          fillOpacity={0.1}
        />
      ) : null}

      {scene.appliedLines.map((line) => {
        const s = appliedStrokeStyle(line);
        const refStatus = line.reference
          ? line.referenceBroken
            ? 'fixed-copy'
            : 'linked'
          : undefined;
        return (
          <g
            key={line.id}
            data-blocked={line.blocked ? 'true' : undefined}
            data-reference={line.reference ? 'true' : undefined}
            data-entity-kind={line.reference ? 'line' : undefined}
            data-reference-status={refStatus}
          >
            {s.glowColor ? (
              <line
                x1={line.startPx.x}
                y1={line.startPx.y}
                x2={line.endPx.x}
                y2={line.endPx.y}
                stroke={s.glowColor}
                strokeWidth={7}
                strokeOpacity={s.glowOpacity}
              />
            ) : null}
            <line
              x1={line.startPx.x}
              y1={line.startPx.y}
              x2={line.endPx.x}
              y2={line.endPx.y}
              stroke={s.stroke}
              strokeWidth={s.strokeWidth}
              strokeDasharray={
                line.reference ? '8 5' : line.construction || line.dashed ? '6 5' : undefined
              }
            />
          </g>
        );
      })}

      {renderAppliedCirclesAndArcs(scene)}
      {renderAppliedSplines(scene.appliedSplines)}
    </>
  );
}

function renderPreviewGeometry(scene: SketchSceneData): ReactElement {
  return (
    <>
      {scene.previewLines.map((line) => (
        <line
          key={line.id}
          x1={line.startPx.x}
          y1={line.startPx.y}
          x2={line.endPx.x}
          y2={line.endPx.y}
          stroke="#1fd1c1"
          strokeWidth={2.4}
          strokeDasharray={line.dashed || line.construction ? '8 5' : undefined}
        />
      ))}

      {scene.previewCircles.map((circle) => (
        <circle
          key={circle.id}
          cx={circle.centerPx.x}
          cy={circle.centerPx.y}
          r={circle.radiusPx}
          fill="none"
          stroke="#1fd1c1"
          strokeWidth={2.4}
          strokeDasharray={circle.dashed ? '8 5' : undefined}
        />
      ))}

      {scene.previewArcs.map((arc) => (
        <path
          key={arc.id}
          d={buildArcSvgPath(arc.startPx, arc.endPx, arc.radiusPx, arc.sweepDeg, arc.ccw)}
          fill="none"
          stroke="#1fd1c1"
          strokeWidth={2.4}
          strokeDasharray={arc.dashed ? '8 5' : undefined}
        />
      ))}
    </>
  );
}

function renderAppliedPoint(pt: RenderPoint, nodeScale: number): ReactElement {
  const accent = pt.blocked ? '#ff8a3d' : '#1fd1c1';
  const showRing = pt.blocked || pt.selected || pt.hovered || pt.highlighted;
  if (pt.reference) {
    return (
      <g
        key={pt.id}
        data-blocked={pt.blocked ? 'true' : undefined}
        data-reference="true"
        data-entity-kind="point"
        data-reference-status={pt.referenceBroken ? 'fixed-copy' : 'linked'}
      >
        {showRing ? (
          <circle
            cx={pt.posPx.x}
            cy={pt.posPx.y}
            r={12 * nodeScale}
            fill={accent}
            fillOpacity={0.18}
            stroke={accent}
            strokeWidth={1.8}
          />
        ) : null}
        <circle
          cx={pt.posPx.x}
          cy={pt.posPx.y}
          r={3.2 * nodeScale}
          fill="#1b1e21"
          stroke={pt.blocked ? '#ff8a3d' : pt.selected || pt.highlighted ? '#1fd1c1' : '#8b939b'}
          strokeWidth={2.2}
        />
      </g>
    );
  }
  return (
    <g key={pt.id} data-blocked={pt.blocked ? 'true' : undefined}>
      {pt.openEnd ? (
        <circle
          cx={pt.posPx.x}
          cy={pt.posPx.y}
          r={14 * nodeScale}
          fill="none"
          stroke="#ff9145"
          strokeWidth={2}
          strokeDasharray="4 3"
        />
      ) : null}
      {showRing ? (
        <circle
          cx={pt.posPx.x}
          cy={pt.posPx.y}
          r={17 * nodeScale}
          fill={accent}
          fillOpacity={pt.blocked ? 0.28 : pt.selected || pt.highlighted ? 0.22 : 0.12}
          stroke={accent}
          strokeWidth={pt.blocked || pt.selected || pt.highlighted ? 2.4 : 1.4}
        />
      ) : null}
      <circle cx={pt.posPx.x} cy={pt.posPx.y} r={9 * nodeScale} fill={accent} fillOpacity={0.18} />
      <circle
        cx={pt.posPx.x}
        cy={pt.posPx.y}
        r={5.5 * nodeScale}
        fill={pt.blocked ? '#ff8a3d' : pt.construction ? '#8d939b' : '#1fd1c1'}
        stroke="#0b0d0f"
        strokeWidth={2}
      />
    </g>
  );
}

function renderNodesAndSnap(scene: SketchSceneData, nodeScale: number): ReactElement {
  return (
    <>
      {scene.appliedPoints.map((pt) => renderAppliedPoint(pt, nodeScale))}

      {scene.previewPoints.map((pt) => (
        <g key={pt.id}>
          <circle
            cx={pt.posPx.x}
            cy={pt.posPx.y}
            r={9 * nodeScale}
            fill="#1fd1c1"
            fillOpacity={0.18}
          />
          <circle
            cx={pt.posPx.x}
            cy={pt.posPx.y}
            r={5.5 * nodeScale}
            fill="#1fd1c1"
            stroke="#0b0d0f"
            strokeWidth={2}
          />
        </g>
      ))}

      {scene.snap ? (
        <circle
          cx={scene.snap.posPx.x}
          cy={scene.snap.posPx.y}
          r={15}
          fill="none"
          stroke="#5cf07c"
          strokeWidth={2}
        />
      ) : null}
    </>
  );
}

function renderPreviewAndNodes(scene: SketchSceneData, nodeScale: number): ReactElement {
  return (
    <>
      {renderPreviewGeometry(scene)}
      {renderNodesAndSnap(scene, nodeScale)}
    </>
  );
}

/** 2D SVG sketch canvas matching design/sketch/mockups/sketch.py and gap.py. */
export function SketchCanvas({
  scene,
  visible = true,
  nodeSizeScale = 1,
}: {
  readonly scene: SketchSceneData;
  readonly visible?: boolean | undefined;
  readonly nodeSizeScale?: number | undefined;
}): ReactElement {
  const { width, height } = scene.viewport;
  const loupeCenter = scene.loupeTargetPx
    ? computeLoupePosition(scene.loupeTargetPx, scene.viewport)
    : null;
  const loupeRadius = 36;
  const loupeZoom = 2.2;

  return (
    <svg
      className={`sketch-svg${visible ? '' : ' sketch-svg--hidden'}`}
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      data-testid="sketch-svg"
      aria-hidden={!visible}
    >
      <defs>
        <DimensionArrowDefs />
        <radialGradient id="grid-grad" cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="75%" stopColor="#ffffff" stopOpacity={0.7} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
        </radialGradient>
        <mask id="grid-fade">
          <rect width={width} height={height} fill="url(#grid-grad)" />
        </mask>
        {loupeCenter ? (
          <clipPath id="loupe-clip">
            <circle cx={loupeCenter.x} cy={loupeCenter.y} r={loupeRadius} />
          </clipPath>
        ) : null}
      </defs>

      {renderSketchGridAndAxes(scene.viewport, scene.originPx, scene.gridLines)}
      <GhostFlatLayer bodies={scene.ghostFlatBodies} transform={scene.ghostFlatTransform} />
      {renderPointsAndLines(scene)}
      {scene.dimensionLeaders && scene.dimensionLeaders.length > 0 ? (
        <DimensionLeaderGroup leaders={scene.dimensionLeaders} />
      ) : null}
      {renderPreviewAndNodes(scene, nodeSizeScale)}
      <BlockedDragIndicator blockedDrag={scene.blockedDrag} />

      {loupeCenter && scene.loupeTargetPx ? (
        <g data-testid="close-gap-loupe">
          <g clipPath="url(#loupe-clip)">
            <rect
              x={loupeCenter.x - loupeRadius}
              y={loupeCenter.y - loupeRadius}
              width={loupeRadius * 2}
              height={loupeRadius * 2}
              fill="#1b1e22"
            />
            <g
              transform={`translate(${loupeCenter.x.toFixed(1)} ${loupeCenter.y.toFixed(1)}) scale(${String(loupeZoom)}) translate(${(-scene.loupeTargetPx.x).toFixed(1)} ${(-scene.loupeTargetPx.y).toFixed(1)})`}
            >
              {renderPointsAndLines(scene)}
              {renderPreviewAndNodes(scene, nodeSizeScale)}
            </g>
          </g>
          <circle
            cx={loupeCenter.x}
            cy={loupeCenter.y}
            r={loupeRadius}
            fill="none"
            stroke="#ffffff"
            strokeOpacity={0.75}
            strokeWidth={2}
          />
          <circle cx={loupeCenter.x} cy={loupeCenter.y} r={2} fill="#ffffff" />
        </g>
      ) : null}
    </svg>
  );
}
