import {
  collectComponentAnd2DSketchIds,
  type ModeId,
  type NodeId,
  type ParametricObjectInstance,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { BottomContextAction, BottomTimelineData, TimelineStripProps } from '@3da/ui';

export type BottomTimelineWiringDeps = {
  readonly doc: ProjectDocument;
  readonly uiMode: ModeId;
  readonly timeline: TimelineStripProps;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly solids: readonly WorldSolidMesh[];
  readonly canHole: boolean;
  readonly canFillet: boolean;
  readonly canSplit: boolean;
  readonly canExtrude: boolean;
  readonly newSketchOpen: boolean;
  readonly outlinerSelectedSketchId?: NodeId | null | undefined;
  readonly onHoleTap?: (() => void) | undefined;
  readonly onFilletTap?: (() => void) | undefined;
  readonly onChamferTap?: (() => void) | undefined;
  readonly onExtrudeTap: () => void;
  readonly onMoveTap?: (() => void) | undefined;
  readonly onSplitTap?: (() => void) | undefined;
  readonly onCreateSketchOnFace?: (() => boolean) | undefined;
  readonly onAddSketch: () => void;
  readonly openSketchById: (sketchId: NodeId) => void;
  readonly onSelectModePart: () => void;
  readonly openParamPanel: (definitionId?: string, instanceId?: NodeId) => void;
  readonly onAnimateInstance?: ((inst: ParametricObjectInstance) => void) | undefined;
  readonly onOpenFeatureMenu?: BottomTimelineData['onOpenFeatureMenu'];
  readonly onOpenParametricMenu?: BottomTimelineData['onOpenParametricMenu'];
  readonly onDeleteFeature?: BottomTimelineData['onDeleteFeature'];
};

function findTargetSketch(
  doc: ProjectDocument,
  preferredId: NodeId | null | undefined,
): { readonly id: NodeId; readonly name: string } | null {
  const sketchIds = collectComponentAnd2DSketchIds(doc);
  if (preferredId && sketchIds.includes(preferredId)) {
    const node = doc.nodes[preferredId];
    if (node?.kind === 'sketch') {
      return { id: node.id, name: node.name };
    }
  }
  const ownedSketches = new Set<NodeId>();
  for (const inst of doc.parametricObjects ?? []) {
    for (const sid of inst.ownedSketchIds) ownedSketches.add(sid);
  }
  for (let i = sketchIds.length - 1; i >= 0; i -= 1) {
    const id = sketchIds[i];
    if (!id || ownedSketches.has(id)) continue;
    const node = doc.nodes[id];
    if (node?.kind === 'sketch') {
      return { id: node.id, name: node.name };
    }
  }
  return null;
}

function findSelectedInstance(
  selectedSolids: readonly ModelSelectionRef[],
  solids: readonly WorldSolidMesh[],
  instances: readonly ParametricObjectInstance[],
): ParametricObjectInstance | undefined {
  const featureByHandle = new Map<string, string | null>();
  for (const solid of solids) {
    featureByHandle.set(solid.handleId, solid.featureId);
  }
  for (const ref of selectedSolids) {
    const featureId = featureByHandle.get(ref.handleId) ?? null;
    const byFeat = instances.find(
      (inst) => featureId !== null && inst.ownedFeatureIds.includes(featureId),
    );
    if (byFeat) return byFeat;
  }
  return undefined;
}

function buildPartContextActions(
  deps: BottomTimelineWiringDeps,
  instances: readonly ParametricObjectInstance[],
): readonly BottomContextAction[] {
  const { selectedSolids } = deps;
  const hasFace = selectedSolids.some((item) => item.kind === 'face');
  if (hasFace) {
    const actions: BottomContextAction[] = [];
    if (deps.canHole && deps.onHoleTap) {
      actions.push({
        id: 'hole-on-face',
        label: '+ Hole on Face',
        shortLabel: '+ Hole',
        tooltip: 'Add Hole on selected face',
        onAction: deps.onHoleTap,
      });
    }
    if (deps.onCreateSketchOnFace) {
      actions.push({
        id: 'sketch-on-face',
        label: 'Sketch on Face',
        shortLabel: 'Sketch Face',
        tooltip: 'Create sketch on selected face',
        onAction: () => {
          deps.onCreateSketchOnFace?.();
        },
      });
    }
    if (actions.length > 0) return actions;
  }
  const hasEdge = selectedSolids.some((item) => item.kind === 'edge');
  if (hasEdge && deps.canFillet) {
    const actions: BottomContextAction[] = [];
    if (deps.onFilletTap) {
      actions.push({ id: 'fillet', label: 'Fillet', onAction: deps.onFilletTap });
    }
    if (deps.onChamferTap) {
      actions.push({ id: 'chamfer', label: 'Chamfer', onAction: deps.onChamferTap });
    }
    if (actions.length > 0) return actions;
  }
  const selectedInst = findSelectedInstance(selectedSolids, deps.solids, instances);
  if (selectedInst) {
    return buildInstanceActions(deps, selectedInst);
  }
  if (selectedSolids.some((item) => item.kind === 'body') && deps.onMoveTap) {
    const actions: BottomContextAction[] = [
      { id: 'move', label: 'Move', tooltip: 'Move selection (G)', onAction: deps.onMoveTap },
    ];
    if (deps.canSplit && deps.onSplitTap) {
      actions.push({ id: 'split', label: 'Split', onAction: deps.onSplitTap });
    }
    return actions;
  }
  if (deps.canExtrude) {
    return [
      { id: 'extrude', label: 'Extrude', tooltip: 'Extrude (E)', onAction: deps.onExtrudeTap },
    ];
  }
  const rugged = instances.find((inst) => inst.definitionId === 'rugged-box');
  if (rugged) {
    return buildInstanceActions(deps, rugged);
  }
  const latestInst = instances[instances.length - 1];
  if (latestInst) {
    return buildInstanceActions(deps, latestInst);
  }
  return [
    {
      id: 'new-sketch',
      label: '+ New Sketch',
      shortLabel: '+ Sketch',
      testId: 'bottom-tab-add',
      active: deps.newSketchOpen,
      onAction: deps.onAddSketch,
    },
  ];
}

function buildInstanceActions(
  deps: BottomTimelineWiringDeps,
  inst: ParametricObjectInstance,
): readonly BottomContextAction[] {
  const actions: BottomContextAction[] = [];
  if (inst.definitionId === 'rugged-box' && deps.onAnimateInstance) {
    actions.push({
      id: 'animate-box',
      label: 'Animate Box',
      shortLabel: 'Animate',
      tooltip: `Preview ${inst.name} animation`,
      onAction: () => {
        deps.onAnimateInstance?.(inst);
      },
    });
  }
  actions.push({
    id: 'edit-param',
    label: 'Edit Params',
    shortLabel: 'Params',
    tooltip: `Edit ${inst.name} parameters`,
    onAction: () => {
      deps.openParamPanel(inst.definitionId, inst.id);
    },
  });
  return actions;
}

function buildContextActions(
  deps: BottomTimelineWiringDeps,
  instances: readonly ParametricObjectInstance[],
): readonly BottomContextAction[] {
  if (deps.uiMode === 'part') {
    return buildPartContextActions(deps, instances);
  }
  if (deps.uiMode === 'sketch') {
    if (deps.doc.activeSketchId === null) {
      const target = findTargetSketch(deps.doc, deps.outlinerSelectedSketchId);
      if (target) {
        return [
          {
            id: 'edit-sketch',
            label: `Edit ${target.name}`,
            shortLabel: 'Edit Sk.',
            tooltip: `Open ${target.name}`,
            onAction: () => {
              deps.openSketchById(target.id);
            },
          },
          {
            id: 'new-sketch',
            label: '+ New Sketch',
            shortLabel: '+ Sketch',
            testId: 'bottom-tab-add',
            active: deps.newSketchOpen,
            onAction: deps.onAddSketch,
          },
        ];
      }
    }
    if (deps.canExtrude) {
      return [
        { id: 'extrude', label: 'Extrude', tooltip: 'Extrude (E)', onAction: deps.onExtrudeTap },
      ];
    }
    return [
      {
        id: 'new-sketch',
        label: '+ New Sketch',
        shortLabel: '+ Sketch',
        testId: 'bottom-tab-add',
        active: deps.newSketchOpen,
        onAction: deps.onAddSketch,
      },
    ];
  }
  return [
    {
      id: 'to-part',
      label: 'Part Mode',
      shortLabel: 'Part',
      tooltip: 'Return to Part mode (Alt+2)',
      onAction: deps.onSelectModePart,
    },
  ];
}

/** Builds the Option A hybrid bottom timeline + contextual actions prop object. */
export function buildBottomTimelineProps(deps: BottomTimelineWiringDeps): BottomTimelineData {
  const instances = (deps.doc.parametricObjects ?? []).filter(
    (inst) => inst.componentId === deps.doc.activeComponentId,
  );
  const noopRollback = (): void => undefined;
  return {
    features: deps.timeline.features,
    parametricObjects: instances,
    rollback: deps.timeline.rollback,
    selectedFeatureId: deps.timeline.selectedFeatureId,
    editingFeatureId: deps.timeline.editingFeatureId,
    featureStatuses: deps.timeline.featureStatuses,
    bodyCount: deps.solids.length,
    contextActions: buildContextActions(deps, instances),
    onSelectFeature: deps.timeline.onSelect,
    onEditFeature: deps.timeline.onEdit,
    onEditParametricObject: (instanceId) => {
      const inst = instances.find((item) => item.id === instanceId);
      deps.openParamPanel(inst?.definitionId, inst?.id);
    },
    onSetRollback: deps.timeline.onSetRollback ?? noopRollback,
    onOpenFeatureMenu: deps.onOpenFeatureMenu,
    onOpenParametricMenu: deps.onOpenParametricMenu,
    onDeleteFeature: deps.onDeleteFeature,
  };
}

/** Adapter extracting BottomTimelineWiringDeps from controller screen state. */
export function buildControllerBottomTimeline(args: {
  readonly doc: ProjectDocument;
  readonly uiMode: ModeId;
  readonly modelTimeline: TimelineStripProps;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly solids: readonly WorldSolidMesh[];
  readonly canHole: boolean;
  readonly canFillet: boolean;
  readonly canSplit: boolean;
  readonly newSketchOpen: boolean;
  readonly outlinerSelectedSketchId?: NodeId | null | undefined;
  readonly onCreateSketchOnFace?: (() => boolean) | undefined;
  readonly openSketchById: (sketchId: NodeId) => void;
  readonly onSelectModePart: () => void;
  readonly openParamPanel: (definitionId?: string, instanceId?: NodeId) => void;
  readonly onAnimateInstance?: ((inst: ParametricObjectInstance) => void) | undefined;
  readonly onOpenFeatureMenu?: BottomTimelineData['onOpenFeatureMenu'];
  readonly onOpenParametricMenu?: BottomTimelineData['onOpenParametricMenu'];
  readonly onDeleteFeature?: BottomTimelineData['onDeleteFeature'];
  readonly screen: {
    readonly timeline?: TimelineStripProps | undefined;
    readonly canExtrude: boolean;
    readonly onHoleTap?: (() => void) | undefined;
    readonly onFilletTap?: (() => void) | undefined;
    readonly onChamferTap?: (() => void) | undefined;
    readonly onExtrudeTap: () => void;
    readonly moveUi?: { readonly onMove: () => void } | undefined;
    readonly onSplitTap?: (() => void) | undefined;
    readonly onAddSketch: () => void;
  };
}): BottomTimelineData {
  return buildBottomTimelineProps({
    doc: args.doc,
    uiMode: args.uiMode,
    timeline: args.screen.timeline ?? args.modelTimeline,
    selectedSolids: args.selectedSolids,
    solids: args.solids,
    canHole: args.canHole,
    canFillet: args.canFillet,
    canSplit: args.canSplit,
    canExtrude: args.screen.canExtrude,
    newSketchOpen: args.newSketchOpen,
    outlinerSelectedSketchId: args.outlinerSelectedSketchId,
    onHoleTap: args.screen.onHoleTap,
    onFilletTap: args.screen.onFilletTap,
    onChamferTap: args.screen.onChamferTap,
    onExtrudeTap: args.screen.onExtrudeTap,
    onMoveTap: args.screen.moveUi?.onMove,
    onSplitTap: args.screen.onSplitTap,
    onCreateSketchOnFace: args.onCreateSketchOnFace,
    onAddSketch: args.screen.onAddSketch,
    openSketchById: args.openSketchById,
    onSelectModePart: args.onSelectModePart,
    openParamPanel: args.openParamPanel,
    onAnimateInstance: args.onAnimateInstance,
    onOpenFeatureMenu: args.onOpenFeatureMenu,
    onOpenParametricMenu: args.onOpenParametricMenu,
    onDeleteFeature: args.onDeleteFeature,
  });
}
