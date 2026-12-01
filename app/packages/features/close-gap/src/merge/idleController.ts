import {
  getSketchNode,
  type DocumentStore,
  type NodeId,
  type Point2D,
  type SketchNode,
  type SnapQueryOptions,
  type SnapResult,
  type ToolEvent,
  type Unsubscribe,
  type Vec2Mm,
} from '@3da/core';
import {
  buildProfileRegions,
  collectIncidentDimensionsForPoint,
  detectSketchProfiles,
  distanceMm,
  findPartnerOpenEnds,
  findProfileRegionAtPoint,
} from '@3da/sketch';
import { buildMergeOpenEndsCommands, buildMoveNodeCommands } from './commands';

export const DEFAULT_PICK_RADIUS_PX = 14;

export type IdleNodeDragState = {
  readonly pointId: NodeId;
  readonly currentMm: Vec2Mm;
  readonly snap: SnapResult;
  readonly willUnlockDimensionIds: readonly NodeId[];
};

export type IdleNodeOutcome = {
  readonly kind: 'moved' | 'merged';
  readonly closedShape: boolean;
  readonly unlockedDimensionIds: readonly NodeId[];
  readonly toast: string;
};

export type IdleNodeSnapshot = {
  readonly selectedPointId: NodeId | null;
  readonly hoveredPointId: NodeId | null;
  readonly hoveredProfileId: string | null;
  readonly dragState: IdleNodeDragState | null;
  readonly lastOutcome: IdleNodeOutcome | null;
};

export type IdleNodeControllerOptions = {
  readonly store: DocumentStore;
  readonly projectToSketch: (point: Point2D) => Vec2Mm | null;
  readonly snap: (pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult;
  readonly getViewScalePxPerMm: () => number;
  readonly pickRadiusPx?: number | undefined;
};

export type IdleNodeController = {
  readonly handleInput: (event: ToolEvent) => void;
  readonly canDragSelectionAt: (screenPoint: Point2D) => boolean;
  readonly clearSelection: () => void;
  readonly getSnapshot: () => IdleNodeSnapshot;
  readonly subscribe: (listener: () => void) => Unsubscribe;
};

/** Picks the nearest sketch point within pickRadiusPx in sketch space. */
export function pickSketchPoint(
  sketch: SketchNode,
  pointMm: Vec2Mm,
  viewScalePxPerMm: number,
  pickRadiusPx = DEFAULT_PICK_RADIUS_PX,
): NodeId | null {
  const maxDistMm = pickRadiusPx / Math.max(viewScalePxPerMm, 1e-6);
  let bestId: NodeId | null = null;
  let bestDist = maxDistMm;
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'point') {
      continue;
    }
    const dist = distanceMm(pointMm, { x: entity.xMm, y: entity.yMm });
    if (dist <= bestDist) {
      bestDist = dist;
      bestId = entity.id;
    }
  }
  return bestId;
}

function activeSketchFromStore(store: DocumentStore): SketchNode | null {
  const doc = store.getDocument();
  if (doc.activeSketchId === null) {
    return null;
  }
  return getSketchNode(doc, doc.activeSketchId) ?? null;
}

