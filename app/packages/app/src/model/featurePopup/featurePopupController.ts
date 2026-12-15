import {
  buildDeleteFeatureCommands,
  findBodyForFeature,
  findDependentFeatures,
  removeParametricObjectCommand,
  renameFeatureCommand,
  renameParametricObjectCommand,
  setNodeVisibilityCommand,
  type DependentFeatureRef,
  type NodeId,
  type ParametricObjectInstance,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  ConfirmFileDialogProps,
  FeatureActionPopupProps,
  FeatureActionPopupTarget,
  FeaturePopupRect,
  FeaturePopupSide,
  TimelineStripProps,
} from '@3da/ui';
import type { AppRuntime } from '../../runtime';

export type OpenFeatureMenuState =
  | {
      readonly kind: 'feature';
      readonly featureId: NodeId;
      readonly anchorRect: FeaturePopupRect;
      readonly preferredSide: FeaturePopupSide;
      readonly coarse: boolean;
    }
  | {
      readonly kind: 'parametric';
      readonly instanceId: NodeId;
      readonly anchorRect: FeaturePopupRect;
      readonly preferredSide: FeaturePopupSide;
      readonly coarse: boolean;
    };

export type PendingFeatureDeleteState = {
  readonly kind: 'feature' | 'parametric';
  readonly id: NodeId;
  readonly name: string;
  readonly dependents: readonly DependentFeatureRef[];
};

export type FeatureCancelTargets = {
  readonly move: { readonly cancel: () => void };
  readonly split: { readonly cancelSplit: () => void };
  readonly pattern: { readonly cancelPattern: () => void };
  readonly solidTools: { readonly cancel: () => void };
  readonly modelUi: {
    readonly moveGizmo: { readonly cancelMove: () => void };
    readonly cancelExtrude: () => void;
    readonly cancelRevolve: () => void;
    readonly hole: { readonly cancelDraft: () => void };
    readonly fillet: { readonly cancelDraft: () => void };
    readonly booleanSession: { readonly cancelBoolean: () => void };
    readonly bridge: { readonly cancelDraft: () => void };
  };
};

export type FeaturePopupControllerContext = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly timeline: TimelineStripProps;
  readonly solids: readonly WorldSolidMesh[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly openParamPanel: (definitionId?: string, instanceId?: NodeId) => void;
  readonly cancelTargets: FeatureCancelTargets;
  readonly onClearSelectedFeature?: (() => void) | undefined;
};

function ownedBodyNodes(doc: ProjectDocument, featureIds: readonly NodeId[]) {
  const idSet = new Set(featureIds);
  return Object.values(doc.nodes).filter(
    (node) =>
      node.kind === 'body' &&
      node.sourceFeatureId !== null &&
      (idSet.has(node.sourceFeatureId) || idSet.has(node.sourceFeatureId.replace(/\.[AB]$/, ''))),
  );
}

function summarizeDependents(dependents: readonly DependentFeatureRef[]): string {
  const names = dependents.map((dep) => dep.name);
  if (names.length <= 4) return names.join(', ');
  return `${names.slice(0, 4).join(', ')} (+${String(names.length - 4)} more)`;
}

/** Cancels active model/solid edit sessions when the edited feature is deleted. */
export function cancelActiveFeatureEditSessions(ws: FeatureCancelTargets): void {
  ws.move.cancel();
  ws.split.cancelSplit();
  ws.pattern.cancelPattern();
  ws.solidTools.cancel();
  ws.modelUi.moveGizmo.cancelMove();
  ws.modelUi.cancelExtrude();
  ws.modelUi.cancelRevolve();
  ws.modelUi.hole.cancelDraft();
  ws.modelUi.fillet.cancelDraft();
  ws.modelUi.booleanSession.cancelBoolean();
  ws.modelUi.bridge.cancelDraft();
}

export function clearDeletedSolidsFromSelection(
  ctx: FeaturePopupControllerContext,
  deletedFeatureIds: ReadonlySet<NodeId>,
): void {
  const deadHandleIds = new Set(
    ctx.solids
      .filter(
        (solid) =>
          solid.featureId !== null &&
          (deletedFeatureIds.has(solid.featureId) ||
            deletedFeatureIds.has(solid.featureId.replace(/\.[AB]$/, ''))),
      )
      .map((solid) => solid.handleId),
  );
  if (deadHandleIds.size > 0) {
    ctx.setSelectedSolids((current) => current.filter((item) => !deadHandleIds.has(item.handleId)));
  }
}

