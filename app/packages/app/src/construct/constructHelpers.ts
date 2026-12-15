import type {
  FacePlaneSource,
  NodeId,
  PlaneHingeRef,
  PlaneNode,
  PlaneSource,
  ProjectDocument,
} from '@3da/core';
import type { WorldLineSeg, WorldPlanePreview, WorldPointMark } from '@3da/render';
import {
  basePlaneFrame3D,
  computeAngledPlaneFrame,
  computeOffsetPlaneFrame,
  frameFromOriginNormalX,
  resolveConstructionPlane,
  resolvePlaneHinge,
  type AddPlaneDraft,
  type AddPlaneFromOption,
  type AddPlaneHingeOption,
  type FacePlaneResolver,
  type PlaneFrame3D,
  type ResolvedConstructionPlane,
} from '../../../features/add-plane/src/index';
import {
  computeAxisFromPlaneIntersection,
  computeAxisFromTwoPoints,
  computePointMidpoint,
  computePointPlaneLineIntersection,
  type AddAxisDraft,
  type AddPointDraft,
  type AxisPose3D,
  type AxisSelectOption,
} from '../../../features/construct/src/index';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import {
  resolveFacePlane,
  type BuiltFaceResults,
  type SelectedFaceEvaluation,
} from '../../../features/sketch-on-face/src/index';
import { attachFaceTopoSignature } from '../model/pickFaceTopo';

const AMBER_COLOR = 0xf59e0b;
const ORANGE_OUTLINE_COLOR = 0xff9f1c;
const SELECTED_FACE_KEY = '__selected_face__';

export function nextConstructNodeName(
  doc: ProjectDocument,
  prefix: 'Plane' | 'Axis' | 'Point',
): string {
  const used = new Set(Object.values(doc.nodes).map((n) => n.name));
  let n = 1;
  while (used.has(`${prefix} ${String(n)}`)) n += 1;
  return `${prefix} ${String(n)}`;
}

export function buildAddPlaneFromOptions(
  doc: ProjectDocument,
  faceEval: SelectedFaceEvaluation | null,
): readonly AddPlaneFromOption[] {
  const out: AddPlaneFromOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'plane' && node.parentId === doc.activeComponentId) {
      out.push({ id: node.id, label: node.name });
    }
  }
  if (faceEval?.ok) {
    out.push({ id: SELECTED_FACE_KEY, label: `Selected face (${faceEval.label})` });
  }
  return out;
}

export function buildPlaneSelectOptions(doc: ProjectDocument): readonly AxisSelectOption[] {
  return Object.values(doc.nodes)
    .filter((n): n is PlaneNode => n.kind === 'plane' && n.parentId === doc.activeComponentId)
    .map((p) => ({ id: p.id, label: p.name }));
}

export function buildAxisSelectOptions(doc: ProjectDocument): readonly AxisSelectOption[] {
  const base: AxisSelectOption[] = [
    { id: 'base:x', label: 'X axis' },
    { id: 'base:y', label: 'Y axis' },
    { id: 'base:z', label: 'Z axis' },
  ];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'axis' && node.parentId === doc.activeComponentId) {
      base.push({ id: `axis:${node.id}`, label: node.name });
    }
  }
  return base;
}

export function buildHingeOptions(doc: ProjectDocument): readonly AddPlaneHingeOption[] {
  const opts: AddPlaneHingeOption[] = [
    { id: 'base:x', label: 'X axis' },
    { id: 'base:y', label: 'Y axis' },
    { id: 'base:z', label: 'Z axis' },
  ];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'axis' && node.parentId === doc.activeComponentId) {
      opts.push({ id: `axis:${node.id}`, label: node.name });
    }
  }
  const sketch = doc.activeSketchId ? doc.nodes[doc.activeSketchId] : undefined;
  if (sketch?.kind === 'sketch') {
    let idx = 0;
    for (const ent of Object.values(sketch.entities)) {
      if (ent.kind !== 'line') continue;
      idx += 1;
      opts.push({
        id: `line:${sketch.id}:${ent.id}`,
        label: `${sketch.name} · Line ${String(idx)}`,
      });
    }
  }
  return opts;
}

export function buildSketchLineOptions(doc: ProjectDocument): readonly AxisSelectOption[] {
  const out: AxisSelectOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'sketch' || node.parentId !== doc.activeComponentId) continue;
    let idx = 0;
    for (const ent of Object.values(node.entities)) {
      if (ent.kind !== 'line' || ent.reference === true) continue;
      idx += 1;
      out.push({ id: `${node.id}:${ent.id}`, label: `${node.name} · Line ${String(idx)}` });
    }
  }
  return out;
}

