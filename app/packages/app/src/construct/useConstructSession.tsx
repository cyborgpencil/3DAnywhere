import { useCallback, useMemo, useState } from 'react';
import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  findBasePlaneId,
  updateAxisCommand,
  updatePlaneCommand,
  updatePointCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { AddPlaneDraft } from '../../../features/add-plane/src/index';
import type { AddAxisDraft, AddPointDraft } from '../../../features/construct/src/index';
import {
  evaluateSelectedFaceForSketch,
  type BuiltFaceResults,
  type SelectedFaceEvaluation,
} from '../../../features/sketch-on-face/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import {
  axisSourceFromDraft,
  draftFromAxisNode,
  draftFromPlaneNode,
  draftFromPointNode,
  isEditableConstructNode,
  pointSourceFromDraft,
} from './constructEditHelpers';
import {
  buildCircleCenterOptions,
  buildSketchLineOptions,
  nextConstructNodeName,
  resolveAddAxisDraft,
  resolveAddPlaneDraft,
  resolveAddPointDraft,
} from './constructHelpers';
import { loadConstructFeature } from './constructLoader';
import { ConstructPanelsChrome, type ActiveConstructKind } from './ConstructPanelsChrome';

export type { ActiveConstructKind };

function initialPlaneDraft(
  doc: ProjectDocument,
  faceEval: SelectedFaceEvaluation | null,
): AddPlaneDraft {
  const defaultFrom =
    faceEval?.ok === true ? '__selected_face__' : (findBasePlaneId(doc, 'XY') ?? '');
  return {
    mode: 'offset',
    fromId: defaultFrom,
    offsetMm: 20,
    hingeId: 'base:x',
    angleDeg: 45,
    name: nextConstructNodeName(doc, 'Plane'),
  };
}

function initialAxisDraft(doc: ProjectDocument): AddAxisDraft {
  const xyId = findBasePlaneId(doc, 'XY') ?? '';
  const xzId = findBasePlaneId(doc, 'XZ') ?? xyId;
  const lines = buildSketchLineOptions(doc);
  return {
    method: 'two-points',
    pointA: { x: 0, y: 0, z: 0 },
    pointB: { x: 40, y: 0, z: 0 },
    lineId: lines[0]?.id ?? '',
    cylinderLabel: null,
    planeAId: xyId,
    planeBId: xzId,
    name: nextConstructNodeName(doc, 'Axis'),
  };
}

function initialPointDraft(doc: ProjectDocument): AddPointDraft {
  const xyId = findBasePlaneId(doc, 'XY') ?? '';
  const centers = buildCircleCenterOptions(doc);
  return {
    method: 'coordinates',
    coords: { x: 10, y: 20, z: 0 },
    pointA: { x: 0, y: 0, z: 0 },
    pointB: { x: 20, y: 20, z: 0 },
    centerId: centers[0]?.id ?? '',
    planeId: xyId,
    axisId: 'base:z',
    name: nextConstructNodeName(doc, 'Point'),
  };
}

function dispatchConstructPlane(
  runtime: AppRuntime,
  doc: ProjectDocument,
  draft: AddPlaneDraft,
  res: ReturnType<typeof resolveAddPlaneDraft>,
  editingNodeId: NodeId | null,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancel: () => boolean,
): void {
  if (res.errorMessage) return;
  const name = draft.name.trim() || nextConstructNodeName(doc, 'Plane');
  if (editingNodeId) {
    runtime.store.dispatch(
      updatePlaneCommand(editingNodeId, {
        name,
        originMm: res.frame.origin,
        normal: res.frame.normal,
        xAxis: res.frame.xAxis,
        source: res.source,
      }),
    );
    showToast(`${name} updated`, 'success');
    cancel();
    return;
  }
  runtime.store.dispatch(
    addPlaneCommand({
      id: runtime.nextId(),
      kind: 'plane',
      name,
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: res.frame.origin,
      normal: res.frame.normal,
      xAxis: res.frame.xAxis,
      source: res.source,
    }),
  );
  showToast(`${name} added`, 'success');
  cancel();
}

function dispatchConstructAxis(
  runtime: AppRuntime,
  doc: ProjectDocument,
  draft: AddAxisDraft,
  res: ReturnType<typeof resolveAddAxisDraft>,
  editingNodeId: NodeId | null,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancel: () => boolean,
): void {
  if (!res.pose || res.errorMessage) return;
  const name = draft.name.trim() || nextConstructNodeName(doc, 'Axis');
  const source = axisSourceFromDraft(draft);
  if (editingNodeId) {
    runtime.store.dispatch(
      updateAxisCommand(editingNodeId, {
        name,
        originMm: res.pose.originMm,
        direction: res.pose.direction,
        source,
      }),
    );
    showToast(`${name} updated`, 'success');
    cancel();
    return;
  }
  runtime.store.dispatch(
    addAxisCommand({
      id: runtime.nextId(),
      kind: 'axis',
      name,
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: res.pose.originMm,
      direction: res.pose.direction,
      source,
    }),
  );
  showToast(`${name} added`, 'success');
  cancel();
}