export function executeDeleteFeatureAction(
  ctx: FeaturePopupControllerContext,
  featureId: NodeId,
  name: string,
): void {
  const latestDoc = ctx.runtime.store.getDocument();
  const cmds = buildDeleteFeatureCommands(latestDoc, latestDoc.activeComponentId, featureId);
  if (cmds.length === 0) return;
  if (ctx.timeline.editingFeatureId === featureId) {
    cancelActiveFeatureEditSessions(ctx.cancelTargets);
  }
  clearDeletedSolidsFromSelection(ctx, new Set<NodeId>([featureId]));
  if (ctx.timeline.selectedFeatureId === featureId) {
    ctx.onClearSelectedFeature?.();
  }
  if (ctx.runtime.store.dispatchBatch(`Delete ${name}`, cmds)) {
    ctx.showToast(`Deleted "${name}" · Ctrl+Z to Undo`);
  }
}

export function executeDeleteParametricAction(
  ctx: FeaturePopupControllerContext,
  inst: ParametricObjectInstance,
): void {
  const deadIds = new Set<NodeId>(inst.ownedFeatureIds);
  if (ctx.timeline.editingFeatureId && deadIds.has(ctx.timeline.editingFeatureId)) {
    cancelActiveFeatureEditSessions(ctx.cancelTargets);
  }
  clearDeletedSolidsFromSelection(ctx, deadIds);
  if (ctx.timeline.selectedFeatureId && deadIds.has(ctx.timeline.selectedFeatureId)) {
    ctx.onClearSelectedFeature?.();
  }
  if (ctx.runtime.store.dispatch(removeParametricObjectCommand(inst.id, true))) {
    ctx.showToast(`Deleted "${inst.name}" · Ctrl+Z to Undo`);
  }
}

export function requestDeleteFeatureAction(
  ctx: FeaturePopupControllerContext,
  featureId: NodeId,
  onNeedsConfirm: (pending: PendingFeatureDeleteState) => void,
): void {
  const latestDoc = ctx.runtime.store.getDocument();
  const comp = latestDoc.nodes[latestDoc.activeComponentId];
  if (comp?.kind !== 'component') return;
  const feature = comp.features.find((item) => item.id === featureId);
  if (!feature) return;
  const dependents = findDependentFeatures(latestDoc, comp.id, [featureId]);
  if (dependents.length > 0) {
    onNeedsConfirm({ kind: 'feature', id: feature.id, name: feature.name, dependents });
    return;
  }
  executeDeleteFeatureAction(ctx, feature.id, feature.name);
}

export function requestDeleteParametricAction(
  ctx: FeaturePopupControllerContext,
  instanceId: NodeId,
  onNeedsConfirm: (pending: PendingFeatureDeleteState) => void,
): void {
  const latestDoc = ctx.runtime.store.getDocument();
  const inst = (latestDoc.parametricObjects ?? []).find((item) => item.id === instanceId);
  if (!inst) return;
  const dependents = findDependentFeatures(latestDoc, inst.componentId, inst.ownedFeatureIds);
  if (dependents.length > 0) {
    onNeedsConfirm({ kind: 'parametric', id: inst.id, name: inst.name, dependents });
    return;
  }
  executeDeleteParametricAction(ctx, inst);
}

function buildFeaturePopupProps(args: {
  readonly menu: Extract<OpenFeatureMenuState, { readonly kind: 'feature' }>;
  readonly ctx: FeaturePopupControllerContext;
  readonly onRequestDeleteFeature: (featureId: NodeId) => void;
  readonly onClose: () => void;
}): FeatureActionPopupProps | undefined {
  const { menu, ctx } = args;
  const feature = ctx.timeline.features.find((item) => item.id === menu.featureId);
  if (!feature) return undefined;
  const body = findBodyForFeature(ctx.doc, feature.id);
  const status = ctx.timeline.featureStatuses?.[feature.id];
  const target: FeatureActionPopupTarget = {
    kind: 'feature',
    feature,
    statusMessage: status?.message,
    hasBody: body !== undefined,
    bodyVisible: body?.visible,
  };
  return {
    target,
    anchorRect: menu.anchorRect,
    preferredSide: menu.preferredSide,
    coarse: menu.coarse,
    onEdit: () => {
      ctx.timeline.onEdit(feature.id);
    },
    onRename: (nextName) => {
      ctx.runtime.store.dispatch(
        renameFeatureCommand(ctx.doc.activeComponentId, feature.id, nextName),
      );
    },
    onToggleSuppress: () => {
      ctx.timeline.onSuppress(feature.id, !feature.suppressed);
    },
    onToggleVisible: body
      ? () => {
          ctx.runtime.store.dispatch(setNodeVisibilityCommand(body.id, !body.visible));
        }
      : undefined,
    onRollbackAfter: () => {
      ctx.timeline.onRollbackAfter(feature.id);
    },
    onDelete: () => {
      args.onRequestDeleteFeature(feature.id);
    },
    onClose: args.onClose,
  };
}

