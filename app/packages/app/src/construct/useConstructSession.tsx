import { useCallback, useMemo, useState } from 'react';
import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  findBasePlaneId,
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
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancel: () => boolean,
): void {
  if (res.errorMessage) return;
  const name = draft.name.trim() || nextConstructNodeName(doc, 'Plane');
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
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancel: () => boolean,
): void {
  if (!res.pose || res.errorMessage) return;
  const name = draft.name.trim() || nextConstructNodeName(doc, 'Axis');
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
      source:
        draft.method === 'two-points'
          ? { kind: 'two-points', pointA: draft.pointA, pointB: draft.pointB }
          : { kind: 'plane-intersection', planeAId: draft.planeAId, planeBId: draft.planeBId },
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
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancel: () => boolean,
): void {
  if (!res.positionMm || res.errorMessage) return;
  const name = draft.name.trim() || nextConstructNodeName(doc, 'Point');
  runtime.store.dispatch(
    addPointCommand({
      id: runtime.nextId(),
      kind: 'point',
      name,
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      positionMm: res.positionMm,
      source: { kind: 'coordinates', positionMm: res.positionMm },
    }),
  );
  showToast(`${name} added`, 'success');
  cancel();
}

function makePanelChrome(args: {
  readonly doc: ProjectDocument;
  readonly active: ActiveConstructKind;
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
  return (
    <ConstructPanelsChrome
      doc={args.doc}
      active={args.active}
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
            args.showToast,
            args.cancel,
          );
        }
      }}
      onCancel={args.cancel}
    />
  );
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
  const [planeDraft, setPlaneDraft] = useState<AddPlaneDraft | null>(null);
  const [axisDraft, setAxisDraft] = useState<AddAxisDraft | null>(null);
  const [pointDraft, setPointDraft] = useState<AddPointDraft | null>(null);

  const faceEval: SelectedFaceEvaluation | null = useMemo(() => {
    const hit = selectedSolids.find((s) => s.kind === 'face');
    return hit
      ? evaluateSelectedFaceForSketch({ doc, built, solids, selectedSolids: [hit] })
      : null;
  }, [doc, built, solids, selectedSolids]);

  const cancel = useCallback((): boolean => {
    if (active === 'none') return false;
    setActive('none');
    setPlaneDraft(null);
    setAxisDraft(null);
    setPointDraft(null);
    return true;
  }, [active]);

  const openAddPlane = useCallback(() => {
    void loadConstructFeature().catch(() => undefined);
    setPlaneDraft(initialPlaneDraft(runtime.store.getDocument(), faceEval));
    setAxisDraft(null);
    setPointDraft(null);
    setActive('plane');
  }, [faceEval, runtime]);

  const openAddAxis = useCallback(() => {
    void loadConstructFeature().catch(() => undefined);
    setAxisDraft(initialAxisDraft(runtime.store.getDocument()));
    setPlaneDraft(null);
    setPointDraft(null);
    setActive('axis');
  }, [runtime]);

  const openAddPoint = useCallback(() => {
    void loadConstructFeature().catch(() => undefined);
    setPointDraft(initialPointDraft(runtime.store.getDocument()));
    setPlaneDraft(null);
    setAxisDraft(null);
    setActive('point');
  }, [runtime]);

  return {
    active,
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
    activeKind: st.active,
    previewPlanes: planeRes?.previews ?? [],
    panelChrome: makePanelChrome({
      doc,
      active: st.active,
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
    cancel: st.cancel,
  };
}
