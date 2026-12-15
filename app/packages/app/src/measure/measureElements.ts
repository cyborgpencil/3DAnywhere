import {
  DEFAULT_DISPLAY_UNIT,
  DEFAULT_PRECISION_BY_UNIT,
  MM_PER_INCH,
  mmToDisplay,
  precisionToDecimals,
  roundToPrecision,
  type Point2D,
  type UnitSettings,
  type Vec3,
} from '@3da/core';
import type { MeasureElementResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  MeasureAngleOverlayModelUi,
  MeasureElementOverlayModelUi,
  MeasureElementReadoutUi,
  MeasureOverlayModelUi,
  MeasureSegmentPx,
} from '@3da/ui';
import { buildScreenAngleArcPath, computeEdgeAngle3D } from './measureAngle';

export type MeasureElementTarget =
  | { readonly kind: 'edge'; readonly handleId: string; readonly edgeId: number }
  | { readonly kind: 'face'; readonly handleId: string; readonly faceId: number };

export type MeasuredElementState = {
  readonly ref: MeasureElementTarget;
  readonly secondEdgeRef?: Extract<MeasureElementTarget, { readonly kind: 'edge' }> | undefined;
  readonly pending: boolean;
  readonly result: MeasureElementResult | null;
};

export type ProjectedPoint = Point2D & { readonly visible: boolean };

export type EdgeMeasureReadout = {
  readonly pillText: string;
  readonly valueText: string;
  readonly labelText: string;
};

export type FaceMeasureReadout = {
  readonly areaValueText: string;
  readonly perimeterValueText: string;
  readonly labelText: string;
};

/** True when `solid` carries B-rep edge/face groups from the kernel (not a polygon/imported mesh). */
export function hasKernelElements(solid: WorldSolidMesh): boolean {
  if (solid.handleId.startsWith('mesh:')) return false;
  return (solid.mesh.edgeGroups?.length ?? 0) > 0 || (solid.mesh.faceGroups?.length ?? 0) > 0;
}

/** Right-rail Measure button tooltip: explains imported-mesh fallback when no modelled solid exists. */
export function measureRailTooltip(
  hasModelledSolids: boolean,
  hasImportedMeshes: boolean,
  hasActiveSketch: boolean,
): string {
  if (!hasActiveSketch && !hasModelledSolids && hasImportedMeshes) {
    return 'Edge length and face area need a modelled solid';
  }
  return 'Measure (M)';
}

function formatNumber(value: number, precision: number): string {
  const decimals = precisionToDecimals(precision);
  const rounded = roundToPrecision(value, precision);
  const normalized = Math.abs(rounded) < 1e-12 ? 0 : rounded;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(normalized);
}

function formatLengthValue(mm: number, approximate: boolean, units?: UnitSettings): string {
  const unit = units?.displayUnit ?? DEFAULT_DISPLAY_UNIT;
  const precision = units?.precision ?? DEFAULT_PRECISION_BY_UNIT[unit];
  const value = formatNumber(mmToDisplay(mm, unit), precision);
  return `${approximate ? 'about ' : ''}${value} ${unit}`;
}

function formatAreaValue(mm2: number, approximate: boolean, units?: UnitSettings): string {
  const unit = units?.displayUnit ?? DEFAULT_DISPLAY_UNIT;
  const precision = units?.precision ?? DEFAULT_PRECISION_BY_UNIT[unit];
  const converted = unit === 'in' ? mm2 / (MM_PER_INCH * MM_PER_INCH) : mm2;
  const areaUnit = unit === 'in' ? 'in²' : 'mm²';
  return `${approximate ? 'about ' : ''}${formatNumber(converted, precision)} ${areaUnit}`;
}

export function formatEdgeMeasureReadout(
  lengthMm: number,
  approximate: boolean,
  units?: UnitSettings,
): EdgeMeasureReadout {
  const valueText = formatLengthValue(lengthMm, approximate, units);
  return {
    pillText: `Edge length ${valueText}`,
    valueText,
    labelText: `Edge ${valueText}`,
  };
}

export function formatFaceMeasureReadout(
  areaMm2: number,
  perimeterMm: number,
  approximate: boolean,
  units?: UnitSettings,
): FaceMeasureReadout {
  const areaValueText = formatAreaValue(areaMm2, approximate, units);
  const perimeterValueText = formatLengthValue(perimeterMm, approximate, units);
  return {
    areaValueText,
    perimeterValueText,
    labelText: `Face ${areaValueText}`,
  };
}