function buildParametricPopupProps(args: {
  readonly menu: Extract<OpenFeatureMenuState, { readonly kind: 'parametric' }>;
  readonly ctx: FeaturePopupControllerContext;
  readonly onRequestDeleteParametric: (instanceId: NodeId) => void;
  readonly onClose: () => void;
}): FeatureActionPopupProps | undefined {
  const { menu, ctx } = args;
  const inst = (ctx.doc.parametricObjects ?? []).find((item) => item.id === menu.instanceId);
  if (!inst) return undefined;
  const bodies = ownedBodyNodes(ctx.doc, inst.ownedFeatureIds);
  const anyVisible = bodies.length > 0 ? bodies.some((b) => b.visible) : undefined;
  const target: FeatureActionPopupTarget = {
    kind: 'parametric',
    instanceId: inst.id,
    name: inst.name,
    opCount: inst.ownedFeatureIds.length,
    visible: anyVisible,
  };
  return {
    target,
    anchorRect: menu.anchorRect,
    preferredSide: menu.preferredSide,
    coarse: menu.coarse,
    onEdit: () => {
      ctx.openParamPanel(inst.definitionId, inst.id);
    },
    onRename: (nextName) => {
      ctx.runtime.store.dispatch(renameParametricObjectCommand(inst.id, nextName));
    },
    onToggleVisible:
      bodies.length > 0
        ? () => {
            const nextVisible = !anyVisible;
            ctx.runtime.store.dispatchBatch(
              nextVisible ? `Show ${inst.name}` : `Hide ${inst.name}`,
              bodies.map((b) => setNodeVisibilityCommand(b.id, nextVisible)),
            );
          }
        : undefined,
    onDelete: () => {
      args.onRequestDeleteParametric(inst.id);
    },
    onClose: args.onClose,
  };
}

/** Builds FeatureActionPopupProps for the currently open menu target. */
export function buildPopupFromMenu(args: {
  readonly menu: OpenFeatureMenuState | null;
  readonly ctx: FeaturePopupControllerContext;
  readonly onRequestDeleteFeature: (featureId: NodeId) => void;
  readonly onRequestDeleteParametric: (instanceId: NodeId) => void;
  readonly onClose: () => void;
}): FeatureActionPopupProps | undefined {
  if (args.menu?.kind === 'feature') {
    return buildFeaturePopupProps({ ...args, menu: args.menu });
  }
  if (args.menu?.kind === 'parametric') {
    return buildParametricPopupProps({ ...args, menu: args.menu });
  }
  return undefined;
}

/** Builds the confirmation dialog props when deleting an upstream feature with dependents. */
export function buildDeleteFeaturePrompt(
  pendingDelete: PendingFeatureDeleteState,
  ctx: FeaturePopupControllerContext,
  onClear: () => void,
): ConfirmFileDialogProps {
  return {
    visible: true,
    testId: 'delete-feature-confirm-dialog',
    title: `Delete "${pendingDelete.name}"?`,
    body: `Affected downstream features: ${summarizeDependents(pendingDelete.dependents)}. Deleting removes it from the timeline and rebuilds remaining geometry. This can be undone.`,
    confirmLabel: 'Delete',
    confirmTestId: 'delete-feature-confirm-btn',
    onConfirm: () => {
      onClear();
      if (pendingDelete.kind === 'feature') {
        executeDeleteFeatureAction(ctx, pendingDelete.id, pendingDelete.name);
        return;
      }
      const latestDoc = ctx.runtime.store.getDocument();
      const inst = (latestDoc.parametricObjects ?? []).find((item) => item.id === pendingDelete.id);
      if (inst) executeDeleteParametricAction(ctx, inst);
    },
    onCancel: onClear,
  };
}
