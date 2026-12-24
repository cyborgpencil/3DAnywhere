import type { ReactElement } from 'react';
import type { DisplayUnit, ParametricValues, Vec3 } from '@3da/core';
import {
  computeLegHoleGrid,
  effectiveLegHoleDiaMm,
  formatLegHoleTypeShort,
  outerFeatureDiaMm,
  type LBracketLegHoleConfig,
} from './lBracketHoles';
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
  readonly dashed?: boolean | undefined;
};

function sampleHoleRingPoints(
  axis: 'A' | 'B',
  alongMm: number,
  acrossMm: number,
  diaMm: number,
  project: WorldToScreenProjector,
): string {
  const r = Math.max(0.5, diaMm / 2);
  const pts: string[] = [];
  const steps = 20;
  for (let i = 0; i < steps; i += 1) {
    const a = (2 * Math.PI * i) / steps;
    const world: Vec3 =
      axis === 'A'
        ? { x: alongMm + r * Math.cos(a), y: 0, z: acrossMm + r * Math.sin(a) }
        : { x: 0, y: alongMm + r * Math.cos(a), z: acrossMm + r * Math.sin(a) };
    const scr = project(world);
    if (!scr || !scr.visible) return '';
    pts.push(`${scr.x.toFixed(1)},${scr.y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function appendLegRings(
  rings: RingSpec[],
  axis: 'A' | 'B',
  legLenMm: number,
  widthMm: number,
  cfg: LBracketLegHoleConfig,
  stroke: string,
  project: WorldToScreenProjector,
): void {
  const prefix = axis === 'A' ? 'a' : 'b';
  const boreDia = effectiveLegHoleDiaMm(cfg);
  const outerDia = outerFeatureDiaMm(cfg);
  const grid = computeLegHoleGrid(legLenMm, widthMm, cfg);
  grid.forEach((pt, idx) => {
    const borePts = sampleHoleRingPoints(axis, pt.alongMm, pt.acrossMm, boreDia, project);
    if (borePts) {
      rings.push({
        key: `${prefix}-${String(idx)}`,
        testId: `lbracket-ghost-hole-${prefix}-${String(idx)}`,
        points: borePts,
        stroke,
        dashed: cfg.holeType === 'threaded',
      });
    }
    if (outerDia > boreDia + 0.1) {
      const outerPts = sampleHoleRingPoints(axis, pt.alongMm, pt.acrossMm, outerDia, project);
      if (outerPts) {
        rings.push({
          key: `${prefix}-outer-${String(idx)}`,
          testId: `lbracket-ghost-hole-${prefix}-outer-${String(idx)}`,
          points: outerPts,
          stroke,
          dashed: cfg.holeType === 'threaded',
        });
      }
    }
  });
}

function buildHoleRings(
  values: ParametricValues,
  project: WorldToScreenProjector,
): readonly RingSpec[] {
  const d = readLBracketDims(values);
  const rings: RingSpec[] = [];
  appendLegRings(rings, 'A', d.legA, d.width, d.legACfg, '#2ec4c6', project);
  appendLegRings(rings, 'B', d.legB, d.width, d.legBCfg, '#ff8a3d', project);
  return rings;
}

export function clampBadgePos(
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
  cfg: LBracketLegHoleConfig,
  unit: DisplayUnit,
): string {
  const lenText = formatParamLength(lengthMm, unit, 1, 2);
  if (cfg.holes <= 0) return `${legName} · ${lenText} · 0 holes`;
  const diaText = formatParamLength(effectiveLegHoleDiaMm(cfg), unit, 2, 3);
  const countPart =
    cfg.rows > 1 ? `${String(cfg.holes)}×${String(cfg.rows)}` : `${String(cfg.holes)}×`;
  const tag = formatLegHoleTypeShort(cfg);
  return tag
    ? `${legName} · ${lenText} · ${countPart} Ø${diaText} ${tag}`
    : `${legName} · ${lenText} · ${countPart} Ø${diaText}`;
}

/** Projects Leg A & Leg B labels and per-leg hole matrix rings onto the live L-bracket ghost preview. */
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
            strokeDasharray={ring.dashed ? '4 2' : undefined}
            strokeLinejoin="round"
          />
        ))}
      </svg>
      <div
        className="lbracket-ghost-badge"
        data-testid="lbracket-ghost-badge-a"
        data-anchor-x={legAProj ? Math.round(legAProj.x * 10) / 10 : ''}
        data-anchor-y={legAProj ? Math.round(legAProj.y * 10) / 10 : ''}
        style={{ left: posA.left, top: posA.top }}
      >
        {formatLegLabel('Leg A', d.legA, d.legACfg, displayUnit)}
      </div>
      <div
        className="lbracket-ghost-badge lbracket-ghost-badge--b"
        data-testid="lbracket-ghost-badge-b"
        data-anchor-x={legBProj ? Math.round(legBProj.x * 10) / 10 : ''}
        data-anchor-y={legBProj ? Math.round(legBProj.y * 10) / 10 : ''}
        style={{ left: posB.left, top: posB.top }}
      >
        {formatLegLabel('Leg B', d.legB, d.legBCfg, displayUnit)}
      </div>
    </div>
  );
}
