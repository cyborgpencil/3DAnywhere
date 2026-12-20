import {
  createDummyPointTool,
  createToolManager,
  createToolRegistry,
  getSketchNode,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type PickResult,
  type Point2D,
  type SnapQueryOptions,
  type SnapResult,
  type Vec2Mm,
} from '@3da/core';
import { pickSketchEntity, snapPoint, type SnapSettingsStore } from '@3da/sketch';
import { createIdleNodeController } from '../../features/close-gap/src/index';
import { createFeatureTools } from './manifest';
import type { createReactiveValue } from './runtimeHelpers';
import type { createRuntimeSolverBridge } from './runtimeSolver';
import { CANVAS_PX_PER_MM, getActivePlaneFrame, projectCanvasToSketch } from './sketchProjection';

type CanvasSize = { readonly width: number; readonly height: number };

function createSnapAdapter(
  store: DocumentStore,
  snapSettings: SnapSettingsStore,
  getViewScale: () => number,
): (pointMm: Vec2Mm, snapOptions?: SnapQueryOptions) => SnapResult {
  return (pointMm, snapOptions) => {
    const doc = store.getDocument();
    const activeSketch =
      doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
    return snapPoint({
      pointMm,
      sketch: activeSketch,
      settings: snapSettings.getSettings(),
      viewScalePxPerMm: getViewScale(),
      options: snapOptions,
    });
  };
}

function createPickAdapter(
  store: DocumentStore,
  projectToSketch: (pt: Point2D) => Vec2Mm,
  getViewScale: () => number,
): (point: Point2D) => PickResult {
  return (point) => {
    const doc = store.getDocument();
    const activeSketch =
      doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
    return pickSketchEntity(activeSketch, projectToSketch(point), getViewScale());
  };
}

/** Builds sketch projection, snap/pick adapters, tool manager, and idle node controller. */
export function createRuntimeToolStack(args: {
  readonly store: DocumentStore;
  readonly snapSettings: SnapSettingsStore;
  readonly solverBridge: ReturnType<typeof createRuntimeSolverBridge>;
  readonly canvasSizeState: ReturnType<typeof createReactiveValue<CanvasSize>>;
  readonly idGenRef: { current: IdGenerator };
  readonly includeDummyPointTool: boolean;
  readonly getSelectedSketchEntityIds: () => readonly NodeId[];
}) {
  const { store, snapSettings, solverBridge, canvasSizeState, idGenRef } = args;
  const projectToSketch = (pt: Point2D): Vec2Mm =>
    projectCanvasToSketch(
      pt,
      canvasSizeState.get(),
      store.getCamera(),
      getActivePlaneFrame(store.getDocument()),
    );
  const getViewScale = (): number => CANVAS_PX_PER_MM * store.getCamera().zoom;
  const registry = createToolRegistry([
    ...createFeatureTools(),
    ...(args.includeDummyPointTool ? [createDummyPointTool()] : []),
  ]);
  const snap = createSnapAdapter(store, snapSettings, getViewScale);
  const pick = createPickAdapter(store, projectToSketch, getViewScale);
  const toolManager = createToolManager({
    store,
    registry,
    nextId: () => idGenRef.current(),
    projectToSketch,
    snap,
    pick,
    solver: solverBridge.toolSolverFacade,
    getSelectedSketchEntityIds: args.getSelectedSketchEntityIds,
  });
  const idleNodeController = createIdleNodeController({
    store,
    projectToSketch,
    snap,
    getViewScalePxPerMm: getViewScale,
    solver: solverBridge.solver,
    asyncSolver: solverBridge.asyncSolver,
  });
  return { projectToSketch, registry, toolManager, idleNodeController };
}