function dispatchConstructPoint(
  runtime: AppRuntime,
  doc: ProjectDocument,
  draft: AddPointDraft,
  res: ReturnType<typeof resolveAddPointDraft>,
  editingNodeId: NodeId | null,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancel: () => boolean,
): void {
  if (!res.positionMm || res.errorMessage) return;
  const name = draft.name.trim() || nextConstructNodeName(doc, 'Point');
  const source = pointSourceFromDraft(draft, res.positionMm);
  if (editingNodeId) {
    runtime.store.dispatch(
      updatePointCommand(editingNodeId, {
        name,
        positionMm: res.positionMm,
        source,
      }),
    );
    showToast(`${name} updated`, 'success');
    cancel();
    return;
  }
  runtime.store.dispatch(
    addPointCommand({
      id: runtime.nextId(),
      kind: 'point',
      name,
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      positionMm: res.positionMm,
      source,
    }),
  );
  showToast(`${name} added`, 'success');
  cancel();
}

function makePanelChrome(args: {
  readonly doc: ProjectDocument;
  readonly active: ActiveConstructKind;
  readonly editingNodeId: NodeId | null;
  readonly faceEval: SelectedFaceEvaluation | null;
  readonly planeDraft: AddPlaneDraft | null;
  readonly planeRes: ReturnType<typeof resolveAddPlaneDraft> | null;
  readonly axisDraft: AddAxisDraft | null;
  readonly axisRes: ReturnType<typeof resolveAddAxisDraft> | null;
  readonly pointDraft: AddPointDraft | null;
  readonly pointRes: ReturnType<typeof resolveAddPointDraft> | null;
  readonly setPlaneDraft: (fn: (cur: AddPlaneDraft | null) => AddPlaneDraft | null) => void;
  readonly setAxisDraft: (fn: (cur: AddAxisDraft | null) => AddAxisDraft | null) => void;
  readonly setPointDraft: (fn: (cur: AddPointDraft | null) => AddPointDraft | null) => void;
  readonly runtime: AppRuntime;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly cancel: () => boolean;
}) {
  const editingName = args.editingNodeId
    ? (args.doc.nodes[args.editingNodeId]?.name ?? args.editingNodeId)
    : null;
  return (
    <ConstructPanelsChrome
      doc={args.doc}
      active={args.active}
      editingName={editingName}
      faceEval={args.faceEval}
      planeDraft={args.planeDraft}
      planeError={args.planeRes?.errorMessage ?? null}
      axisDraft={args.axisDraft}
      axisError={args.axisRes?.errorMessage ?? null}
      pointDraft={args.pointDraft}
      pointError={args.pointRes?.errorMessage ?? null}
      setPlaneDraft={args.setPlaneDraft}
      setAxisDraft={args.setAxisDraft}
      setPointDraft={args.setPointDraft}
      onApplyPlane={() => {
        if (args.planeDraft && args.planeRes) {
          dispatchConstructPlane(
            args.runtime,
            args.doc,
            args.planeDraft,
            args.planeRes,
            args.editingNodeId,
            args.showToast,
            args.cancel,
          );
        }
      }}
      onApplyAxis={() => {
        if (args.axisDraft && args.axisRes) {
          dispatchConstructAxis(
            args.runtime,
            args.doc,
            args.axisDraft,
            args.axisRes,
            args.editingNodeId,
            args.showToast,
            args.cancel,
          );
        }
      }}
      onApplyPoint={() => {
        if (args.pointDraft && args.pointRes) {
          dispatchConstructPoint(
            args.runtime,
            args.doc,
            args.pointDraft,
            args.pointRes,
            args.editingNodeId,
            args.showToast,
            args.cancel,
          );
        }
      }}
      onCancel={args.cancel}
    />
  );
}