export function buildCircleCenterOptions(doc: ProjectDocument): readonly AxisSelectOption[] {
  const out: AxisSelectOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'sketch' || node.parentId !== doc.activeComponentId) continue;
    let idx = 0;
    for (const ent of Object.values(node.entities)) {
      if (ent.kind !== 'circle' && ent.kind !== 'arc') continue;
      idx += 1;
      out.push({
        id: `${node.id}:${ent.id}`,
        label: `${node.name} · ${ent.kind === 'circle' ? 'Circle' : 'Arc'} ${String(idx)}`,
      });
    }
  }
  return out;
}

function parseHingeId(hingeId: string): PlaneHingeRef {
  if (hingeId === 'base:y') return { kind: 'base-axis', axis: 'y' };
  if (hingeId === 'base:z') return { kind: 'base-axis', axis: 'z' };
  if (hingeId.startsWith('axis:')) return { kind: 'axis-node', axisId: hingeId.slice(5) };
  if (hingeId.startsWith('line:')) {
    const rest = hingeId.slice(5);
    const sep = rest.indexOf(':');
    if (sep > 0) {
      return { kind: 'line', sketchId: rest.slice(0, sep), entityId: rest.slice(sep + 1) };
    }
  }
  return { kind: 'base-axis', axis: 'x' };
}

function faceResolverFor(doc: ProjectDocument, built: BuiltFaceResults | null): FacePlaneResolver {
  return (face) => {
    const f = resolveFacePlane(doc, built, face);
    return f ? frameFromOriginNormalX(f.originMm, f.normal, f.xAxis) : null;
  };
}

function resolvePlaneWithFaces(
  doc: ProjectDocument,
  node: PlaneNode,
  built: BuiltFaceResults | null,
): ResolvedConstructionPlane {
  return resolveConstructionPlane(doc, node, faceResolverFor(doc, built));
}

function resolveRefPlaneFrame(
  doc: ProjectDocument,
  fromId: string,
  faceEval: SelectedFaceEvaluation | null,
  built: BuiltFaceResults | null,
): {
  readonly frame: PlaneFrame3D;
  readonly face?: FacePlaneSource;
  readonly refId?: NodeId;
} | null {
  if (fromId === SELECTED_FACE_KEY) {
    if (!faceEval?.ok) return null;
    return {
      frame: frameFromOriginNormalX(
        faceEval.plane.originMm,
        faceEval.plane.normal,
        faceEval.plane.xAxis,
      ),
      face: attachFaceTopoSignature(
        { kind: 'face', featureId: faceEval.featureId, role: faceEval.role },
        built,
        faceEval.featureId,
      ),
    };
  }
  const node = doc.nodes[fromId];
  if (node?.kind !== 'plane') return { frame: basePlaneFrame3D('XY') };
  return { frame: resolvePlaneWithFaces(doc, node, built).frame, refId: node.id };
}

export function resolveAddPlaneDraft(
  doc: ProjectDocument,
  draft: AddPlaneDraft,
  faceEval: SelectedFaceEvaluation | null,
  built: BuiltFaceResults | null,
): {
  readonly frame: PlaneFrame3D;
  readonly source: PlaneSource;
  readonly errorMessage: string | null;
  readonly previews: readonly WorldPlanePreview[];
} {
  const baseRef = resolveRefPlaneFrame(doc, draft.fromId, faceEval, built);
  if (!baseRef) {
    return {
      frame: basePlaneFrame3D('XY'),
      source: { kind: 'offset', offsetMm: draft.offsetMm },
      errorMessage: 'Select a planar face or base plane.',
      previews: [],
    };
  }
  const ghostPreview: WorldPlanePreview = {
    id: 'add-plane-ghost',
    frame: baseRef.frame,
    ghost: true,
    sizeMm: 72,
  };
  if (draft.mode === 'offset') {
    const frame = computeOffsetPlaneFrame(baseRef.frame, draft.offsetMm);
    const source: PlaneSource = baseRef.face
      ? { kind: 'offset', face: baseRef.face, offsetMm: draft.offsetMm }
      : { kind: 'offset', referencePlaneId: baseRef.refId, offsetMm: draft.offsetMm };
    return {
      frame,
      source,
      errorMessage: null,
      previews: [ghostPreview, { id: 'add-plane-target', frame, hovered: true, sizeMm: 72 }],
    };
  }
  const hingeRef = parseHingeId(draft.hingeId);
  const hinge = resolvePlaneHinge(doc, hingeRef, (planeId) => {
    const p = doc.nodes[planeId];
    return p?.kind === 'plane'
      ? resolvePlaneWithFaces(doc, p, built).frame
      : basePlaneFrame3D('XY');
  });
  if (!hinge) {
    return {
      frame: baseRef.frame,
      source: { kind: 'offset', offsetMm: 0 },
      errorMessage: 'Pick a valid hinge axis or sketch line.',
      previews: [ghostPreview],
    };
  }
  const frame = computeAngledPlaneFrame(
    baseRef.frame,
    hinge.origin,
    hinge.direction,
    draft.angleDeg,
  );
  const source: PlaneSource = baseRef.face
    ? { kind: 'angle', face: baseRef.face, hinge: hingeRef, angleDeg: draft.angleDeg }
    : { kind: 'angle', referencePlaneId: baseRef.refId, hinge: hingeRef, angleDeg: draft.angleDeg };
  return {
    frame,
    source,
    errorMessage: null,
    previews: [ghostPreview, { id: 'add-plane-target', frame, hovered: true, sizeMm: 72 }],
  };
}