/** Converts a BVH hit to a measurable B-rep element target when the solid has kernel topology. */
export function toMeasureElementTarget(
  hit: ModelSelectionRef | null,
  solids: readonly WorldSolidMesh[],
): MeasureElementTarget | null {
  if (!hit) return null;
  const solid = solids.find((s) => s.handleId === hit.handleId);
  if (!solid || !hasKernelElements(solid)) return null;
  if (hit.kind === 'edge' && hit.edgeId !== undefined) {
    return { kind: 'edge', handleId: hit.handleId, edgeId: hit.edgeId };
  }
  if (hit.kind === 'face' && hit.faceId !== undefined) {
    return { kind: 'face', handleId: hit.handleId, faceId: hit.faceId };
  }
  return null;
}

function sameTarget(a: MeasureElementTarget | null, b: MeasureElementTarget | null): boolean {
  if (!a || !b || a.kind !== b.kind || a.handleId !== b.handleId) return false;
  return a.kind === 'edge'
    ? b.kind === 'edge' && a.edgeId === b.edgeId
    : b.kind === 'face' && a.faceId === b.faceId;
}

function projectEdgeGeometry(
  solid: WorldSolidMesh,
  edgeId: number,
  project: (p: Vec3) => ProjectedPoint,
): {
  readonly segmentsPx: MeasureSegmentPx[];
  readonly endNodesPx: Point2D[];
  readonly anchorPx: Point2D | null;
} {
  const pos = solid.mesh.edgePositionsMm;
  const groups = (solid.mesh.edgeGroups ?? []).filter((g) => g.edgeId === edgeId);
  if (!pos || groups.length === 0) {
    return { segmentsPx: [], endNodesPx: [], anchorPx: null };
  }
  const segmentsPx: MeasureSegmentPx[] = [];
  let bestLen = -1;
  let anchorPx: Point2D | null = null;
  let first3D: Vec3 | null = null;
  let last3D: Vec3 | null = null;

  for (const g of groups) {
    for (let i = 0; i + 1 < g.count; i += 2) {
      const o = (g.start + i) * 3;
      const p1: Vec3 = { x: pos[o] ?? 0, y: pos[o + 1] ?? 0, z: pos[o + 2] ?? 0 };
      const p2: Vec3 = { x: pos[o + 3] ?? 0, y: pos[o + 4] ?? 0, z: pos[o + 5] ?? 0 };
      if (!first3D) first3D = p1;
      last3D = p2;
      const a = project(p1);
      const b = project(p2);
      if (!a.visible || !b.visible) continue;
      segmentsPx.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > bestLen) {
        bestLen = len;
        anchorPx = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    }
  }

  const endNodesPx: Point2D[] = [];
  if (first3D && last3D) {
    const startPx = project(first3D);
    if (startPx.visible) endNodesPx.push({ x: startPx.x, y: startPx.y });
    const closed =
      Math.hypot(first3D.x - last3D.x, first3D.y - last3D.y, first3D.z - last3D.z) < 1e-3;
    if (!closed) {
      const endPx = project(last3D);
      if (endPx.visible) endNodesPx.push({ x: endPx.x, y: endPx.y });
    }
  }
  return { segmentsPx, endNodesPx, anchorPx };
}

function posKey(pos: Float32Array, idx: number): string {
  const x = Math.round((pos[idx * 3] ?? 0) * 1e4);
  const y = Math.round((pos[idx * 3 + 1] ?? 0) * 1e4);
  const z = Math.round((pos[idx * 3 + 2] ?? 0) * 1e4);
  return `${String(x)},${String(y)},${String(z)}`;
}

function readVec3(pos: Float32Array, idx: number): Vec3 {
  return { x: pos[idx * 3] ?? 0, y: pos[idx * 3 + 1] ?? 0, z: pos[idx * 3 + 2] ?? 0 };
}