function openConstructNodeForEdit(
  runtime: AppRuntime,
  nodeId: NodeId,
  setters: {
    readonly setEditingNodeId: (id: NodeId | null) => void;
    readonly setPlaneDraft: (d: AddPlaneDraft | null) => void;
    readonly setAxisDraft: (d: AddAxisDraft | null) => void;
    readonly setPointDraft: (d: AddPointDraft | null) => void;
    readonly setActive: (kind: ActiveConstructKind) => void;
  },
): boolean {
  const latestDoc = runtime.store.getDocument();
  const node = latestDoc.nodes[nodeId];
  if (!isEditableConstructNode(node) || !node) return false;
  void loadConstructFeature().catch(() => undefined);
  if (node.kind === 'plane') {
    const draft = draftFromPlaneNode(node, latestDoc);
    if (!draft) return false;
    setters.setEditingNodeId(node.id);
    setters.setPlaneDraft(draft);
    setters.setAxisDraft(null);
    setters.setPointDraft(null);
    setters.setActive('plane');
    return true;
  }
  if (node.kind === 'axis') {
    setters.setEditingNodeId(node.id);
    setters.setAxisDraft(draftFromAxisNode(node, latestDoc));
    setters.setPlaneDraft(null);
    setters.setPointDraft(null);
    setters.setActive('axis');
    return true;
  }
  if (node.kind === 'point') {
    setters.setEditingNodeId(node.id);
    setters.setPointDraft(draftFromPointNode(node, latestDoc));
    setters.setPlaneDraft(null);
    setters.setAxisDraft(null);
    setters.setActive('point');
    return true;
  }
  return false;
}

function useConstructDraftState(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
}) {
  const { runtime, doc, built, solids, selectedSolids } = deps;
  const [active, setActive] = useState<ActiveConstructKind>('none');
  const [editingNodeId, setEditingNodeId] = useState<NodeId | null>(null);
  const [planeDraft, setPlaneDraft] = useState<AddPlaneDraft | null>(null);
  const [axisDraft, setAxisDraft] = useState<AddAxisDraft | null>(null);
  const [pointDraft, setPointDraft] = useState<AddPointDraft | null>(null);

  const faceEval: SelectedFaceEvaluation | null = useMemo(() => {
    const hit = selectedSolids.find((s) => s.kind === 'face');
    return hit
      ? evaluateSelectedFaceForSketch({ doc, built, solids, selectedSolids: [hit] })
      : null;
  }, [doc, built, solids, selectedSolids]);

  const openKind = useCallback(
    (kind: ActiveConstructKind) => {
      if (kind !== 'none') void loadConstructFeature().catch(() => undefined);
      const currentDoc = runtime.store.getDocument();
      setEditingNodeId(null);
      setPlaneDraft(kind === 'plane' ? initialPlaneDraft(currentDoc, faceEval) : null);
      setAxisDraft(kind === 'axis' ? initialAxisDraft(currentDoc) : null);
      setPointDraft(kind === 'point' ? initialPointDraft(currentDoc) : null);
      setActive(kind);
    },
    [faceEval, runtime],
  );

  const cancel = useCallback((): boolean => {
    if (active === 'none') return false;
    openKind('none');
    return true;
  }, [active, openKind]);

  const openAddPlane = useCallback(() => {
    openKind('plane');
  }, [openKind]);
  const openAddAxis = useCallback(() => {
    openKind('axis');
  }, [openKind]);
  const openAddPoint = useCallback(() => {
    openKind('point');
  }, [openKind]);

  const openEditNode = useCallback(
    (nodeId: NodeId): boolean =>
      openConstructNodeForEdit(runtime, nodeId, {
        setEditingNodeId,
        setPlaneDraft,
        setAxisDraft,
        setPointDraft,
        setActive,
      }),
    [runtime],
  );

  return {
    active,
    editingNodeId,
    faceEval,
    planeDraft,
    setPlaneDraft,
    axisDraft,
    setAxisDraft,
    pointDraft,
    setPointDraft,
    cancel,
    openAddPlane,
    openAddAxis,
    openAddPoint,
    openEditNode,
  };
}

export function useConstructSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, built, showToast } = deps;
  const st = useConstructDraftState(deps);
  const planeRes =
    st.active === 'plane' && st.planeDraft
      ? resolveAddPlaneDraft(doc, st.planeDraft, st.faceEval, built)
      : null;
  const axisRes =
    st.active === 'axis' && st.axisDraft ? resolveAddAxisDraft(doc, st.axisDraft, built) : null;
  const pointRes =
    st.active === 'point' && st.pointDraft ? resolveAddPointDraft(doc, st.pointDraft, built) : null;

  return {
    open: st.active !== 'none',
    editingNodeId: st.editingNodeId,
    activeKind: st.active,
    previewPlanes: planeRes?.previews ?? [],
    panelChrome: makePanelChrome({
      doc,
      active: st.active,
      editingNodeId: st.editingNodeId,
      faceEval: st.faceEval,
      planeDraft: st.planeDraft,
      planeRes,
      axisDraft: st.axisDraft,
      axisRes,
      pointDraft: st.pointDraft,
      pointRes,
      setPlaneDraft: st.setPlaneDraft,
      setAxisDraft: st.setAxisDraft,
      setPointDraft: st.setPointDraft,
      runtime,
      showToast,
      cancel: st.cancel,
    }),
    openAddPlane: st.openAddPlane,
    openAddAxis: st.openAddAxis,
    openAddPoint: st.openAddPoint,
    openEditNode: st.openEditNode,
    cancel: st.cancel,
  };
}
