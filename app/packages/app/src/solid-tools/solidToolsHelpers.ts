import { addNodeCommand, is3DSketch, isFeatureEnabled, removeNodeCommand } from '@3da/core';
import type { BodyNode, Command, FacePlaneSource, NodeId, ProjectDocument } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type {
  SelectOptionItem,
  SolidExtraToolKind,
} from '../../../features/solid-tools-plus/src/solidToolsMath';
import type { BodyMeshView } from '../model/rebuildController';
import { resolveSelectedPartSketchId } from '../model/partSketchInput';
import { resolveSplitFacePick } from '../split/splitSessionHelpers';
import type { AnySolidToolsDraft, SolidExtraFeature } from './solidToolsDraftBuilders';

export {
  buildSolidExtraFeature,
  solidToolDraftFromFeature,
  validateAnySolidToolsDraft,
  type AnySolidToolsDraft,
  type SolidExtraFeature,
} from './solidToolsDraftBuilders';

function isPreviewMeshId(id: string): boolean {
  return id.startsWith('preview-');
}

export function listSolidBodyOptions(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
): readonly SelectOptionItem[] {
  const seen = new Set<string>();
  const out: SelectOptionItem[] = [];
  for (const mesh of meshes) {
    if (isPreviewMeshId(mesh.handleId)) continue;
    const id = mesh.featureId ?? mesh.handleId;
    if (!id || isPreviewMeshId(id) || seen.has(id)) continue;
    seen.add(id);
    const bodyNode = Object.values(doc.nodes).find(
      (n) => n.kind === 'body' && n.sourceFeatureId === id,
    );
    const featName = bodyNode?.name ?? id;
    out.push({ id, label: featName });
  }
  return out;
}

export function listSketchSelectOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const out: SelectOptionItem[] = [];
  for (const id of comp.childIds) {
    const node = doc.nodes[id];
    if (node?.kind === 'sketch') {
      out.push({ id: node.id, label: node.space === '3d' ? `${node.name} (3D)` : node.name });
    }
  }
  return out;
}

export function listUserPlaneOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  return Object.values(doc.nodes)
    .filter(
      (n) => n.kind === 'plane' && n.parentId === doc.activeComponentId && n.source.kind !== 'base',
    )
    .map((n) => ({ id: n.id, label: n.name }));
}

export function listAllDraftPlaneOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  return [
    { id: 'XY', label: 'XY plane' },
    { id: 'XZ', label: 'XZ plane' },
    { id: 'YZ', label: 'YZ plane' },
    ...listUserPlaneOptions(doc),
  ];
}

export function listUserAxisOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  return Object.values(doc.nodes)
    .filter((n) => n.kind === 'axis' && n.parentId === doc.activeComponentId)
    .map((n) => ({ id: n.id, label: n.name }));
}

export function resolvePickedFaceForTool(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
): { readonly bodyId: NodeId; readonly face: FacePlaneSource; readonly faceLabel: string } | null {
  for (const hit of selectedSolids) {
    if (isPreviewMeshId(hit.handleId)) continue;
    const picked = resolveSplitFacePick(doc, lastRebuild, meshes, hit);
    if (picked.status === 'ok') {
      const solid = meshes.find((m) => m.handleId === hit.handleId);
      const bodyId = solid?.featureId ?? solid?.handleId ?? picked.face.featureId;
      if (isPreviewMeshId(bodyId)) continue;
      return { bodyId, face: picked.face, faceLabel: picked.faceLabel };
    }
  }
  return null;
}

function defaultBodyId(
  bodies: readonly SelectOptionItem[],
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
): NodeId {
  for (const sel of selectedSolids) {
    const m = meshes.find((item) => item.handleId === sel.handleId);
    const id = m?.featureId ?? m?.handleId;
    if (id && bodies.some((b) => b.id === id)) return id;
  }
  return bodies[bodies.length - 1]?.id ?? '';
}

function initialSolidExtraDraftPartB(
  kind: 'loft' | 'circular-pattern' | 'mirror-body' | 'direct-edit',
  deps: {
    readonly doc: ProjectDocument;
    readonly sketches: readonly SelectOptionItem[];
    readonly bodyId: NodeId;
    readonly facePick: ReturnType<typeof resolvePickedFaceForTool>;
  },
): AnySolidToolsDraft {
  const { doc, sketches, bodyId, facePick } = deps;
  if (kind === 'loft') {
    const sketchAId = sketches[0]?.id ?? '';
    const sketchBId = sketches[1]?.id ?? '';
    return {
      kind,
      data: {
        sketchAId,
        sketchBId,
        profileSketchIds: [sketchAId, sketchBId],
        ruled: false,
        operation: 'new-body',
        targetBodyIds: bodyId ? [bodyId] : [],
      },
    };
  }
  if (kind === 'circular-pattern') {
    return {
      kind,
      data: {
        bodyId,
        axisKind: 'base',
        baseAxis: 'z',
        axisId: listUserAxisOptions(doc)[0]?.id ?? '',
        count: 4,
        totalAngleDeg: 360,
        result: 'new-bodies',
      },
    };
  }
  if (kind === 'mirror-body') {
    return {
      kind,
      data: {
        bodyId,
        planeKind: 'base',
        basePlane: 'YZ',
        planeId: listUserPlaneOptions(doc)[0]?.id ?? '',
        result: 'new-body',
      },
    };
  }
  return {
    kind: 'direct-edit',
    data: {
      bodyId: facePick?.bodyId ?? bodyId,
      mode: 'push-pull',
      face: facePick?.face ?? null,
      faceLabel: facePick ? facePick.faceLabel : 'Tap a planar face…',
      distanceMm: 5,
      deltaMm: { x: 0, y: 0, z: 5 },
      broken: false,
    },
  };
}

