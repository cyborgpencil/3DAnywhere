import {
  addNodeCommand,
  setNodeVisibilityCommand,
  type Command,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import {
  isNodeShown,
  parseBoolGroupRowId,
  parseFeatureBodyRowId,
  parseParamBodyRowId,
  parseParamGroupRowId,
  resolveBooleanCombos,
  resolveParametricBodySlots,
  type OutlinerSolidRef,
} from '../../../features/3d-view/src/outliner';
import { ensureImagesFolderCommand } from '@3da/core';
import { SYNTHETIC_IMAGES_FOLDER_ID } from '../images/projectImagesFeature';
import type { AppRuntime } from '../runtime';

function toggleParametricGroupVisibility(
  runtime: AppRuntime,
  doc: ProjectDocument,
  paramId: NodeId,
  viewportSolids?: readonly OutlinerSolidRef[],
): void {
  const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramId);
  if (!inst) return;
  const slots = resolveParametricBodySlots(doc, inst, viewportSolids);
  if (slots.length > 0) {
    const anyVisible = slots.some((slot) =>
      slot.bodyNodeId ? doc.nodes[slot.bodyNodeId]?.visible !== false : true,
    );
    const nextVisible = !anyVisible;
    const cmds: Command[] = [];
    for (const slot of slots) {
      const existingId =
        slot.bodyNodeId && doc.nodes[slot.bodyNodeId]?.kind === 'body'
          ? slot.bodyNodeId
          : doc.nodes[slot.rowId]?.kind === 'body'
            ? slot.rowId
            : null;
      if (existingId) {
        cmds.push(setNodeVisibilityCommand(existingId, nextVisible));
      } else if (!nextVisible) {
        cmds.push(
          addNodeCommand({
            id: slot.rowId,
            kind: 'body',
            name: slot.name,
            parentId: inst.componentId,
            visible: false,
            locked: false,
            sourceFeatureId: slot.currentFeatureId,
          }),
        );
      }
    }
    if (cmds.length > 0) {
      runtime.store.dispatchBatch(anyVisible ? `Hide ${inst.name}` : `Show ${inst.name}`, cmds);
    }
    return;
  }
  const fallbackIds = [...inst.ownedSketchIds, ...inst.ownedPlaneIds].filter((nid) =>
    Boolean(doc.nodes[nid]),
  );
  if (fallbackIds.length === 0) return;
  const anyVisible = fallbackIds.some((nid) => doc.nodes[nid]?.visible);
  runtime.store.dispatchBatch(
    anyVisible ? `Hide ${inst.name}` : `Show ${inst.name}`,
    fallbackIds.map((nid) => setNodeVisibilityCommand(nid, !anyVisible)),
  );
}

function toggleParametricSlotVisibility(
  runtime: AppRuntime,
  doc: ProjectDocument,
  rowId: NodeId,
  slotRef: { readonly instanceId: NodeId; readonly slotId: NodeId },
  viewportSolids?: readonly OutlinerSolidRef[],
): void {
  const direct = doc.nodes[rowId];
  if (direct?.kind === 'body') {
    runtime.store.dispatch(setNodeVisibilityCommand(direct.id, !direct.visible));
    return;
  }
  const inst = (doc.parametricObjects ?? []).find((item) => item.id === slotRef.instanceId);
  if (!inst) return;
  const slot = resolveParametricBodySlots(doc, inst, viewportSolids).find(
    (s) => s.rowId === rowId || s.slotId === slotRef.slotId,
  );
  if (!slot) return;
  if (slot.bodyNodeId && doc.nodes[slot.bodyNodeId]?.kind === 'body') {
    const existing = doc.nodes[slot.bodyNodeId];
    runtime.store.dispatch(setNodeVisibilityCommand(slot.bodyNodeId, !(existing?.visible ?? true)));
    return;
  }
  runtime.store.dispatch(
    addNodeCommand({
      id: slot.rowId,
      kind: 'body',
      name: slot.name,
      parentId: inst.componentId,
      visible: false,
      locked: false,
      sourceFeatureId: slot.currentFeatureId,
    }),
  );
}

function toggleBooleanComboVisibility(
  runtime: AppRuntime,
  doc: ProjectDocument,
  boolFeatId: NodeId,
): void {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const combo = resolveBooleanCombos(doc, node.id).find((c) => c.featureId === boolFeatId);
    if (!combo) continue;
    const childIds = combo.childBodyNodeIds.filter((cid) => doc.nodes[cid]?.kind === 'body');
    if (childIds.length === 0) return;
    const anyVisible = childIds.some((cid) => doc.nodes[cid]?.visible !== false);
    runtime.store.dispatchBatch(
      anyVisible ? `Hide ${combo.name}` : `Show ${combo.name}`,
      childIds.map((cid) => setNodeVisibilityCommand(cid, !anyVisible)),
    );
    return;
  }
}

