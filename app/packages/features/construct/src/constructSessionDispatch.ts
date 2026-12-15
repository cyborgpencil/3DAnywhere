import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  findBasePlaneId,
  updateAxisCommand,
  updatePlaneCommand,
  updatePointCommand,
  type Command,
  type ConstructionAxisSource,
  type ConstructionPointSource,
  type FeatureHostContext,
  type NodeId,
  type PlaneSource,
  type ProjectDocument,
  type Vec3Mm,
} from '@3da/core';
import type { AddAxisDraft, AddPointDraft } from './index';

export type ActiveConstructKind = 'none' | 'plane' | 'axis' | 'point';

export type ConstructAxisResultLike = {
  readonly pose: { readonly originMm: Vec3Mm; readonly direction: Vec3Mm } | null;
  readonly errorMessage: string | null;
};

export type ConstructPointResultLike = {
  readonly positionMm: Vec3Mm | null;
  readonly errorMessage: string | null;
};

export type ConstructPlaneResultLike<TPreview = unknown> = {
  readonly frame: { readonly origin: Vec3Mm; readonly normal: Vec3Mm; readonly xAxis: Vec3Mm };
  readonly source: PlaneSource;
  readonly previews: readonly TPreview[];
  readonly errorMessage: string | null;
};

export type ConstructPlaneDraftLike = {
  readonly mode: 'offset' | 'angle';
  readonly fromId: string;
  readonly offsetMm: number;
  readonly hingeId: string;
  readonly angleDeg: number;
  readonly name: string;
};

export type ConstructSessionBridge<
  TPlaneDraft extends ConstructPlaneDraftLike,
  TFaceEval extends { readonly ok: boolean } | null,
  TPlaneRes extends ConstructPlaneResultLike<TPreview>,
  TAxisRes extends ConstructAxisResultLike,
  TPointRes extends ConstructPointResultLike,
  TPreview = unknown,
> = {
  readonly preloadFeature: () => void;
  readonly evaluateSelectedFace: () => TFaceEval;
  readonly nextNodeName: (doc: ProjectDocument, base: 'Plane' | 'Axis' | 'Point') => string;
  readonly buildSketchLineIds: (doc: ProjectDocument) => readonly string[];
  readonly buildCircleCenterIds: (doc: ProjectDocument) => readonly string[];
  readonly resolvePlaneDraft: (
    doc: ProjectDocument,
    draft: TPlaneDraft,
    faceEval: TFaceEval,
  ) => TPlaneRes;
  readonly resolveAxisDraft: (doc: ProjectDocument, draft: AddAxisDraft) => TAxisRes;
  readonly resolvePointDraft: (doc: ProjectDocument, draft: AddPointDraft) => TPointRes;
  readonly isEditableNode: (node: ProjectDocument['nodes'][string] | undefined) => boolean;
  readonly draftFromPlaneNode: (
    node: Extract<ProjectDocument['nodes'][string], { readonly kind: 'plane' }>,
    doc: ProjectDocument,
  ) => TPlaneDraft | null;
  readonly draftFromAxisNode: (
    node: Extract<ProjectDocument['nodes'][string], { readonly kind: 'axis' }>,
    doc: ProjectDocument,
  ) => AddAxisDraft;
  readonly draftFromPointNode: (
    node: Extract<ProjectDocument['nodes'][string], { readonly kind: 'point' }>,
    doc: ProjectDocument,
  ) => AddPointDraft;
  readonly axisSourceFromDraft: (draft: AddAxisDraft) => ConstructionAxisSource | undefined;
  readonly pointSourceFromDraft: (
    draft: AddPointDraft,
    pos: Vec3Mm,
  ) => ConstructionPointSource | undefined;
};

export function initialPlaneDraft(
  doc: ProjectDocument,
  faceEval: { readonly ok: boolean } | null,
  nextName: (doc: ProjectDocument, base: 'Plane' | 'Axis' | 'Point') => string,
): ConstructPlaneDraftLike {
  const defaultFrom =
    faceEval?.ok === true ? '__selected_face__' : (findBasePlaneId(doc, 'XY') ?? '');
  return {
    mode: 'offset',
    fromId: defaultFrom,
    offsetMm: 20,
    hingeId: 'base:x',
    angleDeg: 45,
    name: nextName(doc, 'Plane'),
  };
}

