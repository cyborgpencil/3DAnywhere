import type { ReactElement } from 'react';
import type { Vec3Mm } from '@3da/core';
import { formatSnapCoords } from './snapQuery';
import type { UniversalSnapMatch, UniversalSnapProjectFn } from './types';
import './ref-snap-overlay.css';

export type RefSnapOverlayProps = {
  readonly match: UniversalSnapMatch | null;
  readonly projectWorldToScreen?: UniversalSnapProjectFn | undefined;
};

function renderCrossSectionGuides(
  match: UniversalSnapMatch,
  project: UniversalSnapProjectFn | undefined,
): ReactElement | null {
  const { target } = match;
  if (!project) return null;
  const guide =
    target.crossSection ??
    (target.circleCenterMm && target.circleAxisU && target.circleAxisV && target.radiusMm
      ? {
          shape: 'circle' as const,
          centerMm: target.circleCenterMm,
          axisU: target.circleAxisU,
          axisV: target.circleAxisV,
          halfU: target.radiusMm,
          halfV: target.radiusMm,
        }
      : null);
  if (!guide) return null;
  const c = guide.centerMm;
  const addScaled = (
    axis: { readonly x: number; readonly y: number; readonly z: number },
    s: number,
  ): Vec3Mm => ({
    x: c.x + axis.x * s,
    y: c.y + axis.y * s,
    z: c.z + axis.z * s,
  });
  const pts = [
    addScaled(guide.axisU, guide.halfU),
    addScaled(guide.axisU, -guide.halfU),
    addScaled(guide.axisV, guide.halfV),
    addScaled(guide.axisV, -guide.halfV),
    c,
  ].map(project);
  if (pts.some((p) => !p.visible)) return null;
  const [right, left, top, bottom, center] = pts;
  if (!right || !left || !top || !bottom || !center) return null;
  return (
    <g opacity={0.85} data-testid="ref-cross-section-guides" data-snap-shape={guide.shape}>
      <line
        x1={left.x}
        y1={left.y}
        x2={right.x}
        y2={right.y}
        stroke="#2ec4c6"
        strokeWidth={1.3}
        strokeDasharray="4 4"
      />
      <line
        x1={top.x}
        y1={top.y}
        x2={bottom.x}
        y2={bottom.y}
        stroke="#2ec4c6"
        strokeWidth={1.3}
        strokeDasharray="4 4"
      />
      <circle cx={center.x} cy={center.y} r={3.5} fill="none" stroke="#2ec4c6" strokeWidth={1.6} />
      <circle cx={right.x} cy={right.y} r={3} fill="#2ec4c6" opacity={0.75} />
      <circle cx={left.x} cy={left.y} r={3} fill="#2ec4c6" opacity={0.75} />
      <circle cx={top.x} cy={top.y} r={3} fill="#2ec4c6" opacity={0.75} />
      <circle cx={bottom.x} cy={bottom.y} r={3} fill="#2ec4c6" opacity={0.75} />
    </g>
  );
}

function renderReticleGlyph(
  x: number,
  y: number,
  kind: UniversalSnapMatch['target']['kind'],
): ReactElement {
  if (kind === 'circle-quadrant' || kind === 'rect-midpoint') {
    return (
      <g>
        <circle cx={x} cy={y} r={8.5} fill="none" stroke="#2ec4c6" strokeWidth={2.2} />
        <rect
          x={x - 5}
          y={y - 5}
          width={10}
          height={10}
          transform={`rotate(45 ${String(x)} ${String(y)})`}
          fill="none"
          stroke="#ffd166"
          strokeWidth={1.6}
        />
        <circle cx={x} cy={y} r={2.3} fill="#ffd166" />
      </g>
    );
  }
  if (kind === 'face-center' || kind === 'edge-midpoint') {
    return (
      <g>
        <rect
          x={x - 6}
          y={y - 6}
          width={12}
          height={12}
          transform={kind === 'face-center' ? `rotate(45 ${String(x)} ${String(y)})` : undefined}
          fill="rgba(46, 196, 198, 0.2)"
          stroke="#2ec4c6"
          strokeWidth={2}
        />
        <circle cx={x} cy={y} r={2.3} fill="#ffd166" />
      </g>
    );
  }
  return (
    <g>
      <circle cx={x} cy={y} r={8.5} fill="none" stroke="#2ec4c6" strokeWidth={2.2} />
      <line x1={x - 12} y1={y} x2={x + 12} y2={y} stroke="#2ec4c6" strokeWidth={1.6} />
      <line x1={x} y1={y - 12} x2={x} y2={y + 12} stroke="#2ec4c6" strokeWidth={1.6} />
      <circle cx={x} cy={y} r={2.5} fill="#ffd166" />
    </g>
  );
}

/** Non-blocking hover snap reticle + label pill rendered only when a universal snap matches. */
export function RefSnapOverlay(props: RefSnapOverlayProps): ReactElement | null {
  const { match, projectWorldToScreen } = props;
  if (!match) return null;
  const { target, screen } = match;
  const coords = formatSnapCoords(target.worldMm, match.unit, match.precision);
  return (
    <div
      className="ref-snap-overlay"
      data-testid="ref-snap-overlay"
      data-snap-kind={target.kind}
      data-snap-label={target.label}
      data-snap-quadrant={target.quadrant ?? ''}
      data-snap-shape={target.crossSection?.shape ?? ''}
    >
      <svg className="ref-snap-svg" aria-hidden="true">
        {renderCrossSectionGuides(match, projectWorldToScreen)}
        {renderReticleGlyph(screen.x, screen.y, target.kind)}
      </svg>
      <div
        className="ref-snap-pill"
        data-testid="ref-snap-pill"
        style={{ left: `${String(screen.x)}px`, top: `${String(screen.y)}px` }}
      >
        <span className="ref-snap-pill__title">{target.label}</span>
        <span className="ref-snap-pill__coords">{coords}</span>
      </div>
    </div>
  );
}
