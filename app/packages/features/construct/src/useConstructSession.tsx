import { useCallback, useMemo, useState } from 'react';
import type { FeatureHostContext, NodeId, ProjectDocument } from '@3da/core';
import type { AddAxisDraft, AddPointDraft } from './index';
import {
  dispatchConstructAxis,
  dispatchConstructPlane,
  dispatchConstructPoint,
  initialAxisDraft,
  initialPlaneDraft,
  initialPointDraft,
  type ActiveConstructKind,
  type ConstructAxisResultLike,
  type ConstructPlaneDraftLike,
  type ConstructPlaneResultLike,
  type ConstructPointResultLike,
  type ConstructSessionBridge,
} from './constructSessionDispatch';

export type { ActiveConstructKind, ConstructSessionBridge };

type ConstructModalState<TPlaneDraft extends ConstructPlaneDraftLike> =
  | { readonly kind: 'none' }
  | { readonly kind: 'plane'; readonly editingNodeId: NodeId | null; readonly draft: TPlaneDraft }
  | { readonly kind: 'axis'; readonly editingNodeId: NodeId | null; readonly draft: AddAxisDraft }
  | {
      readonly kind: 'point';
      readonly editingNodeId: NodeId | null;
      readonly draft: AddPointDraft;
    };

const CLOSED_MODAL = { kind: 'none' } as const;

function applyOpenEditConstructNode<
  TPlaneDraft extends ConstructPlaneDraftLike,
  TFaceEval extends { readonly ok: boolean } | null,
  TPlaneRes extends ConstructPlaneResultLike<TPreview>,
  TAxisRes extends ConstructAxisResultLike,
  TPointRes extends ConstructPointResultLike,
  TPreview,
>(
  host: FeatureHostContext,
  bridge: ConstructSessionBridge<TPlaneDraft, TFaceEval, TPlaneRes, TAxisRes, TPointRes, TPreview>,
  nodeId: NodeId,
  setModal: (s: ConstructModalState<TPlaneDraft>) => void,
): boolean {
  const latestDoc = host.document.getDocument();
  const node = latestDoc.nodes[nodeId];
  if (!bridge.isEditableNode(node) || !node) return false;
  bridge.preloadFeature();
  if (node.kind === 'plane') {
    const draft = bridge.draftFromPlaneNode(node, latestDoc);
    if (!draft) return false;
    setModal({ kind: 'plane', editingNodeId: node.id, draft });
    return true;
  }
  if (node.kind === 'axis') {
    setModal({
      kind: 'axis',
      editingNodeId: node.id,
      draft: bridge.draftFromAxisNode(node, latestDoc),
    });
    return true;
  }
  if (node.kind === 'point') {
    setModal({
      kind: 'point',
      editingNodeId: node.id,
      draft: bridge.draftFromPointNode(node, latestDoc),
    });
    return true;
  }
  return false;
}

function updateModalDraft<TPlaneDraft extends ConstructPlaneDraftLike>(
  setModal: React.Dispatch<React.SetStateAction<ConstructModalState<TPlaneDraft>>>,
  kind: 'plane' | 'axis' | 'point',
  next: unknown,
): void {
  setModal((prev) => {
    if (prev.kind !== kind) return prev;
    const val = typeof next === 'function' ? (next as (d: unknown) => unknown)(prev.draft) : next;
    return val ? ({ ...prev, draft: val } as ConstructModalState<TPlaneDraft>) : CLOSED_MODAL;
  });
}

function createModalForKind<
  TPlaneDraft extends ConstructPlaneDraftLike,
  TFaceEval extends { readonly ok: boolean } | null,
  TPlaneRes extends ConstructPlaneResultLike<TPreview>,
  TAxisRes extends ConstructAxisResultLike,
  TPointRes extends ConstructPointResultLike,
  TPreview,
>(
  doc: ProjectDocument,
  faceEval: TFaceEval,
  bridge: ConstructSessionBridge<TPlaneDraft, TFaceEval, TPlaneRes, TAxisRes, TPointRes, TPreview>,
  kind: 'plane' | 'axis' | 'point',
): ConstructModalState<TPlaneDraft> {
  const n = bridge.nextNodeName;
  if (kind === 'plane') {
    return {
      kind: 'plane',
      editingNodeId: null,
      draft: initialPlaneDraft(doc, faceEval, n) as TPlaneDraft,
    };
  }
  if (kind === 'axis') {
    return {
      kind: 'axis',
      editingNodeId: null,
      draft: initialAxisDraft(doc, n, bridge.buildSketchLineIds(doc)),
    };
  }
  return {
    kind: 'point',
    editingNodeId: null,
    draft: initialPointDraft(doc, n, bridge.buildCircleCenterIds(doc)),
  };
}

function useConstructDraftState<
  TPlaneDraft extends ConstructPlaneDraftLike,
  TFaceEval extends { readonly ok: boolean } | null,
  TPlaneRes extends ConstructPlaneResultLike<TPreview>,
  TAxisRes extends ConstructAxisResultLike,
  TPointRes extends ConstructPointResultLike,
  TPreview,
