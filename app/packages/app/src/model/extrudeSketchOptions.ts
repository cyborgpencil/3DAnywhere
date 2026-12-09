import { isFeatureEnabled, type Feature, type NodeId, type ProjectDocument } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import {
  buildProfileRegions,
  detectOpenChainPaths,
  detectSketchEdgePaths,
  detectSketchProfiles,
  type ProfileRegion,
} from '@3da/sketch';
import type { ExtrudePickedChip, ExtrudeSelectionFilterKind, ExtrudeSketchOption } from '@3da/ui';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import { ALL_VISIBLE_SKETCHES_ID, type ExtrudeDraft } from '../../../features/extrude/src/index';
import type { OpenCurvePickItem } from './extrudeRegionPick';
import type { useExtrudeSession } from './useExtrudeSession';
import type { useModelSubscriptions } from './useModelSubscriptions';

/** Lists active-component sketches that contain at least one closed profile or open curve. */
export function listExtrudableSketchOptions(doc: ProjectDocument): ExtrudeSketchOption[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const includeHidden = isFeatureEnabled('partSketchInputs');
  const options: ExtrudeSketchOption[] = [];
  for (const id of comp.childIds) {
    const node = doc.nodes[id];
    if (node?.kind !== 'sketch') continue;
    const shown = isNodeShown(doc, node.id);
    if (!includeHidden && !shown) continue;
    const hasClosed = detectSketchProfiles(node).profiles.length > 0;
    const hasOpen = detectOpenChainPaths(node).length > 0;
    if (hasClosed || hasOpen) {
      options.push({ id: node.id, label: shown ? node.name : `${node.name} (hidden)` });
    }
  }
  return options;
}

/** Collects pickable open-chain curves and closed-loop edges for a sketch. */
export function buildOpenCurveItems(
  sketch: Parameters<typeof detectSketchEdgePaths>[0],
): OpenCurvePickItem[] {
  let openIdx = 0;
  let edgeIdx = 0;
  return detectSketchEdgePaths(sketch).map((chain) => {
    const label = chain.id.startsWith('curve:')
      ? `Curve ${String((openIdx += 1))}`
      : `Edge ${String((edgeIdx += 1))}`;
    return { id: chain.id, label, pointsMm: chain.pointsMm };
  });
}

function bodyLabelMap(doc: ProjectDocument, features: readonly Feature[]): Map<NodeId, string> {
  const map = new Map<NodeId, string>();
  for (const feature of features) map.set(feature.id, feature.name);
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId) map.set(node.sourceFeatureId, node.name);
  }
  return map;
}

export function buildExtrudePickedDisplay(args: {
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly draft: ExtrudeDraft;
  readonly regions: readonly ProfileRegion[];
  readonly pickedRegionIds: readonly NodeId[];
  readonly curves: readonly OpenCurvePickItem[];
  readonly selectedSolids: readonly ModelSelectionRef[];
}): {
  readonly summary: string | undefined;
  readonly chips: readonly ExtrudePickedChip[] | undefined;
} {
  const { doc, features, draft, regions, pickedRegionIds, curves, selectedSolids } = args;
  const filter = draft.pickFilter ?? 'profiles';
  if (draft.svgFileName || draft.ghostPick || draft.allVisibleSketches) {
    return { summary: undefined, chips: undefined };
  }
  if (filter === 'curves') {
    const activeIds =
      draft.curveIds !== undefined ? draft.curveIds : curves.map((curve) => curve.id);
    const labelById = new Map(curves.map((curve) => [curve.id, curve.label]));
    return {
      summary: `${String(activeIds.length)} of ${String(curves.length)} curves selected`,
      chips: activeIds.map((id) => ({ id, label: labelById.get(id) ?? id })),
    };
  }
  if (filter === 'bodies') {
    const labels = bodyLabelMap(doc, features);
    return {
      summary: `${String(draft.targetBodyIds.length)} selected`,
      chips: draft.targetBodyIds.map((id) => ({ id, label: labels.get(id) ?? id })),
    };
  }
  if (filter === 'faces') {
    const faceHits = selectedSolids.filter((item) => item.kind === 'face');
    return {
      summary: `${String(faceHits.length)} face selected`,
      chips: faceHits.map((face, idx) => ({
        id: `${face.handleId}:${String(face.faceId ?? idx)}`,
        label: `Face ${String(idx + 1)}`,
      })),
    };
  }
  if (draft.regionMode !== 'pick') return { summary: undefined, chips: undefined };
  const regionLabels = new Map<NodeId, string>();
  regions.forEach((region, idx) => {
    const suffix = region.depth % 2 === 1 ? ' (hole)' : '';
    regionLabels.set(region.outer.id, `Profile ${String(idx + 1)}${suffix}`);
  });
  return {
    summary: `${String(pickedRegionIds.length)} of ${String(regions.length)} selected`,
    chips: pickedRegionIds.map((id) => ({ id, label: regionLabels.get(id) ?? id })),
  };
}

