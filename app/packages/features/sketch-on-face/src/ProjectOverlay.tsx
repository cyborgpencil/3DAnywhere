import type { ReactElement } from 'react';
import type { Point2D, Vec2Mm } from '@3da/core';
import type { ProjectedGeometry } from './projectEdges';
import './project.css';

export type ProjectOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly geometry: ProjectedGeometry;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

/** The projection dropped flat on the sketch plane, dashed violet, before OK (frame `mt-04`). */
export function ProjectOverlay(props: ProjectOverlayProps): ReactElement {
  const { geometry, toScreen } = props;
  return (
    <svg
      className="project-overlay"
      width={props.width}
      height={props.height}
      viewBox={`0 0 ${String(props.width)} ${String(props.height)}`}
      data-testid="project-overlay"
      data-segment-count={geometry.segments.length}
      data-point-count={geometry.strayPoints.length}
      aria-hidden="true"
    >
      {geometry.segments.map((seg, i) => {
        const a = geometry.points[seg.a];
        const b = geometry.points[seg.b];
        if (!a || !b) return null;
        const pa = toScreen(a);
        const pb = toScreen(b);
        return (
          <line
            key={`s${String(i)}`}
            x1={pa.x}
            y1={pa.y}
            x2={pb.x}
            y2={pb.y}
            className="project-overlay__line"
          />
        );
      })}
      {geometry.strayPoints.map((p, i) => {
        const s = toScreen(p);
        return (
          <circle key={`p${String(i)}`} cx={s.x} cy={s.y} r={4} className="project-overlay__dot" />
        );
      })}
    </svg>
  );
}