function toggleFeatureBodyVisibility(
  runtime: AppRuntime,
  doc: ProjectDocument,
  featId: NodeId,
): void {
  const existing = Object.values(doc.nodes).find(
    (n) => n.kind === 'body' && n.sourceFeatureId === featId,
  );
  if (existing?.kind === 'body') {
    runtime.store.dispatch(setNodeVisibilityCommand(existing.id, !existing.visible));
    return;
  }
  const comp = Object.values(doc.nodes).find(
    (n) => n.kind === 'component' && n.features.some((f) => f.id === featId),
  );
  const feat = comp?.kind === 'component' ? comp.features.find((f) => f.id === featId) : undefined;
  runtime.store.dispatch(
    addNodeCommand({
      id: runtime.nextId(),
      kind: 'body',
      name: feat?.name ?? 'Body',
      parentId: comp?.id ?? doc.activeComponentId,
      visible: false,
      locked: false,
      sourceFeatureId: featId,
    }),
  );
}

/** True when an Outliner row (node, parametric group/slot, boolean combo, or feature body) is currently shown. */
export function isOutlinerRowShown(
  doc: ProjectDocument,
  id: NodeId,
  viewportSolids?: readonly OutlinerSolidRef[],
): boolean {
  const node = doc.nodes[id];
  if (node) return isNodeShown(doc, id);
  const paramId = parseParamGroupRowId(id);
  if (paramId !== null) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramId);
    if (!inst) return true;
    const slots = resolveParametricBodySlots(doc, inst, viewportSolids);
    if (slots.length > 0) {
      return slots.some((slot) =>
        slot.bodyNodeId ? isNodeShown(doc, slot.bodyNodeId) : isNodeShown(doc, inst.componentId),
      );
    }
    return [...inst.ownedSketchIds, ...inst.ownedPlaneIds].some((nid) => isNodeShown(doc, nid));
  }
  const slotRef = parseParamBodyRowId(id);
  if (slotRef !== null) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === slotRef.instanceId);
    if (!inst) return true;
    const slot = resolveParametricBodySlots(doc, inst, viewportSolids).find(
      (s) => s.rowId === id || s.slotId === slotRef.slotId,
    );
    if (!slot) return true;
    return slot.bodyNodeId ? isNodeShown(doc, slot.bodyNodeId) : isNodeShown(doc, inst.componentId);
  }
  const boolFeatId = parseBoolGroupRowId(id);
  if (boolFeatId !== null) {
    for (const n of Object.values(doc.nodes)) {
      if (n.kind !== 'component') continue;
      const combo = resolveBooleanCombos(doc, n.id).find((c) => c.featureId === boolFeatId);
      if (combo) return combo.childBodyNodeIds.some((cid) => isNodeShown(doc, cid));
    }
    return true;
  }
  const featBodyId = parseFeatureBodyRowId(id);
  if (featBodyId !== null) {
    const existing = Object.values(doc.nodes).find(
      (n) => n.kind === 'body' && n.sourceFeatureId === featBodyId,
    );
    return existing ? isNodeShown(doc, existing.id) : true;
  }
  return true;
}

/** Handles synthetic Outliner row visibility toggles (images, parametric groups/slots, booleans, and unrepresented feature bodies). */
export function toggleSpecialOutlinerVisibility(
  runtime: AppRuntime,
  id: NodeId,
  viewportSolids?: readonly OutlinerSolidRef[],
): boolean {
  if (id === SYNTHETIC_IMAGES_FOLDER_ID) {
    runtime.store.dispatch(ensureImagesFolderCommand(runtime.nextId(), { visible: false }));
    return true;
  }
  const doc = runtime.store.getDocument();
  const featBodyId = parseFeatureBodyRowId(id);
  if (featBodyId !== null) {
    toggleFeatureBodyVisibility(runtime, doc, featBodyId);
    return true;
  }
  const paramId = parseParamGroupRowId(id);
  if (paramId !== null) {
    toggleParametricGroupVisibility(runtime, doc, paramId, viewportSolids);
    return true;
  }
  const slotRef = parseParamBodyRowId(id);
  if (slotRef !== null) {
    toggleParametricSlotVisibility(runtime, doc, id, slotRef, viewportSolids);
    return true;
  }
  const boolFeatId = parseBoolGroupRowId(id);
  if (boolFeatId !== null) {
    toggleBooleanComboVisibility(runtime, doc, boolFeatId);
    return true;
  }
  return false;
}
