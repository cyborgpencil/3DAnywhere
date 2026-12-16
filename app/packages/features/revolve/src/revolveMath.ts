import {
  collectComponentAnd2DSketchIds,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type RevolveAngleMode,
  type RevolveAxis,
  type RevolveBaseAxis,
  type RevolveOperation,
  type SketchNode,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import {
  buildProfileRegions,
  detectSketchProfiles,
  type ClosedProfile,
  type ProfileRegion,
} from '@3da/sketch';

export type RevolveSketchCandidate = {
  readonly sketchId: NodeId;
  readonly sketchName: string;
  readonly planeLabel: string;
  readonly profileCount: number;
  readonly regions: readonly ProfileRegion[];
  readonly netAreaMm2: number;
};

export type SketchAxisLineOption = {
  readonly entityId: NodeId;
  readonly label: string;
  readonly construction: boolean;
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
};

export type BaseAxisAvailability = {
  readonly axis: RevolveBaseAxis;
  readonly label: string;
  readonly available: boolean;
  readonly reason?: string | undefined;
};

export type RevolveValidationResult =
  | {
      readonly ok: true;
      readonly estimatedVolumeMm3: number;
      readonly totalSweepDeg: number;
      readonly netAreaMm2: number;
    }
  | { readonly ok: false; readonly reason: string };

type Basis = {
  readonly origin: Vec3Mm;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly normal: Vec3;
};

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (v: Vec3, s: number): Vec3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function planeLabelFor(doc: ProjectDocument, planeId: NodeId): string {
  const plane = doc.nodes[planeId];
  if (plane?.kind !== 'plane') return 'XY';
  if (plane.source.kind === 'base') return plane.source.plane;
  return plane.name;
}

function sketchBasis(doc: ProjectDocument, sketch: SketchNode): Basis {
  const plane = doc.nodes[sketch.planeId] as PlaneNode | undefined;
  const origin = plane?.kind === 'plane' ? plane.originMm : { x: 0, y: 0, z: 0 };
  const normal = normalize(plane?.kind === 'plane' ? plane.normal : { x: 0, y: 0, z: 1 });
  const xAxis = normalize(plane?.kind === 'plane' ? plane.xAxis : { x: 1, y: 0, z: 0 });
  return { origin, xAxis, yAxis: normalize(cross(normal, xAxis)), normal };
}

function toWorld(pt: Vec2Mm, basis: Basis): Vec3Mm {
  return add(basis.origin, add(scale(basis.xAxis, pt.x), scale(basis.yAxis, pt.y)));
}

function analyzeSketch(
  doc: ProjectDocument,
  sketch: SketchNode,
  profileIds?: readonly NodeId[],
): RevolveSketchCandidate | null {
  const analysis = detectSketchProfiles(sketch);
  if (analysis.profiles.length === 0) return null;
  const all = buildProfileRegions(analysis.profiles);
  // A picked subset (ghost profile picking) revolves only those regions.
  const regions = profileIds ? all.filter((r) => profileIds.includes(r.outer.id)) : all;
  if (regions.length === 0) return null;
  const netAreaMm2 = regions.reduce((sum, r) => sum + r.netAreaMm2, 0);
  if (netAreaMm2 <= 1e-9) return null;
  return {
    sketchId: sketch.id,
    sketchName: sketch.name,
    planeLabel: planeLabelFor(doc, sketch.planeId),
    profileCount: regions.length,
    regions,
    netAreaMm2,
  };
}

/** Lists all sketches in the active component (including 2D folder) that have at least one closed profile. */
export function listRevolveSketchCandidates(doc: ProjectDocument): RevolveSketchCandidate[] {
  const out: RevolveSketchCandidate[] = [];
  for (const childId of collectComponentAnd2DSketchIds(doc)) {
    const node = doc.nodes[childId];
    if (node?.kind !== 'sketch') continue;
    const cand = analyzeSketch(doc, node);
    if (cand) out.push(cand);
  }
  return out;
}

/** Finds the preferred or most recent closed-profile sketch for Revolve. */
export function findSketchForRevolve(
  doc: ProjectDocument,
  preferredSketchId?: NodeId | null,
): NodeId | null {
  if (preferredSketchId) {
    const node = doc.nodes[preferredSketchId];
    if (node?.kind === 'sketch' && analyzeSketch(doc, node) !== null) return preferredSketchId;
  }
  if (doc.activeSketchId !== null) {
    const active = doc.nodes[doc.activeSketchId];
    if (active?.kind === 'sketch' && analyzeSketch(doc, active) !== null) return doc.activeSketchId;
  }
  const candidates = listRevolveSketchCandidates(doc);
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const c = candidates[i];
    if (c && doc.nodes[c.sketchId]?.visible) return c.sketchId;
  }
  return candidates[candidates.length - 1]?.sketchId ?? null;
}