function buildIdleSnap(
  sketch: SketchNode,
  pointId: NodeId,
  targetMm: Vec2Mm,
  snapFn: (pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult,
): SnapResult {
  const partners = findPartnerOpenEnds(sketch, pointId);
  const closingTargetIds = partners.length > 0 ? new Set(partners) : undefined;
  return snapFn(targetMm, {
    excludeEntityIds: [pointId],
    closingTargetIds,
    closingBadge: closingTargetIds ? 'Snap · node · closes' : undefined,
  });
}

function lockedIncidentIds(sketch: SketchNode, pointId: NodeId): readonly NodeId[] {
  return collectIncidentDimensionsForPoint(sketch, pointId)
    .filter((d) => d.locked)
    .map((d) => d.id);
}

type DragToolEvent = Extract<ToolEvent, { readonly kind: 'dragStart' | 'dragMove' | 'dragEnd' }>;

function commitIdleDragEnd(
  options: IdleNodeControllerOptions,
  snapshot: IdleNodeSnapshot,
  event: DragToolEvent,
): IdleNodeSnapshot {
  const drag = snapshot.dragState;
  const sketch = activeSketchFromStore(options.store);
  if (!drag || !sketch) {
    return { ...snapshot, dragState: null };
  }
  const ptMm = options.projectToSketch(event.position);
  const snap = ptMm ? buildIdleSnap(sketch, drag.pointId, ptMm, options.snap) : drag.snap;

  if (snap.kind === 'point' && snap.targetId && snap.closesLoop) {
    const result = buildMergeOpenEndsCommands(sketch, drag.pointId, snap.targetId);
    options.store.dispatchBatch('Close shape', result.commands);
    const updatedSketch = activeSketchFromStore(options.store);
    const closedShape = updatedSketch
      ? detectSketchProfiles(updatedSketch).profiles.length > 0
      : true;
    return {
      selectedPointId: null,
      hoveredPointId: null,
      hoveredProfileId: null,
      dragState: null,
      lastOutcome: {
        kind: 'merged',
        closedShape,
        unlockedDimensionIds: result.unlockedDimensionIds,
        toast: 'Shape closed · the nodes merged',
      },
    };
  }

  const result = buildMoveNodeCommands(sketch, drag.pointId, snap.positionMm);
  options.store.dispatchBatch('Move node', result.commands);
  return {
    selectedPointId: drag.pointId,
    hoveredPointId: null,
    hoveredProfileId: null,
    dragState: null,
    lastOutcome: {
      kind: 'moved',
      closedShape: false,
      unlockedDimensionIds: result.unlockedDimensionIds,
      toast:
        result.unlockedDimensionIds.length > 0
          ? 'Node moved · locked segment unlocked'
          : 'Node moved',
    },
  };
}

function handleIdleDrag(
  event: DragToolEvent,
  options: IdleNodeControllerOptions,
  getSnapshot: () => IdleNodeSnapshot,
  publish: (next: IdleNodeSnapshot) => void,
  pickAtScreen: (pt: Point2D) => NodeId | null,
): void {
  const snapshot = getSnapshot();
  const sketch = activeSketchFromStore(options.store);
  if (!sketch || snapshot.selectedPointId === null) {
    return;
  }
  if (event.kind === 'dragStart' && pickAtScreen(event.start) !== snapshot.selectedPointId) {
    return;
  }
  if (event.kind === 'dragMove' && !snapshot.dragState) {
    return;
  }
  const ptMm = options.projectToSketch(event.position);
  if (!ptMm) {
    return;
  }
  const pointId = snapshot.selectedPointId;
  const snap = buildIdleSnap(sketch, pointId, ptMm, options.snap);
  publish({
    ...snapshot,
    dragState: {
      pointId,
      currentMm: snap.positionMm,
      snap,
      willUnlockDimensionIds: lockedIncidentIds(sketch, pointId),
    },
  });
}

function handleIdleInputEvent(
  event: ToolEvent,
  options: IdleNodeControllerOptions,
  getSnapshot: () => IdleNodeSnapshot,
  publish: (next: IdleNodeSnapshot) => void,
  pickAtScreen: (pt: Point2D) => NodeId | null,
  pickProfileAtScreen: (pt: Point2D) => string | null,
): void {
  const snapshot = getSnapshot();
  if (event.kind === 'hover') {
    const hoveredPointId = pickAtScreen(event.position);
    const hoveredProfileId = hoveredPointId === null ? pickProfileAtScreen(event.position) : null;
    if (
      hoveredPointId !== snapshot.hoveredPointId ||
      hoveredProfileId !== snapshot.hoveredProfileId
    ) {
      publish({ ...snapshot, hoveredPointId, hoveredProfileId });
    }
  } else if (event.kind === 'hoverEnd') {
    if (snapshot.hoveredPointId !== null || snapshot.hoveredProfileId !== null) {
      publish({ ...snapshot, hoveredPointId: null, hoveredProfileId: null });
    }
  } else if (event.kind === 'tap') {
    publish({ ...snapshot, selectedPointId: pickAtScreen(event.position), dragState: null });
  } else if (event.kind === 'dragStart' || event.kind === 'dragMove') {
    handleIdleDrag(event, options, getSnapshot, publish, pickAtScreen);
  } else if (event.kind === 'dragEnd') {
    publish(commitIdleDragEnd(options, snapshot, event));
  } else if (event.kind === 'dragCancel' && snapshot.dragState !== null) {
    publish({ ...snapshot, dragState: null });
  }
}

/** Manages idle-mode sketch node tap selection, drag-to-move, and Option A close-gap merge. */
export function createIdleNodeController(options: IdleNodeControllerOptions): IdleNodeController {
  const pickRadiusPx = options.pickRadiusPx ?? DEFAULT_PICK_RADIUS_PX;
  const listeners = new Set<() => void>();
  let snapshot: IdleNodeSnapshot = {
    selectedPointId: null,
    hoveredPointId: null,
    hoveredProfileId: null,
    dragState: null,
    lastOutcome: null,
  };

  const publish = (next: IdleNodeSnapshot): void => {
    snapshot = next;
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const pickAtScreen = (screenPoint: Point2D): NodeId | null => {
    const sketch = activeSketchFromStore(options.store);
    const ptMm = options.projectToSketch(screenPoint);
    if (!sketch || !ptMm) {
      return null;
    }
    return pickSketchPoint(sketch, ptMm, options.getViewScalePxPerMm(), pickRadiusPx);
  };

  const pickProfileAtScreen = (screenPoint: Point2D): string | null => {
    const sketch = activeSketchFromStore(options.store);
    const ptMm = options.projectToSketch(screenPoint);
    if (!sketch || !ptMm) {
      return null;
    }
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    return findProfileRegionAtPoint(ptMm, regions)?.outer.id ?? null;
  };

  return {
    canDragSelectionAt: (screenPoint) =>
      snapshot.selectedPointId !== null && pickAtScreen(screenPoint) === snapshot.selectedPointId,
    clearSelection: () => {
      if (
        snapshot.selectedPointId !== null ||
        snapshot.hoveredPointId !== null ||
        snapshot.hoveredProfileId !== null ||
        snapshot.dragState !== null
      ) {
        publish({
          ...snapshot,
          selectedPointId: null,
          hoveredPointId: null,
          hoveredProfileId: null,
          dragState: null,
        });
      }
    },
    handleInput: (event) => {
      handleIdleInputEvent(
        event,
        options,
        () => snapshot,
        publish,
        pickAtScreen,
        pickProfileAtScreen,
      );
    },
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