export function resolveAddAxisDraft(
  doc: ProjectDocument,
  draft: AddAxisDraft,
  built: BuiltFaceResults | null,
): { readonly pose: AxisPose3D | null; readonly errorMessage: string | null } {
  if (draft.method === 'two-points') {
    const pose = computeAxisFromTwoPoints(draft.pointA, draft.pointB);
    return pose
      ? { pose, errorMessage: null }
      : { pose: null, errorMessage: 'Points cannot coincide.' };
  }
  if (draft.method === 'line') {
    const sep = draft.lineId.indexOf(':');
    if (sep <= 0) return { pose: null, errorMessage: 'Select a sketch line.' };
    const hinge = resolvePlaneHinge(
      doc,
      { kind: 'line', sketchId: draft.lineId.slice(0, sep), entityId: draft.lineId.slice(sep + 1) },
      (pid) => {
        const p = doc.nodes[pid];
        return p?.kind === 'plane'
          ? resolvePlaneWithFaces(doc, p, built).frame
          : basePlaneFrame3D('XY');
      },
    );
    return hinge
      ? { pose: { originMm: hinge.origin, direction: hinge.direction }, errorMessage: null }
      : { pose: null, errorMessage: 'Selected line could not be resolved.' };
  }
  if (draft.method === 'plane-intersection') {
    const pA = doc.nodes[draft.planeAId];
    const pB = doc.nodes[draft.planeBId];
    if (pA?.kind !== 'plane' || pB?.kind !== 'plane') {
      return { pose: null, errorMessage: 'Pick two non-parallel planes.' };
    }
    const fA = resolvePlaneWithFaces(doc, pA, built).frame;
    const fB = resolvePlaneWithFaces(doc, pB, built).frame;
    const pose = computeAxisFromPlaneIntersection(fA.origin, fA.normal, fB.origin, fB.normal);
    return pose
      ? { pose, errorMessage: null }
      : { pose: null, errorMessage: 'Selected planes are parallel.' };
  }
  return { pose: null, errorMessage: 'Select a cylindrical face first.' };
}

