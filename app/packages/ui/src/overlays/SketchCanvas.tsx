import type { ReactElement } from 'react';
import type { Point2D, SnapResult } from '@3da/core';
import {
  buildArcSvgPath,
  computeLoupePosition,
  type GridLineDescriptor,
  type ViewportRect,
} from './canvasGeometry';
import './canvas.css';

export type RenderPoint = {
  readonly id: string;
  readonly posPx: Point2D;
  readonly selected?: boolean | undefined;
  readonly hovered?: boolean | undefined;
  readonly openEnd?: boolean | undefined;
  readonly construction?: boolean | undefined;
};

export type RenderLine = {
  readonly id: string;
  readonly startPx: Point2D;
  readonly endPx: Point2D;
  readonly construction?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly preview?: boolean | undefined;
};

export type RenderCircle = {
  readonly id: string;
  readonly centerPx: Point2D;
  readonly radiusPx: number;
  readonly construction?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly preview?: boolean | undefined;
  readonly fillClosed?: boolean | undefined;
};

export type RenderArc = {
  readonly id: string;
  readonly startPx: Point2D;
  readonly endPx: Point2D;
  readonly radiusPx: number;
  readonly sweepDeg: number;
  readonly ccw: boolean;
  readonly construction?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly preview?: boolean | undefined;
};

export type SketchSceneData = {
  readonly viewport: ViewportRect;
  readonly originPx: Point2D;
  readonly gridLines: readonly GridLineDescriptor[];
  readonly closedPolygonsPx: readonly (readonly Point2D[])[];
  readonly previewPolygonPx: readonly Point2D[] | null;
  readonly appliedLines: readonly RenderLine[];
  readonly appliedCircles: readonly RenderCircle[];
  readonly appliedArcs: readonly RenderArc[];
  readonly appliedPoints: readonly RenderPoint[];
  readonly previewLines: readonly RenderLine[];
  readonly previewCircles: readonly RenderCircle[];
  readonly previewArcs: readonly RenderArc[];
  readonly previewPoints: readonly RenderPoint[];
  readonly snap: { readonly posPx: Point2D; readonly result: SnapResult } | null;
  readonly loupeTargetPx: Point2D | null;
};

