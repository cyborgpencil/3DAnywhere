import type { ParametricContourBuildSpec, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';

const POS = 'positive' as const;

type ClipStyle = 'flat' | 'rugged-clip' | 'rugged-draw';
type MountType = 'hole' | 'slot' | 'none';

type ClipDims = {
  readonly style: ClipStyle;
  readonly length: number;
  readonly width: number;
  readonly thick: number;
  readonly hookDepth: number;
  readonly snapAngleDeg: number;
  readonly clearance: number;
  readonly mountType: MountType;
  readonly mountDia: number;
  readonly slotLength: number;
};

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function readClipDims(v: ParametricValues): ClipDims {
  const rs = v.profileStyle;
  const style: ClipStyle = rs === 'rugged-clip' || rs === 'rugged-draw' ? rs : 'flat';
  const rm = v.mountType;
  const mountType: MountType = rm === 'slot' || rm === 'none' ? rm : 'hole';
  return {
    style,
    length: num(v, 'length', 38),
    width: num(v, 'width', 16),
    thick: num(v, 'thickness', 5),
    hookDepth: num(v, 'hookDepth', 5),
    snapAngleDeg: num(v, 'snapAngle', 30),
    clearance: num(v, 'clearance', 0.4),
    mountType,
    mountDia: num(v, 'mountDia', 3.4),
    slotLength: num(v, 'slotLength', 8),
  };
}

function validateClip(d: ClipDims): string[] {
  const errs: string[] = [];
  if (d.length < d.thick * 3)
    errs.push('Clip length must be at least three times the wall thickness.');
  if (d.mountType !== 'none' && d.mountDia >= d.width - 2) {
    errs.push('Mounting hole diameter must leave at least 1 mm margin on each side of clip width.');
  }
  if (d.mountType === 'slot' && d.slotLength + d.mountDia >= d.length * 0.7) {
    errs.push('Slot length is too long for the clip body.');
  }
  return errs;
}

function flatClipContour(d: ClipDims): ParametricContourBuildSpec {
  const t = d.thick;
  const L = d.length;
  const hook = d.hookDepth;
  const bevelY = r3(Math.max(1.5, hook / Math.tan((d.snapAngleDeg * Math.PI) / 180)));
  const baseH = r3(Math.max(t * 2.2, hook + t));
  return polyContour([
    [0, 0],
    [baseH, 0],
    [baseH, t],
    [r3(t + d.clearance), t],
    [r3(t + d.clearance), r3(L - bevelY - t * 0.8)],
    [r3(t + hook), r3(L - bevelY)],
    [r3(t + hook), r3(L - bevelY * 0.55)],
    [t, L],
    [0, L],
  ]);
}

function ruggedClipContour(d: ClipDims): {
  readonly contour: ParametricContourBuildSpec;
  readonly mountX: number;
  readonly mountY: number;
} {
  const t = d.thick;
  const L = d.length;
  const hook = d.hookDepth;
  const pT = r3(L * 0.78);
  const pB = r3(L * 0.34);
  const rH = r3(Math.max(1.8, d.mountDia * 0.55));
  const throat = r3(Math.max(1.2, Math.min(rH * 1.6, rH * 1.1 + d.clearance)));
  const xBack = r3(t + hook);
  const xPocket = r3(t + hook * 0.35);
  const xBarb = r3(xBack - 1.2);
  const contour = polyContour([
    [1.8, L],
    [r3(xBack - 1.4), L],
    [xBack, r3(L - 2.2)],
    [xBack, r3(pB + rH + 1.1)],
    [xBarb, r3(pB + throat / 2)],
    [xPocket, r3(pB + rH)],
    [xPocket, r3(pB - rH)],
    [xBarb, r3(pB - throat / 2)],
    [xBack, r3(pB - rH - 1.1)],
    [r3(xBack - 0.8), r3(pB - rH - 2.4)],
    [1.4, 0],
    [-3.2, 0],
    [-3.2, 1.8],
    [0, 4.0],
    [0, r3(L - 1.8)],
  ]);
  return { contour, mountX: r3(t * 0.5), mountY: pT };
}

function ruggedDrawContour(d: ClipDims): {
  readonly contour: ParametricContourBuildSpec;
  readonly mountX: number;
  readonly mountY: number;
} {
  const t = d.thick;
  const L = d.length;
  const hook = d.hookDepth;
  const pT = r3(L * 0.78);
  const pB = r3(L * 0.36);
  const rH = r3(Math.max(1.8, d.mountDia * 0.55));
  const xNeck = r3(t * 0.85);
  const xHook = r3(t + hook + d.clearance);
  const xHookIn = r3(xNeck + hook * 0.45);
  const contour = polyContour([
    [2.4, L],
    [r3(xHook - 1.2), L],
    [xHook, r3(L - 1.8)],
    [xHook, r3(pT - rH * 0.4)],
    [xHookIn, r3(pT - rH * 0.4)],
    [xHookIn, r3(pT + rH * 0.8)],
    [xNeck, r3(pT + rH * 0.8)],
    [xNeck, r3(pB + rH + 1.4)],
    [r3(xNeck + 1.5), r3(pB + rH * 0.6)],
    [r3(xNeck + 1.5), r3(pB - rH * 0.6)],
    [r3(xNeck + 0.4), r3(pB - rH - 2.0)],
    [1.5, 0],
    [-3.2, 0],
    [-3.2, 2.4],
    [1.0, r3(pB - 1.0)],
    [0, r3((pT + pB) / 2)],
    [0, r3(pT - 1.5)],
  ]);
  return { contour, mountX: r3(t * 0.5), mountY: pB };
}

function emitClipMountCutout(
  b: RuggedPlanBuilder,
  d: ClipDims,
  mountX: number,
  mountY: number,
): void {
  if (d.mountType === 'none') return;
  if (d.style === 'flat') {
    const cutH = r3(d.thick + 2);
    const planeId = b.plane('XZ', -1, 'Mount cutout plane');
    if (d.mountType === 'slot') {
      const w = r3(Math.max(d.mountDia + 1, d.slotLength));
      b.step({
        body: 'clip',
        name: 'Mount Slot',
        op: 'cut',
        base: 'XZ',
        planeId,
        roundedRects: [
          {
            x: r3(mountX - w / 2),
            y: r3(-d.width / 2 - d.mountDia / 2),
            w,
            h: d.mountDia,
            r: r3(d.mountDia / 2),
          },
        ],
        distance: cutH,
        direction: POS,
      });
      return;
    }
    b.step({
      body: 'clip',
      name: 'Mount Hole',
      op: 'cut',
      base: 'XZ',
      planeId,
      circles: [{ x: mountX, y: r3(-d.width / 2), d: d.mountDia }],
      distance: cutH,
      direction: POS,
    });
    return;
  }
  if (d.mountType === 'slot') {
    const h = r3(Math.max(d.mountDia + 1, d.slotLength));
    b.step({
      body: 'clip',
      name: 'Pivot Slot',
      op: 'cut',
      base: 'XY',
      roundedRects: [
        {
          x: r3(mountX - d.mountDia / 2),
          y: r3(mountY - h / 2),
          w: d.mountDia,
          h,
          r: r3(d.mountDia / 2),
        },
      ],
      distance: d.width,
      direction: POS,
    });
    return;
  }
  b.step({
    body: 'clip',
    name: 'Pivot Bore',
    op: 'cut',
    base: 'XY',
    circles: [{ x: mountX, y: mountY, d: d.mountDia }],
    distance: d.width,
    direction: POS,
  });
}

/** Builds a flat box clip or contoured Rugged Box snap/draw clip flat on XY (`Z = 0..width`). */
export function buildClipPlan(values: ParametricValues, meta: PlanMeta): ParametricPlanResult {
  const d = readClipDims(values);
  const errors = validateClip(d);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  const spec =
    d.style === 'rugged-clip'
      ? ruggedClipContour(d)
      : d.style === 'rugged-draw'
        ? ruggedDrawContour(d)
        : {
            contour: flatClipContour(d),
            mountX: r3(d.thick + d.hookDepth * 0.5),
            mountY: r3(d.thick * 0.5),
          };
  b.step({
    body: 'clip',
    name: 'Clip Body',
    op: 'new',
    base: 'XY',
    contours: [spec.contour],
    distance: d.width,
    direction: POS,
  });
  emitClipMountCutout(b, d, spec.mountX, spec.mountY);
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [
      `${d.style}: ${String(d.length)} × ${String(d.width)} × ${String(d.thick)} mm · Hook ${String(d.hookDepth)} mm · Snap ${String(d.snapAngleDeg)}°`,
      `Clearance ${String(d.clearance)} mm · Mount ${d.mountType} · 1 body`,
    ],
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: meta.name,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
