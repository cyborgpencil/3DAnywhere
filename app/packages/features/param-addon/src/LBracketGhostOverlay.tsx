import type { ReactElement } from 'react';
import type { DisplayUnit, ParametricValues, Vec3 } from '@3da/core';
import { readLBracketDims } from './lBracketPlan';
import { formatParamLength } from './paramUnits';

export type ScreenProjection = {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
};

export type WorldToScreenProjector = (worldMm: Vec3) => ScreenProjection | null;

type RingSpec = {
  readonly key: string;
  readonly testId: string;
  readonly points: string;
  readonly stroke: string;
};

function sampleHoleRingPoints(
  axis: 'A' | 'B',
  centerPos: number,
  widthMm: number,
  diaMm: number,
  project: WorldToScreenProjector,
): string {
  const r = Math.max(0.5, diaMm / 2);
  const zc = widthMm / 2;
  const pts: string[] = [];
  const steps = 20;
  for (let i = 0; i < steps; i += 1) {
    const a = (2 * Math.PI * i) / steps;
    const world: Vec3 =
      axis === 'A'
        ? { x: centerPos + r * Math.cos(a), y: 0, z: zc + r * Math.sin(a) }
        : { x: 0, y: centerPos + r * Math.cos(a), z: zc + r * Math.sin(a) };
    const scr = project(world);
    if (!scr || !scr.visible) return '';
    pts.push(`${scr.x.toFixed(1)},${scr.y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function buildHoleRings(
  values: ParametricValues,
  project: WorldToScreenProjector,
): readonly RingSpec[] {
  const d = readLBracketDims(values);
  const rings: RingSpec[] = [];
  for (let i = 0; i < d.legAHoles; i += 1) {
    const cx = d.legA - d.legAHoleEdgeOffset - i * d.legAHoleSpacing;
    const points = sampleHoleRingPoints('A', cx, d.width, d.legAHoleDia, project);
    if (points) {
      rings.push({
        key: `a-${String(i)}`,
        testId: `lbracket-ghost-hole-a-${String(i)}`,
        points,
        stroke: '#2ec4c6',
      });
    }
  }
  for (let i = 0; i < d.legBHoles; i += 1) {
    const cy = d.legB - d.legBHoleEdgeOffset - i * d.legBHoleSpacing;
    const points = sampleHoleRingPoints('B', cy, d.width, d.legBHoleDia, project);
    if (points) {
      rings.push({
        key: `b-${String(i)}`,
        testId: `lbracket-ghost-hole-b-${String(i)}`,
        points,
        stroke: '#ff8a3d',
      });
    }
  }
  return rings;
}

function clampBadgePos(
  proj: ScreenProjection | null,
  viewport: { readonly width: number; readonly height: number },
  fallbackLeft: number,
  fallbackTop: number,
): { readonly left: number; readonly top: number } {
  const minLeft = viewport.width < 1000 && viewport.width >= 560 ? 382 : 8;
  const maxLeft = Math.max(minLeft, viewport.width - 180);
  const maxTop = Math.max(12, viewport.height - 44);
  const rawX = proj && proj.visible ? proj.x : fallbackLeft;
  const rawY = proj && proj.visible ? proj.y : fallbackTop;
  return {
    left: Math.min(Math.max(minLeft, rawX), maxLeft),
    top: Math.min(Math.max(12, rawY), maxTop),
  };
}

function formatLegLabel(
  legName: 'Leg A' | 'Leg B',
  lengthMm: number,
  holes: number,
  holeDiaMm: number,
  unit: DisplayUnit,
): string {
  const lenText = formatParamLength(lengthMm, unit, 1, 2);
  if (holes <= 0) return `${legName} · ${lenText} · 0 holes`;
  const diaText = formatParamLength(holeDiaMm, unit, 2, 3);
  return `${legName} · ${lenText} · ${String(holes)}× Ø${diaText}`;
}

/** Projects Leg A & Leg B labels and per-leg hole rings onto the live L-bracket ghost preview. */
export function LBracketGhostOverlay(props: {
  readonly values: ParametricValues;
  readonly displayUnit: DisplayUnit;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projectWorldToScreen: WorldToScreenProjector;
}): ReactElement {
  const { values, displayUnit, viewport, projectWorldToScreen } = props;
  const d = readLBracketDims(values);
  const rings = buildHoleRings(values, projectWorldToScreen);
  const legAProj = projectWorldToScreen({ x: d.legA * 0.62, y: 0, z: d.width + 6 });
  const legBProj = projectWorldToScreen({ x: 0, y: d.legB * 0.62, z: d.width + 6 });
  const isInner = viewport.width < 1000;
  const posA = clampBadgePos(
    legAProj,
    viewport,
    isInner ? 440 : Math.round(viewport.width * 0.64),
    Math.round(viewport.height * 0.56),
  );
  const posB = clampBadgePos(
    legBProj,
    viewport,
    isInner ? 440 : Math.round(viewport.width * 0.52),
    Math.round(viewport.height * 0.28),
  );

  return (
    <div className="lbracket-ghost-overlay" data-testid="lbracket-ghost-overlay">
      <svg width={viewport.width} height={viewport.height}>
        {rings.map((ring) => (
          <polygon
            key={ring.key}
            data-testid={ring.testId}
            points={ring.points}
            fill="rgba(21, 24, 27, 0.45)"
            stroke={ring.stroke}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}
      </svg>
      <div
        className="lbracket-ghost-badge"
        data-testid="lbracket-ghost-badge-a"
        style={{ left: posA.left, top: posA.top }}
      >
        {formatLegLabel('Leg A', d.legA, d.legAHoles, d.legAHoleDia, displayUnit)}
      </div>
      <div
        className="lbracket-ghost-badge lbracket-ghost-badge--b"
        data-testid="lbracket-ghost-badge-b"
        style={{ left: posB.left, top: posB.top }}
      >
        {formatLegLabel('Leg B', d.legB, d.legBHoles, d.legBHoleDia, displayUnit)}
      </div>
    </div>
  );
}
