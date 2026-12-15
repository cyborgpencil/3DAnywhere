import type { NodeId, ParametricObjectInstance, ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  parseBoolGroupRowId,
  parseFeatureBodyRowId,
  parseParamBodyRowId,
  parseParamGroupRowId,
  parseSolidBodyRowId,
  resolveBooleanCombos,
  resolveParametricBodySlots,
} from '../../../features/3d-view/src/outliner';
import { findSolidForOutlinerBody, findSolidsForOutlinerRow } from './outlinerSelectionSync';

function resolveParamSlotFeatureId(
  doc: ProjectDocument,
  inst: ParametricObjectInstance,
  slotId: NodeId | null,
  solids: readonly WorldSolidMesh[],
): NodeId | null {
  const slots = resolveParametricBodySlots(doc, inst, solids);
  const slot = slotId !== null ? slots.find((item) => item.slotId === slotId) : slots[0];
  if (!slot) return null;
  const fids = new Set(slot.featureIds);
  const liveSolid = solids.find(
    (s) => s.featureId !== null && (s.featureId === slot.currentFeatureId || fids.has(s.featureId)),
  );
  if (liveSolid?.featureId) return liveSolid.featureId;
  if (slot.currentFeatureId) return slot.currentFeatureId;
  if (slot.bodyNodeId) {
    const bodyNode = doc.nodes[slot.bodyNodeId];
    if (bodyNode?.kind === 'body' && bodyNode.sourceFeatureId) return bodyNode.sourceFeatureId;
  }
  return null;
}

/** Resolves an Outliner row (body, parametric child/group, boolean combo, or solid row) to a Boolean body feature ID. */
export function resolveBooleanPickFeatureId(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  rowId: NodeId,
): NodeId | null {
  const boolFeatId = parseBoolGroupRowId(rowId);
  if (boolFeatId !== null) {
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'component') continue;
      const combo = resolveBooleanCombos(doc, node.id).find((c) => c.featureId === boolFeatId);
      if (combo) return combo.targetFeatureId;
    }
    return null;
  }

  const paramSlot = parseParamBodyRowId(rowId);
  if (paramSlot !== null) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramSlot.instanceId);
    return inst ? resolveParamSlotFeatureId(doc, inst, paramSlot.slotId, solids) : null;
  }

  const paramGroupId = parseParamGroupRowId(rowId);
  if (paramGroupId !== null) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramGroupId);
    if (!inst) return null;
    const slots = resolveParametricBodySlots(doc, inst, solids);
    return slots.length === 1 ? resolveParamSlotFeatureId(doc, inst, null, solids) : null;
  }

  const featBodyId = parseFeatureBodyRowId(rowId);
  if (featBodyId !== null) {
    return findSolidsForOutlinerRow(doc, solids, rowId)[0]?.featureId ?? featBodyId;
  }

  const solidBodyId = parseSolidBodyRowId(rowId);
  if (solidBodyId !== null) {
    return solids.find((s) => s.handleId === solidBodyId)?.featureId ?? null;
  }

  const node = doc.nodes[rowId];
  if (node?.kind === 'body') {
    return findSolidForOutlinerBody(doc, solids, rowId)?.featureId ?? node.sourceFeatureId ?? null;
  }
  return null;
}