function projectFaceGeometry(
  solid: WorldSolidMesh,
  faceId: number,
  project: (p: Vec3) => ProjectedPoint,
): {
  readonly segmentsPx: MeasureSegmentPx[];
  readonly polygonsPx: string[];
  readonly anchorPx: Point2D | null;
} {
  const groups = (solid.mesh.faceGroups ?? []).filter((g) => g.faceId === faceId);
  if (groups.length === 0) {
    return { segmentsPx: [], polygonsPx: [], anchorPx: null };
  }
  const { positionsMm: pos, indices } = solid.mesh;
  const polygonsPx: string[] = [];
  const edges = new Map<string, [number, number, number]>();
  let sumX = 0;
  let sumY = 0;
  let count = 0;

  for (const g of groups) {
    for (let t = g.start; t < g.start + g.count; t += 1) {
      const ia = indices[t * 3] ?? 0;
      const ib = indices[t * 3 + 1] ?? 0;
      const ic = indices[t * 3 + 2] ?? 0;
      const pa = project(readVec3(pos, ia));
      const pb = project(readVec3(pos, ib));
      const pc = project(readVec3(pos, ic));
      if (pa.visible && pb.visible && pc.visible) {
        polygonsPx.push(
          `${pa.x.toFixed(1)},${pa.y.toFixed(1)} ${pb.x.toFixed(1)},${pb.y.toFixed(1)} ${pc.x.toFixed(1)},${pc.y.toFixed(1)}`,
        );
        sumX += pa.x + pb.x + pc.x;
        sumY += pa.y + pb.y + pc.y;
        count += 3;
      }
      const triEdges: readonly [number, number][] = [
        [ia, ib],
        [ib, ic],
        [ic, ia],
      ];
      for (const [u, v] of triEdges) {
        const ku = posKey(pos, u);
        const kv = posKey(pos, v);
        const key = ku < kv ? `${ku}|${kv}` : `${kv}|${ku}`;
        const prev = edges.get(key);
        if (prev) prev[2] += 1;
        else edges.set(key, [u, v, 1]);
      }
    }
  }

  const segmentsPx: MeasureSegmentPx[] = [];
  for (const [u, v, uses] of edges.values()) {
    if (uses !== 1) continue;
    const pu = project(readVec3(pos, u));
    const pv = project(readVec3(pos, v));
    if (pu.visible && pv.visible) {
      segmentsPx.push({ x1: pu.x, y1: pu.y, x2: pv.x, y2: pv.y });
    }
  }
  const anchorPx = count > 0 ? { x: sumX / count, y: sumY / count } : null;
  return { segmentsPx, polygonsPx, anchorPx };
}

function formatMeasuredReadout(
  measured: MeasuredElementState | null,
  units?: UnitSettings,
): { readonly labelText: string | null; readonly readout: MeasureElementReadoutUi | null } {
  if (!measured) return { labelText: null, readout: null };
  if (measured.pending || !measured.result) {
    return { labelText: null, readout: { kind: 'pending', label: 'Measure · measuring…' } };
  }
  const res = measured.result;
  if (res.kind === 'edge' && res.lengthMm !== undefined) {
    const formatted = formatEdgeMeasureReadout(res.lengthMm, res.approximate, units);
    return {
      labelText: formatted.labelText,
      readout: { kind: 'edge', lengthText: formatted.valueText },
    };
  }
  if (res.kind === 'face' && res.areaMm2 !== undefined && res.perimeterMm !== undefined) {
    const formatted = formatFaceMeasureReadout(
      res.areaMm2,
      res.perimeterMm,
      res.approximate,
      units,
    );
    return {
      labelText: formatted.labelText,
      readout: {
        kind: 'face',
        areaText: formatted.areaValueText,
        perimeterText: formatted.perimeterValueText,
      },
    };
  }
  return { labelText: null, readout: null };
}

function extractEdgeEndpoints3D(
  solid: WorldSolidMesh,
  edgeId: number,
): { readonly a: Vec3; readonly b: Vec3 } | null {
  const pos = solid.mesh.edgePositionsMm;
  const groups = (solid.mesh.edgeGroups ?? []).filter((g) => g.edgeId === edgeId);
  if (!pos || groups.length === 0) return null;
  let first: Vec3 | null = null;
  let last: Vec3 | null = null;
  for (const g of groups) {
    for (let i = 0; i + 1 < g.count; i += 2) {
      const o = (g.start + i) * 3;
      const p1: Vec3 = { x: pos[o] ?? 0, y: pos[o + 1] ?? 0, z: pos[o + 2] ?? 0 };
      const p2: Vec3 = { x: pos[o + 3] ?? 0, y: pos[o + 4] ?? 0, z: pos[o + 5] ?? 0 };
      if (!first) first = p1;
      last = p2;
    }
  }
  return first && last ? { a: first, b: last } : null;
}