>(
  host: FeatureHostContext,
  bridge: ConstructSessionBridge<TPlaneDraft, TFaceEval, TPlaneRes, TAxisRes, TPointRes, TPreview>,
) {
  const [modal, setModal] = useState<ConstructModalState<TPlaneDraft>>(CLOSED_MODAL);
  const faceEval = useMemo(() => bridge.evaluateSelectedFace(), [bridge]);
  const openKind = useCallback(
    (kind: 'plane' | 'axis' | 'point') => {
      bridge.preloadFeature();
      setModal(createModalForKind(host.document.getDocument(), faceEval, bridge, kind));
    },
    [bridge, faceEval, host.document],
  );
  const cancel = useCallback((): boolean => {
    if (modal.kind === 'none') return false;
    setModal(CLOSED_MODAL);
    return true;
  }, [modal.kind]);
  return {
    modal,
    faceEval,
    setPlaneDraft: useCallback(
      (n: TPlaneDraft | null | ((p: TPlaneDraft | null) => TPlaneDraft | null)) => {
        updateModalDraft(setModal, 'plane', n);
      },
      [],
    ),
    setAxisDraft: useCallback(
      (n: AddAxisDraft | null | ((p: AddAxisDraft | null) => AddAxisDraft | null)) => {
        updateModalDraft(setModal, 'axis', n);
      },
      [],
    ),
    setPointDraft: useCallback(
      (n: AddPointDraft | null | ((p: AddPointDraft | null) => AddPointDraft | null)) => {
        updateModalDraft(setModal, 'point', n);
      },
      [],
    ),
    cancel,
    openAddPlane: () => {
      openKind('plane');
    },
    openAddAxis: () => {
      openKind('axis');
    },
    openAddPoint: () => {
      openKind('point');
    },
    openEditNode: useCallback(
      (nodeId: NodeId): boolean => applyOpenEditConstructNode(host, bridge, nodeId, setModal),
      [bridge, host],
    ),
  };
}

function resolveConstructView<
  TPlaneDraft extends ConstructPlaneDraftLike,
  TFaceEval extends { readonly ok: boolean } | null,
  TPlaneRes extends ConstructPlaneResultLike<TPreview>,
  TAxisRes extends ConstructAxisResultLike,
  TPointRes extends ConstructPointResultLike,
  TPreview,
>(
  doc: ProjectDocument,
  st: ReturnType<
    typeof useConstructDraftState<TPlaneDraft, TFaceEval, TPlaneRes, TAxisRes, TPointRes, TPreview>
  >,
  bridge: ConstructSessionBridge<TPlaneDraft, TFaceEval, TPlaneRes, TAxisRes, TPointRes, TPreview>,
) {
  const { modal } = st;
  const planeDraft = modal.kind === 'plane' ? modal.draft : null;
  const axisDraft = modal.kind === 'axis' ? modal.draft : null;
  const pointDraft = modal.kind === 'point' ? modal.draft : null;
  return {
    editingNodeId: modal.kind === 'none' ? null : modal.editingNodeId,
    planeDraft,
    axisDraft,
    pointDraft,
    planeRes: planeDraft ? bridge.resolvePlaneDraft(doc, planeDraft, st.faceEval) : null,
    axisRes: axisDraft ? bridge.resolveAxisDraft(doc, axisDraft) : null,
    pointRes: pointDraft ? bridge.resolvePointDraft(doc, pointDraft) : null,
  };
}

/** Feature-owned Construct (Plane/Axis/Point) session hook using `FeatureHostContext`. */
export function useConstructSession<
  TPlaneDraft extends ConstructPlaneDraftLike,
  TFaceEval extends { readonly ok: boolean } | null,
  TPlaneRes extends ConstructPlaneResultLike<TPreview>,
  TAxisRes extends ConstructAxisResultLike,
  TPointRes extends ConstructPointResultLike,
  TPreview = unknown,
>(deps: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly bridge: ConstructSessionBridge<
    TPlaneDraft,
    TFaceEval,
    TPlaneRes,
    TAxisRes,
    TPointRes,
    TPreview
  >;
}) {
  const { host, doc, bridge } = deps;
  const st = useConstructDraftState(host, bridge);
  const v = resolveConstructView(doc, st, bridge);
  return {
    open: st.modal.kind !== 'none',
    activeKind: st.modal.kind,
    faceEval: st.faceEval,
    ...v,
    setPlaneDraft: st.setPlaneDraft,
    setAxisDraft: st.setAxisDraft,
    setPointDraft: st.setPointDraft,
    previewPlanes: v.planeRes?.previews ?? ([] as readonly TPreview[]),
    onApplyPlane: () => {
      if (v.planeDraft && v.planeRes)
        dispatchConstructPlane(
          host,
          doc,
          v.planeDraft,
          v.planeRes,
          v.editingNodeId,
          bridge.nextNodeName,
          st.cancel,
        );
    },
    onApplyAxis: () => {
      if (v.axisDraft && v.axisRes)
        dispatchConstructAxis(
          host,
          doc,
          v.axisDraft,
          v.axisRes,
          v.editingNodeId,
          bridge.nextNodeName,
          bridge.axisSourceFromDraft,
          st.cancel,
        );
    },
    onApplyPoint: () => {
      if (v.pointDraft && v.pointRes)
        dispatchConstructPoint(
          host,
          doc,
          v.pointDraft,
          v.pointRes,
          v.editingNodeId,
          bridge.nextNodeName,
          bridge.pointSourceFromDraft,
          st.cancel,
        );
    },
    openAddPlane: st.openAddPlane,
    openAddAxis: st.openAddAxis,
    openAddPoint: st.openAddPoint,
    openEditNode: st.openEditNode,
    cancel: st.cancel,
  };
}