export function resolveAddPointDraft(
  doc: ProjectDocument,
  draft: AddPointDraft,
  built: BuiltFaceResults | null,
): {
  readonly positionMm: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly errorMessage: string | null;
} {
  if (draft.method === 'coordinates') {
    return { positionMm: draft.coords, errorMessage: null };
  }
  if (draft.method === 'midpoint') {
    return { positionMm: computePointMidpoint(draft.pointA, draft.pointB), errorMessage: null };
  }
  if (draft.method === 'center') {
    const sep = draft.centerId.indexOf(':');
    if (sep <= 0) return { positionMm: null, errorMessage: 'Select a circle or arc.' };
    const sketch = doc.nodes[draft.centerId.slice(0, sep)];
    const ent =
      sketch?.kind === 'sketch' ? sketch.entities[draft.centerId.slice(sep + 1)] : undefined;
    if (sketch?.kind !== 'sketch' || !ent || (ent.kind !== 'circle' && ent.kind !== 'arc')) {
      return { positionMm: null, errorMessage: 'Center entity not found.' };
    }
    const frame = (() => {
      const p = doc.nodes[sketch.planeId];
      return p?.kind === 'plane'
        ? resolvePlaneWithFaces(doc, p, built).frame
        : basePlaneFrame3D('XY');
    })();
    if (ent.kind === 'circle') {
      const c = sketch.entities[ent.centerPointId];
      if (c?.kind !== 'point') return { positionMm: null, errorMessage: 'Missing circle center.' };
      return {
        positionMm: {
          x: frame.origin.x + frame.xAxis.x * c.xMm + frame.yAxis.x * c.yMm,
          y: frame.origin.y + frame.xAxis.y * c.xMm + frame.yAxis.y * c.yMm,
          z: frame.origin.z + frame.xAxis.z * c.xMm + frame.yAxis.z * c.yMm,
        },
        errorMessage: null,
      };
    }
    const s = sketch.entities[ent.startPointId];
    const e = sketch.entities[ent.endPointId];
    if (s?.kind !== 'point' || e?.kind !== 'point') {
      return { positionMm: null, errorMessage: 'Missing arc points.' };
    }
    const mx = (s.xMm + e.xMm) / 2;
    const my = (s.yMm + e.yMm) / 2;
    return {
      positionMm: {
        x: frame.origin.x + frame.xAxis.x * mx + frame.yAxis.x * my,
        y: frame.origin.y + frame.xAxis.y * mx + frame.yAxis.y * my,
        z: frame.origin.z + frame.xAxis.z * mx + frame.yAxis.z * my,
      },
      errorMessage: null,
    };
  }
  const plane = doc.nodes[draft.planeId];
  if (plane?.kind !== 'plane') return { positionMm: null, errorMessage: 'Pick a valid plane.' };
  const pf = resolvePlaneWithFaces(doc, plane, built).frame;
  let axisOrigin = { x: 0, y: 0, z: 0 };
  let axisDir = { x: 0, y: 0, z: 1 };
  if (draft.axisId.startsWith('base:')) {
    const k = draft.axisId.slice(5);
    axisDir =
      k === 'x' ? { x: 1, y: 0, z: 0 } : k === 'y' ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
  } else if (draft.axisId.startsWith('axis:')) {
    const ax = doc.nodes[draft.axisId.slice(5)];
    if (ax?.kind !== 'axis') return { positionMm: null, errorMessage: 'Pick a valid axis.' };
    axisOrigin = ax.originMm;
    axisDir = ax.direction;
  }
  const hit = computePointPlaneLineIntersection(pf.origin, pf.normal, axisOrigin, axisDir);
  return hit
    ? { positionMm: hit, errorMessage: null }
    : { positionMm: null, errorMessage: 'Axis is parallel to the plane.' };
}

/** Collects visible non-base construction planes, axes (dashed amber), and points (amber) for 3D rendering, plus persistent orange ghost outlines for selected hidden ones. */
export function collectVisibleConstructionVisuals(
  doc: ProjectDocument,
  built: BuiltFaceResults | null,
  selectedConstructIds?: readonly NodeId[],
  ghostConstructIds?: readonly NodeId[],
): {
  readonly planes: readonly WorldPlanePreview[];
  readonly lines: readonly WorldLineSeg[];
  readonly points: readonly WorldPointMark[];
} {
  const planes: WorldPlanePreview[] = [];
  const lines: WorldLineSeg[] = [];
  const points: WorldPointMark[] = [];
  const selectedSet = new Set(selectedConstructIds ?? []);
  const ghostSet = new Set(ghostConstructIds ?? []);
  for (const node of Object.values(doc.nodes)) {
    const shown = isNodeShown(doc, node.id);
    const isGhost = !shown && ghostSet.has(node.id);
    if (!shown && !isGhost) continue;
    const isOrangeSelected = shown && selectedSet.has(node.id);
    if (node.kind === 'plane' && node.source.kind !== 'base') {
      const resolved = resolvePlaneWithFaces(doc, node, built);
      planes.push({
        id: `const-${node.id}`,
        frame: resolved.frame,
        sizeMm: 64,
        ghost: isGhost,
        tintColor:
          isGhost || isOrangeSelected
            ? ORANGE_OUTLINE_COLOR
            : resolved.fixedPlacement || node.fixedPlacement
              ? AMBER_COLOR
              : 0x2ec4c6,
        fillOpacity: isGhost ? 0.08 : 0.11,
      });
    } else if (node.kind === 'axis') {
      const len = Math.hypot(node.direction.x, node.direction.y, node.direction.z) || 1;
      const dx = (node.direction.x / len) * 60;
      const dy = (node.direction.y / len) * 60;
      const dz = (node.direction.z / len) * 60;
      lines.push({
        start: { x: node.originMm.x - dx, y: node.originMm.y - dy, z: node.originMm.z - dz },
        end: { x: node.originMm.x + dx, y: node.originMm.y + dy, z: node.originMm.z + dz },
        dashed: true,
        ghost: isGhost,
        ...(isGhost ? { emphasis: 'ghost-hidden-orange' as const } : {}),
        color: isGhost || isOrangeSelected ? ORANGE_OUTLINE_COLOR : AMBER_COLOR,
      });
    } else if (node.kind === 'point') {
      points.push({
        position: node.positionMm,
        selected: isGhost || isOrangeSelected,
        color: isGhost || isOrangeSelected ? ORANGE_OUTLINE_COLOR : AMBER_COLOR,
      });
    }
  }
  return { planes, lines, points };
}