function buildEdgeAngleOverlayModel(
  solids: readonly WorldSolidMesh[],
  e1: Extract<MeasureElementTarget, { readonly kind: 'edge' }>,
  e2: Extract<MeasureElementTarget, { readonly kind: 'edge' }>,
  project: (p: Vec3) => ProjectedPoint,
): MeasureAngleOverlayModelUi | null {
  const s1 = solids.find((s) => s.handleId === e1.handleId);
  const s2 = solids.find((s) => s.handleId === e2.handleId);
  if (!s1 || !s2) return null;
  const seg1 = extractEdgeEndpoints3D(s1, e1.edgeId);
  const seg2 = extractEdgeEndpoints3D(s2, e2.edgeId);
  if (!seg1 || !seg2) return null;
  const ang = computeEdgeAngle3D(seg1, seg2);
  if (!ang) return null;
  const p1a = project(seg1.a);
  const p1b = project(seg1.b);
  const p2a = project(seg2.a);
  const p2b = project(seg2.b);
  if (!p1a.visible || !p1b.visible || !p2a.visible || !p2b.visible) return null;
  const apex = project(ang.apex3D);
  const dir1 = {
    x: (p1a.x + p1b.x) / 2 - apex.x,
    y: (p1a.y + p1b.y) / 2 - apex.y,
  };
  const dir2 = {
    x: (p2a.x + p2b.x) / 2 - apex.x,
    y: (p2a.y + p2b.y) / 2 - apex.y,
  };
  const arcInfo = ang.parallel || !apex.visible ? null : buildScreenAngleArcPath(apex, dir1, dir2);
  const acuteText = `${ang.acuteDeg.toFixed(1)}°`;
  const obtuseText = `${ang.obtuseDeg.toFixed(1)}°`;
  return {
    kind: 'angle',
    live: false,
    line1Px: { x1: p1a.x, y1: p1a.y, x2: p1b.x, y2: p1b.y },
    line2Px: { x1: p2a.x, y1: p2a.y, x2: p2b.x, y2: p2b.y },
    apexPx: ang.parallel || !apex.visible ? null : { x: apex.x, y: apex.y },
    arcPath: arcInfo?.path ?? null,
    labelAtPx: arcInfo?.labelAt ?? { x: (p1a.x + p2b.x) / 2, y: (p1a.y + p2b.y) / 2 },
    readout: { acuteText, obtuseText, parallel: ang.parallel },
  };
}

/** Builds the Part-mode overlay model (2-edge angle on Shift+click, or edge/face hover & measure). */
export function buildPartMeasureOverlayModel(args: {
  readonly solids: readonly WorldSolidMesh[];
  readonly hovered: MeasureElementTarget | null;
  readonly measured: MeasuredElementState | null;
  readonly project: (p: Vec3) => ProjectedPoint;
  readonly units?: UnitSettings | undefined;
}): MeasureOverlayModelUi | null {
  const { solids, hovered, measured, project } = args;
  if (
    measured?.ref.kind === 'edge' &&
    measured.secondEdgeRef?.kind === 'edge' &&
    (hovered === null ||
      sameTarget(hovered, measured.ref) ||
      sameTarget(hovered, measured.secondEdgeRef))
  ) {
    return buildEdgeAngleOverlayModel(solids, measured.ref, measured.secondEdgeRef, project);
  }
  return buildMeasureElementOverlayModel(args);
}

/** Builds the canvas-pixel overlay model for Part-mode edge/face hover and measurement. */
export function buildMeasureElementOverlayModel(args: {
  readonly solids: readonly WorldSolidMesh[];
  readonly hovered: MeasureElementTarget | null;
  readonly measured: MeasuredElementState | null;
  readonly project: (p: Vec3) => ProjectedPoint;
  readonly units?: UnitSettings | undefined;
}): MeasureElementOverlayModelUi | null {
  const { solids, hovered, measured, project, units } = args;
  const activeTarget = hovered ?? measured?.ref ?? null;
  if (!activeTarget) return null;
  const solid = solids.find((s) => s.handleId === activeTarget.handleId);
  if (!solid) return null;

  const showLabel = measured !== null && (hovered === null || sameTarget(hovered, measured.ref));
  const hoverOnly = measured === null;
  const { labelText, readout } = formatMeasuredReadout(measured, units);

  if (activeTarget.kind === 'edge') {
    const geom = projectEdgeGeometry(solid, activeTarget.edgeId, project);
    return {
      kind: 'edge',
      hoverOnly,
      segmentsPx: geom.segmentsPx,
      polygonsPx: [],
      endNodesPx: geom.endNodesPx,
      anchorPx: showLabel ? geom.anchorPx : null,
      labelText: showLabel ? labelText : null,
      readout,
    };
  }

  const geom = projectFaceGeometry(solid, activeTarget.faceId, project);
  return {
    kind: 'face',
    hoverOnly,
    segmentsPx: geom.segmentsPx,
    polygonsPx: geom.polygonsPx,
    endNodesPx: [],
    anchorPx: showLabel ? geom.anchorPx : null,
    labelText: showLabel ? labelText : null,
    readout,
  };
}
