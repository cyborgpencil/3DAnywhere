import {
  addSketchDimensionCommand,
  createSessionUndoStack,
  getSketchNode,
  setDisplayUnitCommand,
  updateSketchDimensionCommand,
  type Command,
  type ParamValue,
  type SketchNode,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
} from '@3da/core';
import { applySolveResultToSketch, buildApplySolveCommands } from '@3da/sketch';
import { DIMENSION_PARAMS, type ArcShowOption, type DimensionTypeOption } from './params';
import {
  applyDimensionPick,
  buildCandidateDimensions,
  buildDimensionParamValues,
  buildDimensionPreview,
  createInitialDimensionState,
  evaluateDimensionSession,
  resolveDimensionTarget,
  type DimensionSessionState,
} from './state';

export const DIMENSION_TOOL_ID = 'dimensions.dimension';

function getActiveSketch(ctx: ToolContext): SketchNode | null {
  const doc = ctx.getDocument();
  return doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
}

function buildDimensionApplyCommands(
  ctx: ToolContext,
  state: DimensionSessionState,
): readonly Command[] {
  const sketch = getActiveSketch(ctx);
  if (!sketch) return [];
  const units = ctx.getUnits();
  const evalResult = evaluateDimensionSession(sketch, state, ctx.solver, units);
  const isOver = Boolean(evalResult?.overConstrained && state.swapConflictDimId === null);
  const dims = buildCandidateDimensions(sketch, state, ctx.nextId, isOver);
  if (dims.length === 0) return [];

  const commands: Command[] = [];
  if (state.swapConflictDimId && sketch.dimensions[state.swapConflictDimId]) {
    commands.push(
      updateSketchDimensionCommand(sketch.id, state.swapConflictDimId, { locked: false }),
    );
  }
  for (const dim of dims) {
    commands.push(addSketchDimensionCommand(sketch.id, dim));
  }

  // Solve & apply updated point/circle positions when adding a driving dimension.
  if (!isOver && state.dimType === 'driving' && ctx.solver?.solveInput) {
    const nextDims = { ...sketch.dimensions };
    if (state.swapConflictDimId && nextDims[state.swapConflictDimId]) {
      const existing = nextDims[state.swapConflictDimId];
      if (existing) {
        nextDims[state.swapConflictDimId] = { ...existing, locked: false };
      }
    }
    for (const dim of dims) {
      nextDims[dim.id] = dim;
    }
    const trialSketch: SketchNode = { ...sketch, dimensions: nextDims };
    const solved = ctx.solver.solveInput(trialSketch);
    if (solved.ok) {
      const skipIds = new Set(dims.map((d) => d.id));
      commands.push(...buildApplySolveCommands(trialSketch, solved, skipIds));
      // Sync newly unlocked swapped dimension if geometry shifted.
      if (state.swapConflictDimId) {
        const updatedPreview = applySolveResultToSketch(trialSketch, solved);
        const swapped = updatedPreview.dimensions[state.swapConflictDimId];
        const orig = sketch.dimensions[state.swapConflictDimId];
        if (swapped && orig && Math.abs(swapped.value - orig.value) > 1e-4) {
          commands.push(
            updateSketchDimensionCommand(sketch.id, state.swapConflictDimId, {
              value: swapped.value,
            }),
          );
        }
      }
    }
  }
  return commands;
}

function handleDimensionInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<DimensionSessionState>>,
  setDragLabelMm: (pos: { readonly x: number; readonly y: number } | null) => void,
): void {
  const sketch = getActiveSketch(ctx);
  const state = sessionUndo.getState();

  if (event.kind === 'tap') {
    setDragLabelMm(null);
    const hit = ctx.pick(event.position);
    const hitEntityId = hit.entityId;
    if (hitEntityId) {
      sessionUndo.push('Pick geometry for dimension', () =>
        applyDimensionPick(sketch, sessionUndo.getState(), hitEntityId),
      );
      return;
    }
    const target = resolveDimensionTarget(sketch, state.pick1Id, state.pick2Id);
    const ptMm = ctx.projectToSketch(event.position);
    if (target && ptMm) {
      sessionUndo.push('Place dimension label', (draft) => {
        draft.labelOffsetMm = ptMm;
        draft.labelPlaced = true;
      });
    }
  } else if (event.kind === 'dragStart') {
    const hit = ctx.pick(event.position);
    const hitEntityId = hit.entityId;
    if (hitEntityId && !resolveDimensionTarget(sketch, state.pick1Id, state.pick2Id)) {
      sessionUndo.push('Pick geometry for dimension', () =>
        applyDimensionPick(sketch, sessionUndo.getState(), hitEntityId),
      );
    }
    const ptMm = ctx.projectToSketch(event.position);
    if (ptMm) setDragLabelMm(ptMm);
  } else if (event.kind === 'dragMove') {
    const ptMm = ctx.projectToSketch(event.position);
    if (
      ptMm &&
      resolveDimensionTarget(sketch, sessionUndo.getState().pick1Id, sessionUndo.getState().pick2Id)
    ) {
      setDragLabelMm(ptMm);
    }
  } else if (event.kind === 'dragEnd') {
    const ptMm = ctx.projectToSketch(event.position);
    setDragLabelMm(null);
    const curr = sessionUndo.getState();
    if (ptMm && resolveDimensionTarget(sketch, curr.pick1Id, curr.pick2Id)) {
      sessionUndo.push('Place dimension label', (draft) => {
        draft.labelOffsetMm = ptMm;
        draft.labelPlaced = true;
      });
    }
  } else if (event.kind === 'dragCancel') {
    setDragLabelMm(null);
  }
}