/** Lists all non-degenerate sketch lines (construction lines first) usable as revolve axes. */
export function listSketchAxisLines(
  doc: ProjectDocument,
  sketchId: NodeId,
): SketchAxisLineOption[] {
  const sketch = doc.nodes[sketchId];
  if (sketch?.kind !== 'sketch') return [];
  const lines: SketchAxisLineOption[] = [];
  let count = 0;
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'line' || entity.reference === true) continue;
    count += 1;
    const p0 = sketch.entities[entity.startPointId];
    const p1 = sketch.entities[entity.endPointId];
    if (p0?.kind !== 'point' || p1?.kind !== 'point') continue;
    if (Math.hypot(p1.xMm - p0.xMm, p1.yMm - p0.yMm) <= 1e-6) continue;
    lines.push({
      entityId: entity.id,
      label: `Line ${String(count)}`,
      construction: entity.construction,
      startMm: { x: p0.xMm, y: p0.yMm },
      endMm: { x: p1.xMm, y: p1.yMm },
    });
  }
  return lines.sort((a, b) => Number(b.construction) - Number(a.construction));
}

const BASE_AXIS_DIRS: Readonly<Record<RevolveBaseAxis, Vec3>> = {
  x: { x: 1, y: 0, z: 0 },
  y: { x: 0, y: 1, z: 0 },
  z: { x: 0, y: 0, z: 1 },
};

/** Checks which X / Y / Z base axes lie in or parallel to the sketch plane. */
export function availableBaseAxesForSketch(
  doc: ProjectDocument,
  sketchId: NodeId,
): BaseAxisAvailability[] {
  const sketch = doc.nodes[sketchId];
  const normal = sketch?.kind === 'sketch' ? sketchBasis(doc, sketch).normal : { x: 0, y: 0, z: 1 };
  return (['x', 'y', 'z'] as const).map((axis) => {
    const d = Math.abs(dot(BASE_AXIS_DIRS[axis], normal));
    if (d <= 1e-4) {
      return { axis, label: axis.toUpperCase(), available: true };
    }
    return {
      axis,
      label: axis.toUpperCase(),
      available: false,
      reason:
        d > 1 - 1e-4
          ? `${axis.toUpperCase()} axis is perpendicular to the sketch plane`
          : `${axis.toUpperCase()} axis is not parallel to the sketch plane`,
    };
  });
}

function contourAreaMoment(profile: ClosedProfile): {
  readonly area: number;
  readonly cxSum: number;
  readonly cySum: number;
  readonly pts: readonly Vec2Mm[];
} {
  const segs = profile.segmentsMm;
  if (segs?.length === 1 && segs[0]?.kind === 'circle') {
    const { centerMm, radiusMm } = segs[0];
    const area = Math.PI * radiusMm * radiusMm;
    const pts: Vec2Mm[] = [];
    for (let i = 0; i < 16; i += 1) {
      const a = (Math.PI * 2 * i) / 16;
      pts.push({ x: centerMm.x + Math.cos(a) * radiusMm, y: centerMm.y + Math.sin(a) * radiusMm });
    }
    return { area, cxSum: area * centerMm.x, cySum: area * centerMm.y, pts };
  }
  const pts = profile.polygonMm;
  let signed2 = 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    const c = a.x * b.y - b.x * a.y;
    signed2 += c;
    mx += (a.x + b.x) * c;
    my += (a.y + b.y) * c;
  }
  const area = Math.abs(signed2) / 2;
  const sign = signed2 >= 0 ? 1 : -1;
  return { area, cxSum: (mx / 6) * sign, cySum: (my / 6) * sign, pts };
}