export function buildSketchSwitchCallback(
  s: ReturnType<typeof useModelSubscriptions>,
  extrude: ReturnType<typeof useExtrudeSession>,
  setHoveredRegionId: (id: NodeId | null) => void,
  draft: ExtrudeDraft,
) {
  const baseOptions =
    extrude.editingFeatureId === null && !draft.svgFileName
      ? listExtrudableSketchOptions(s.doc)
      : undefined;
  const visibleIds = (baseOptions ?? [])
    .filter((opt) => isNodeShown(s.doc, opt.id))
    .map((opt) => opt.id);
  const sketchOptions =
    baseOptions && visibleIds.length >= 2
      ? [
          {
            id: ALL_VISIBLE_SKETCHES_ID,
            label: `All visible sketches (${String(visibleIds.length)})`,
          },
          ...baseOptions,
        ]
      : baseOptions;
  const onSelectSketch =
    sketchOptions && sketchOptions.length > 0
      ? (sketchId: string) => {
          setHoveredRegionId(null);
          if (sketchId === ALL_VISIBLE_SKETCHES_ID && visibleIds[0]) {
            extrude.updateDraft({
              allVisibleSketches: true,
              sketchId: visibleIds[0],
              regionMode: 'all',
              profileIds: undefined,
              curveIds: undefined,
              pickFilter: 'profiles',
              ghostPick: false,
            });
            return;
          }
          const nextNode = s.doc.nodes[sketchId];
          const nextProfiles =
            nextNode?.kind === 'sketch'
              ? buildProfileRegions(detectSketchProfiles(nextNode).profiles)
              : [];
          extrude.updateDraft({
            allVisibleSketches: false,
            sketchId,
            regionMode: nextProfiles.length > 0 ? 'all' : undefined,
            profileIds: nextProfiles.length > 0 ? nextProfiles.map((r) => r.outer.id) : undefined,
            curveIds: undefined,
            pickFilter: nextProfiles.length > 0 ? 'profiles' : 'curves',
            ghostPick: false,
          });
        }
      : undefined;
  return { sketchOptions, onSelectSketch };
}

export function buildRemoveChipCallback(args: {
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly draft: ExtrudeDraft;
  readonly pickFilter: ExtrudeSelectionFilterKind;
  readonly activeCurveIds: readonly NodeId[];
  readonly pickedIds: readonly NodeId[];
}) {
  const { s, extrude, draft, pickFilter, activeCurveIds, pickedIds } = args;
  return (id: string): void => {
    if (pickFilter === 'curves')
      extrude.updateDraft({ curveIds: activeCurveIds.filter((c) => c !== id) });
    else if (pickFilter === 'bodies')
      extrude.updateDraft({ targetBodyIds: draft.targetBodyIds.filter((b) => b !== id) });
    else if (pickFilter === 'faces') {
      s.setSelectedSolids((cur) =>
        cur.filter((item, idx) => `${item.handleId}:${String(item.faceId ?? idx)}` !== id),
      );
    } else extrude.updateDraft({ profileIds: pickedIds.filter((p) => p !== id) });
  };
}