function applyDimensionParam(
  ctx: ToolContext,
  sessionUndo: ReturnType<typeof createSessionUndoStack<DimensionSessionState>>,
  key: string,
  value: ParamValue,
): void {
  if ((key === 'value' || key === 'radius') && typeof value === 'number' && value > 0) {
    sessionUndo.push('Set dimension value', (draft) => {
      draft.typedValueMm = value;
      draft.dimType = 'driving';
    });
  } else if (key === 'sweep' && typeof value === 'number' && value > 0 && value < 360) {
    sessionUndo.push('Set arc sweep', (draft) => {
      draft.typedSweepDeg = value;
      draft.dimType = 'driving';
    });
  } else if (key === 'arcShow' && (value === 'both' || value === 'radius' || value === 'angle')) {
    const nextShow: ArcShowOption = value;
    sessionUndo.push('Set arc dimension display', (draft) => {
      draft.arcShow = nextShow;
    });
  } else if (key === 'dimType' && (value === 'driving' || value === 'reference')) {
    const nextType: DimensionTypeOption = value;
    sessionUndo.push('Set dimension type', (draft) => {
      draft.dimType = nextType;
      draft.swapConflictDimId = null;
      if (nextType === 'reference') {
        draft.typedValueMm = null;
        draft.typedSweepDeg = null;
      }
    });
  } else if (key === 'precision' && typeof value === 'number' && value > 0 && value <= 1) {
    ctx.emit(setDisplayUnitCommand(ctx.getUnits().displayUnit, value));
  } else if (key === 'swapOverConstraint' && typeof value === 'string' && value.length > 0) {
    sessionUndo.push('Swap driving dimension', (draft) => {
      draft.swapConflictDimId = value;
      draft.dimType = 'driving';
    });
  }
}

function createDimensionSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<DimensionSessionState>(createInitialDimensionState());
  let dragLabelMm: { readonly x: number; readonly y: number } | null = null;

  const effectiveState = (): DimensionSessionState => {
    const base = sessionUndo.getState();
    return dragLabelMm ? { ...base, labelOffsetMm: dragLabelMm } : base;
  };

  return {
    onInput: (event: ToolEvent) => {
      handleDimensionInput(ctx, event, sessionUndo, (pos) => {
        dragLabelMm = pos;
      });
    },
    setParam: (key, value) => {
      applyDimensionParam(ctx, sessionUndo, key, value);
    },
    getParamValues: () =>
      buildDimensionParamValues(getActiveSketch(ctx), effectiveState(), ctx.getUnits()),
    preview: () => {
      const sketch = getActiveSketch(ctx);
      const st = effectiveState();
      const evalRes = evaluateDimensionSession(sketch, st, ctx.solver, ctx.getUnits());
      return buildDimensionPreview(sketch, st, evalRes, ctx.getUnits());
    },
    apply: () => buildDimensionApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      dragLabelMm = null;
      sessionUndo.reset(createInitialDimensionState());
    },
    canLeave: () => (sessionUndo.getState().pick1Id !== null ? 'needs-apply-or-discard' : 'ok'),
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the dimensions.dimension tool definition (shortcut D). */
export function createDimensionTool(): Tool {
  return {
    id: DIMENSION_TOOL_ID,
    label: 'Dimension',
    modes: ['sketch'],
    rail: { group: 'right-lower', icon: 'dim', order: 40 },
    params: DIMENSION_PARAMS,
    start: (ctx) => createDimensionSession(ctx),
  };
}