function renderPointsAndLines(scene: SketchSceneData): ReactElement {
  return (
    <>
      {scene.closedPolygonsPx.map((poly, idx) => (
        <polygon
          key={`poly-${String(idx)}`}
          points={poly.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          fill="#1fd1c1"
          fillOpacity={0.16}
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

      {scene.appliedLines.map((line) => (
        <line
          key={line.id}
          x1={line.startPx.x}
          y1={line.startPx.y}
          x2={line.endPx.x}
          y2={line.endPx.y}
          stroke={line.construction ? '#8d939b' : '#dde5ec'}
          strokeWidth={line.construction ? 1.6 : 2.4}
          strokeDasharray={line.construction || line.dashed ? '6 5' : undefined}
        />
      ))}

      {scene.appliedCircles.map((circle) => (
        <circle
          key={circle.id}
          cx={circle.centerPx.x}
          cy={circle.centerPx.y}
          r={circle.radiusPx}
          fill={circle.fillClosed ? '#1fd1c1' : 'none'}
          fillOpacity={circle.fillClosed ? 0.16 : 0}
          stroke={circle.construction ? '#8d939b' : '#dde5ec'}
          strokeWidth={circle.construction ? 1.6 : 2.4}
          strokeDasharray={circle.construction ? '6 5' : undefined}
        />
      ))}

      {scene.appliedArcs.map((arc) => (
        <path
          key={arc.id}
          d={buildArcSvgPath(arc.startPx, arc.endPx, arc.radiusPx, arc.sweepDeg, arc.ccw)}
          fill="none"
          stroke={arc.construction ? '#8d939b' : '#dde5ec'}
          strokeWidth={arc.construction ? 1.6 : 2.4}
          strokeDasharray={arc.construction ? '6 5' : undefined}
        />
      ))}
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

function renderNodesAndSnap(scene: SketchSceneData): ReactElement {
  return (
    <>
      {scene.appliedPoints.map((pt) => (
        <g key={pt.id}>
          {pt.openEnd ? (
            <circle
              cx={pt.posPx.x}
              cy={pt.posPx.y}
              r={14}
              fill="none"
              stroke="#ff9145"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
          ) : null}
          {pt.selected || pt.hovered ? (
            <circle
              cx={pt.posPx.x}
              cy={pt.posPx.y}
              r={17}
              fill="#1fd1c1"
              fillOpacity={pt.selected ? 0.22 : 0.12}
              stroke="#1fd1c1"
              strokeWidth={pt.selected ? 2.4 : 1.4}
            />
          ) : null}
          <circle cx={pt.posPx.x} cy={pt.posPx.y} r={9} fill="#1fd1c1" fillOpacity={0.18} />
          <circle
            cx={pt.posPx.x}
            cy={pt.posPx.y}
            r={5.5}
            fill={pt.construction ? '#8d939b' : '#1fd1c1'}
            stroke="#0b0d0f"
            strokeWidth={2}
          />
        </g>
      ))}

      {scene.previewPoints.map((pt) => (
        <g key={pt.id}>
          <circle cx={pt.posPx.x} cy={pt.posPx.y} r={9} fill="#1fd1c1" fillOpacity={0.18} />
          <circle
            cx={pt.posPx.x}
            cy={pt.posPx.y}
            r={5.5}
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

function renderPreviewAndNodes(scene: SketchSceneData): ReactElement {
  return (
    <>
      {renderPreviewGeometry(scene)}
      {renderNodesAndSnap(scene)}
    </>
  );
}

function renderGridAndAxes(scene: SketchSceneData): ReactElement {
  const { width, height } = scene.viewport;
  return (
    <g mask="url(#grid-fade)">
      {scene.gridLines.map((line, idx) =>
        line.axis === 'x' ? (
          <line
            key={`gx-${String(idx)}`}
            x1={line.posPx}
            y1={0}
            x2={line.posPx}
            y2={height}
            stroke={line.major ? '#3b4148' : '#272b30'}
            strokeWidth={line.major ? 1.1 : line.mid ? 0.7 : 0.35}
          />
        ) : (
          <line
            key={`gy-${String(idx)}`}
            x1={0}
            y1={line.posPx}
            x2={width}
            y2={line.posPx}
            stroke={line.major ? '#3b4148' : '#272b30'}
            strokeWidth={line.major ? 1.1 : line.mid ? 0.7 : 0.35}
          />
        ),
      )}
      <line
        x1={scene.originPx.x}
        y1={scene.originPx.y}
        x2={width}
        y2={scene.originPx.y}
        stroke="#ff4d5e"
        strokeWidth={1.6}
        opacity={0.8}
      />
      <line
        x1={scene.originPx.x}
        y1={scene.originPx.y}
        x2={scene.originPx.x}
        y2={0}
        stroke="#4be37a"
        strokeWidth={1.6}
        opacity={0.8}
      />
      <circle
        cx={scene.originPx.x}
        cy={scene.originPx.y}
        r={5}
        fill="none"
        stroke="#8d939b"
        strokeWidth={1.6}
      />
    </g>
  );
}

/** 2D SVG sketch canvas matching design/sketch/mockups/sketch.py and gap.py. */
export function SketchCanvas({ scene }: { readonly scene: SketchSceneData }): ReactElement {
  const { width, height } = scene.viewport;
  const loupeCenter = scene.loupeTargetPx
    ? computeLoupePosition(scene.loupeTargetPx, scene.viewport)
    : null;
  const loupeRadius = 36;
  const loupeZoom = 2.2;

  return (
    <svg
      className="sketch-svg"
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      data-testid="sketch-svg"
    >
      <defs>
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

      {renderGridAndAxes(scene)}
      {renderPointsAndLines(scene)}
      {renderPreviewAndNodes(scene)}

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
              {renderPreviewAndNodes(scene)}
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