export function initialAxisDraft(
  doc: ProjectDocument,
  nextName: (doc: ProjectDocument, base: 'Plane' | 'Axis' | 'Point') => string,
  lineIds: readonly string[],
): AddAxisDraft {
  const xyId = findBasePlaneId(doc, 'XY') ?? '';
  const xzId = findBasePlaneId(doc, 'XZ') ?? xyId;
  return {
    method: 'two-points',
    pointA: { x: 0, y: 0, z: 0 },
    pointB: { x: 40, y: 0, z: 0 },
    lineId: lineIds[0] ?? '',
    cylinderLabel: null,
    planeAId: xyId,
    planeBId: xzId,
    name: nextName(doc, 'Axis'),
  };
}

export function initialPointDraft(
  doc: ProjectDocument,
  nextName: (doc: ProjectDocument, base: 'Plane' | 'Axis' | 'Point') => string,
  centerIds: readonly string[],
): AddPointDraft {
  const xyId = findBasePlaneId(doc, 'XY') ?? '';
  return {
    method: 'coordinates',
    coords: { x: 10, y: 20, z: 0 },
    pointA: { x: 0, y: 0, z: 0 },
    pointB: { x: 20, y: 20, z: 0 },
    centerId: centerIds[0] ?? '',
    planeId: xyId,
    axisId: 'base:z',
    name: nextName(doc, 'Point'),
  };
}

function commitConstructCommand(
  host: FeatureHostContext,
  name: string,
  editingNodeId: NodeId | null,
  buildUpdate: (id: NodeId) => Command,
  buildAdd: (id: NodeId) => Command,
  cancel: () => boolean,
): void {
  const isEdit = editingNodeId !== null;
  host.document.store.dispatch(
    isEdit ? buildUpdate(editingNodeId) : buildAdd(host.document.nextId()),
  );
  host.toast.show(`${name} ${isEdit ? 'updated' : 'added'}`, 'success');
  cancel();
}

export function dispatchConstructPlane(
  host: FeatureHostContext,
  doc: ProjectDocument,
  draft: ConstructPlaneDraftLike,
  res: ConstructPlaneResultLike,
  editingNodeId: NodeId | null,
  nextName: (doc: ProjectDocument, base: 'Plane' | 'Axis' | 'Point') => string,
  cancel: () => boolean,
): void {
  if (res.errorMessage) return;
  const name = draft.name.trim() || nextName(doc, 'Plane');
  const fields = {
    name,
    originMm: res.frame.origin,
    normal: res.frame.normal,
    xAxis: res.frame.xAxis,
    source: res.source,
  };
  commitConstructCommand(
    host,
    name,
    editingNodeId,
    (id) => updatePlaneCommand(id, fields),
    (id) =>
      addPlaneCommand({
        id,
        kind: 'plane',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        ...fields,
      }),
    cancel,
  );
}

export function dispatchConstructAxis(
  host: FeatureHostContext,
  doc: ProjectDocument,
  draft: AddAxisDraft,
  res: ConstructAxisResultLike,
  editingNodeId: NodeId | null,
  nextName: (doc: ProjectDocument, base: 'Plane' | 'Axis' | 'Point') => string,
  axisSourceFromDraft: (d: AddAxisDraft) => ConstructionAxisSource | undefined,
  cancel: () => boolean,
): void {
  if (!res.pose || res.errorMessage) return;
  const name = draft.name.trim() || nextName(doc, 'Axis');
  const fields = {
    name,
    originMm: res.pose.originMm,
    direction: res.pose.direction,
    source: axisSourceFromDraft(draft),
  };
  commitConstructCommand(
    host,
    name,
    editingNodeId,
    (id) => updateAxisCommand(id, fields),
    (id) =>
      addAxisCommand({
        id,
        kind: 'axis',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        ...fields,
      }),
    cancel,
  );
}

export function dispatchConstructPoint(
  host: FeatureHostContext,
  doc: ProjectDocument,
  draft: AddPointDraft,
  res: ConstructPointResultLike,
  editingNodeId: NodeId | null,
  nextName: (doc: ProjectDocument, base: 'Plane' | 'Axis' | 'Point') => string,
  pointSourceFromDraft: (d: AddPointDraft, pos: Vec3Mm) => ConstructionPointSource | undefined,
  cancel: () => boolean,
): void {
  if (!res.positionMm || res.errorMessage) return;
  const name = draft.name.trim() || nextName(doc, 'Point');
  const fields = {
    name,
    positionMm: res.positionMm,
    source: pointSourceFromDraft(draft, res.positionMm),
  };
  commitConstructCommand(
    host,
    name,
    editingNodeId,
    (id) => updatePointCommand(id, fields),
    (id) =>
      addPointCommand({
        id,
        kind: 'point',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        ...fields,
      }),
    cancel,
  );
}