function resolveAxisInPlane(
  doc: ProjectDocument,
  sketch: SketchNode,
  axis: RevolveAxis,
): { readonly origin3D: Vec3Mm; readonly dir3D: Vec3 } | { readonly error: string } {
  const basis = sketchBasis(doc, sketch);
  if (axis.kind === 'base') {
    const dir3D = BASE_AXIS_DIRS[axis.axis];
    const d = Math.abs(dot(dir3D, basis.normal));
    if (d > 1e-4) {
      return {
        error:
          d > 1 - 1e-4
            ? 'Revolve axis cannot be perpendicular to the sketch plane.'
            : 'Revolve axis must lie in or parallel to the sketch plane.',
      };
    }
    return { origin3D: { x: 0, y: 0, z: 0 }, dir3D };
  }
  if (axis.kind === 'axis-node') {
    const axisNode = doc.nodes[axis.axisId];
    if (axisNode?.kind !== 'axis') {
      return { error: 'Construction axis was not found.' };
    }
    const dir3D = normalize(axisNode.direction);
    const d = Math.abs(dot(dir3D, basis.normal));
    const offPlane = Math.abs(dot(sub(axisNode.originMm, basis.origin), basis.normal));
    if (d > 1e-4 || offPlane > 1e-4) {
      return { error: 'Construction axis must lie in the sketch plane.' };
    }
    return { origin3D: axisNode.originMm, dir3D };
  }
  const axisSketchId = axis.sketchId ?? sketch.id;
  const axisSketch = doc.nodes[axisSketchId];
  const line = listSketchAxisLines(doc, axisSketchId).find((l) => l.entityId === axis.entityId);
  if (axisSketch?.kind !== 'sketch' || !line) {
    return { error: 'Revolve axis line was not found in the sketch.' };
  }
  const axisBasis = sketchBasis(doc, axisSketch);
  const a = toWorld(line.startMm, axisBasis);
  const b = toWorld(line.endMm, axisBasis);
  const offPlane = Math.max(
    Math.abs(dot(sub(a, basis.origin), basis.normal)),
    Math.abs(dot(sub(b, basis.origin), basis.normal)),
  );
  if (offPlane > 1e-4) return { error: 'Revolve axis line must lie in the profile plane.' };
  return { origin3D: a, dir3D: normalize(sub(b, a)) };
}

function checkRegionsAndCentroid(
  basis: Basis,
  regions: readonly ProfileRegion[],
  origin3D: Vec3Mm,
  dir3D: Vec3,
): { readonly netAreaMm2: number; readonly centroidRadiusMm: number } | { readonly error: string } {
  const coplanar = Math.abs(dot(sub(origin3D, basis.origin), basis.normal)) <= 1e-4;
  const inPlanePerp = normalize(cross(basis.normal, dir3D));
  let minDist = Infinity;
  let maxDist = -Infinity;
  let maxAbs = 0;
  let netArea = 0;
  let sumX = 0;
  let sumY = 0;
  for (const region of regions) {
    const outer = contourAreaMoment(region.outer);
    netArea += outer.area;
    sumX += outer.cxSum;
    sumY += outer.cySum;
    const allPts = [...outer.pts];
    for (const hole of region.holes) {
      const hm = contourAreaMoment(hole);
      netArea -= hm.area;
      sumX -= hm.cxSum;
      sumY -= hm.cySum;
      allPts.push(...hm.pts);
    }
    if (coplanar) {
      for (const pt of allPts) {
        const d = dot(sub(toWorld(pt, basis), origin3D), inPlanePerp);
        if (d < minDist) minDist = d;
        if (d > maxDist) maxDist = d;
        if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
      }
    }
  }
  if (coplanar && minDist < -1e-4 && maxDist > 1e-4) {
    return { error: 'Profile cannot cross the revolve axis.' };
  }
  if (coplanar && maxAbs < 1e-6) {
    return { error: 'Profile lies entirely on the revolve axis.' };
  }
  if (netArea <= 1e-9) {
    return { error: 'Revolve requires a closed profile.' };
  }
  const centroid3D = toWorld({ x: sumX / netArea, y: sumY / netArea }, basis);
  const toC = sub(centroid3D, origin3D);
  const radial = sub(toC, scale(dir3D, dot(toC, dir3D)));
  return { netAreaMm2: netArea, centroidRadiusMm: Math.hypot(radial.x, radial.y, radial.z) };
}