function resolveSweepDefaults(
  doc: ProjectDocument,
  sketches: readonly SelectOptionItem[],
  selectedSketchId: NodeId | null,
): { readonly profileSketchId: string; readonly pathSketchId: string } {
  const firstNon3D = sketches.find((o) => {
    const node = doc.nodes[o.id];
    return node?.kind === 'sketch' && !is3DSketch(node);
  });
  const profileSketchId =
    (selectedSketchId && doc.nodes[selectedSketchId]?.kind === 'sketch'
      ? selectedSketchId
      : null) ??
    firstNon3D?.id ??
    sketches[0]?.id ??
    '';
  const first3D = sketches.find((o) => o.id !== profileSketchId && is3DSketch(doc.nodes[o.id]));
  const pathSketchId = first3D?.id ?? sketches.find((o) => o.id !== profileSketchId)?.id ?? '';
  return { profileSketchId, pathSketchId };
}

export function createInitialSolidToolDraft(deps: {
  readonly kind: SolidExtraToolKind;
  readonly doc: ProjectDocument;
  readonly built: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
}): AnySolidToolsDraft {
  const { kind, doc, built, meshes, selectedSolids } = deps;
  const bodies = listSolidBodyOptions(doc, meshes);
  const bodyId = defaultBodyId(bodies, meshes, selectedSolids);
  const facePick = resolvePickedFaceForTool(doc, built, meshes, selectedSolids);
  const rawSketches = listSketchSelectOptions(doc);
  const selectedSketchId = isFeatureEnabled('partSketchInputs')
    ? resolveSelectedPartSketchId({ doc, selectedSolids })
    : null;
  const sketches = selectedSketchId
    ? [
        ...rawSketches.filter((s) => s.id === selectedSketchId),
        ...rawSketches.filter((s) => s.id !== selectedSketchId),
      ]
    : rawSketches;
  if (kind === 'shell') {
    return {
      kind,
      data: {
        bodyId: facePick?.bodyId ?? bodyId,
        thicknessMm: 2,
        direction: 'inside',
        openFaces: facePick ? [facePick.face] : [],
        faceLabel: facePick ? facePick.faceLabel : 'Closed (or tap face)',
      },
    };
  }
  if (kind === 'draft') {
    return {
      kind,
      data: {
        bodyId: facePick?.bodyId ?? bodyId,
        angleDeg: 5,
        neutralPlane: 'XY',
        pullSign: 1,
        faces: facePick ? [facePick.face] : [],
        faceLabel: facePick ? facePick.faceLabel : 'Side walls (auto)',
      },
    };
  }
  if (kind === 'sweep') {
    const { profileSketchId, pathSketchId } = resolveSweepDefaults(doc, sketches, selectedSketchId);
    return {
      kind,
      data: {
        profileSketchId,
        pathSketchId,
        operation: 'new-body',
        targetBodyIds: bodyId ? [bodyId] : [],
      },
    };
  }
  return initialSolidExtraDraftPartB(kind, { doc, sketches, bodyId, facePick });
}

function makeSolidToolBodyNode(args: {
  readonly id: NodeId;
  readonly name: string;
  readonly parentId: NodeId;
  readonly sourceFeatureId: NodeId;
}): Command {
  const node: BodyNode = {
    id: args.id,
    kind: 'body',
    name: args.name,
    parentId: args.parentId,
    visible: true,
    locked: false,
    sourceFeatureId: args.sourceFeatureId,
  };
  return addNodeCommand(node);
}

/** Syncs Outliner `BodyNode`s for New-body / New-bodies solid tools (`CircularPattern` emits `feat.id.1..N-1`). */
export function buildSolidToolBodyCommands(args: {
  readonly doc: ProjectDocument;
  readonly feat: SolidExtraFeature;
  readonly nextId: () => NodeId;
  readonly isEdit: boolean;
}): readonly Command[] {
  const { doc, feat, nextId, isEdit } = args;
  const desired: { readonly sourceId: NodeId; readonly name: string }[] =
    feat.kind === 'circular-pattern' && feat.result === 'new-bodies'
      ? Array.from({ length: Math.max(0, feat.count - 1) }, (_, idx) => ({
          sourceId: `${feat.id}.${String(idx + 1)}`,
          name: `${feat.name} · ${String(idx + 1)}`,
        }))
      : ((feat.kind === 'sweep' || feat.kind === 'loft') && feat.operation === 'new-body') ||
          (feat.kind === 'mirror-body' && feat.result === 'new-body')
        ? [{ sourceId: feat.id, name: feat.name }]
        : [];
  if (!isEdit) {
    return desired.map((item) =>
      makeSolidToolBodyNode({
        id: nextId(),
        name: item.name,
        parentId: doc.activeComponentId,
        sourceFeatureId: item.sourceId,
      }),
    );
  }
  if (feat.kind !== 'circular-pattern') return [];
  const prefix = `${feat.id}.`;
  const desiredSet = new Set(desired.map((d) => d.sourceId));
  const cmds: Command[] = [];
  const presentSet = new Set<string>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'body' || !node.sourceFeatureId) continue;
    const isPatternNode =
      node.sourceFeatureId === feat.id || node.sourceFeatureId.startsWith(prefix);
    if (!isPatternNode) continue;
    if (desiredSet.has(node.sourceFeatureId)) presentSet.add(node.sourceFeatureId);
    else cmds.push(removeNodeCommand(node.id));
  }
  for (const item of desired) {
    if (!presentSet.has(item.sourceId)) {
      cmds.push(
        makeSolidToolBodyNode({
          id: nextId(),
          name: item.name,
          parentId: doc.activeComponentId,
          sourceFeatureId: item.sourceId,
        }),
      );
    }
  }
  return cmds;
}