function sweepDegFor(
  angleMode: RevolveAngleMode,
  angleDeg: number,
  angle2Deg: number,
): number | { readonly error: string } {
  if (angleMode === 'full') return 360;
  if (angleMode === 'one-side') {
    if (!Number.isFinite(angleDeg) || angleDeg <= 0 || angleDeg > 360) {
      return { error: 'Angle must be between 0° and 360°.' };
    }
    return angleDeg;
  }
  const total = angleDeg + angle2Deg;
  if (
    !Number.isFinite(angleDeg) ||
    !Number.isFinite(angle2Deg) ||
    angleDeg < 0 ||
    angle2Deg < 0 ||
    total <= 0 ||
    total > 360
  ) {
    return { error: 'Two-sided angles must total between 0° and 360°.' };
  }
  return total;
}

/** Validates a Revolve draft against the document and estimates its Pappus volume. */
export function validateRevolveDraft(
  doc: ProjectDocument,
  draft: {
    readonly sketchId: NodeId | null;
    readonly profileIds?: readonly NodeId[] | undefined;
    readonly axis: RevolveAxis | null;
    readonly angleMode: RevolveAngleMode;
    readonly angleDeg: number;
    readonly angle2Deg: number;
    readonly operation: RevolveOperation;
  },
  hasExistingBody: boolean,
): RevolveValidationResult {
  if (!draft.sketchId) return { ok: false, reason: 'Pick a closed profile first.' };
  const sketch = doc.nodes[draft.sketchId];
  if (sketch?.kind !== 'sketch') return { ok: false, reason: 'Selected sketch is missing.' };
  const analyzed = analyzeSketch(doc, sketch, draft.profileIds);
  if (!analyzed) {
    return {
      ok: false,
      reason: draft.profileIds
        ? 'Pick a closed profile first.'
        : 'Draw a closed profile before Revolve.',
    };
  }
  if (!draft.axis) return { ok: false, reason: 'Pick a revolve axis or X / Y / Z.' };
  const resolved = resolveAxisInPlane(doc, sketch, draft.axis);
  if ('error' in resolved) return { ok: false, reason: resolved.error };
  const basis = sketchBasis(doc, sketch);
  const geom = checkRegionsAndCentroid(basis, analyzed.regions, resolved.origin3D, resolved.dir3D);
  if ('error' in geom) return { ok: false, reason: geom.error };
  const sweep = sweepDegFor(draft.angleMode, draft.angleDeg, draft.angle2Deg);
  if (typeof sweep !== 'number') return { ok: false, reason: sweep.error };
  if (draft.operation !== 'new-body' && !hasExistingBody) {
    return { ok: false, reason: 'No existing body to modify.' };
  }
  const estimatedVolumeMm3 = (sweep / 360) * 2 * Math.PI * geom.centroidRadiusMm * geom.netAreaMm2;
  return { ok: true, estimatedVolumeMm3, totalSweepDeg: sweep, netAreaMm2: geom.netAreaMm2 };
}

/** Chooses a sensible non-crossing default axis (construction line -> base axis -> sketch line). */
export function pickDefaultAxis(doc: ProjectDocument, sketchId: NodeId): RevolveAxis | null {
  const sketch = doc.nodes[sketchId];
  if (sketch?.kind !== 'sketch') return null;
  const lines = listSketchAxisLines(doc, sketchId);
  const tryAxis = (axis: RevolveAxis): boolean =>
    validateRevolveDraft(
      doc,
      {
        sketchId,
        axis,
        angleMode: 'full',
        angleDeg: 360,
        angle2Deg: 0,
        operation: 'new-body',
      },
      false,
    ).ok;
  for (const l of lines.filter((item) => item.construction)) {
    const axis: RevolveAxis = { kind: 'line', entityId: l.entityId };
    if (tryAxis(axis)) return axis;
  }
  const planeLabel = planeLabelFor(doc, sketch.planeId);
  const baseOrder: readonly RevolveBaseAxis[] =
    planeLabel === 'XZ' || planeLabel === 'YZ' ? ['z', 'x', 'y'] : ['y', 'x', 'z'];
  for (const a of baseOrder) {
    const axis: RevolveAxis = { kind: 'base', axis: a };
    if (tryAxis(axis)) return axis;
  }
  for (const l of lines.filter((item) => !item.construction)) {
    const axis: RevolveAxis = { kind: 'line', entityId: l.entityId };
    if (tryAxis(axis)) return axis;
  }
  return null;
}
