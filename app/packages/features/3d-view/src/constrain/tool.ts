import {
  addSketchConstraintCommand,
  createSessionUndoStack,
  getSketchNode,
  type Command,
  type ParamValue,
  type SketchConstraintKind,
  type SketchNode,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
} from '@3da/core';
import {
  CONSTRAINT_DEFINITIONS,
  buildApplySolveCommands,
  buildConstraintsForSelection,
} from '@3da/sketch';
import { CONSTRAIN_PARAMS } from './params';
import {
  buildConstrainParamValues,
  buildConstrainPreview,
  createInitialConstrainState,
  evaluateConstrainSession,
  selectConstrainKind,
  toggleConstrainPick,
  type ConstrainSessionState,
} from './state';

export const CONSTRAIN_TOOL_ID = '3d-view.constrain';

const VALID_KINDS = new Set<string>(CONSTRAINT_DEFINITIONS.map((d) => d.kind));

function getActiveSketch(ctx: ToolContext): SketchNode | null {
  const doc = ctx.getDocument();
  return doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
}

function buildConstrainApplyCommands(
  ctx: ToolContext,
  state: ConstrainSessionState,
): readonly Command[] {
  const sketch = getActiveSketch(ctx);
  if (!sketch || !state.selectedKind || state.pickedEntityIds.length === 0) {
    return [];
  }
  const constraints = buildConstraintsForSelection(
    sketch,
    state.selectedKind,
    state.pickedEntityIds,
    ctx.nextId,
  );
  if (constraints.length === 0) {
    return [];
  }

  // Guard: never commit a constraint that leaves the sketch over-constrained.
  const evalRes = evaluateConstrainSession(sketch, state, ctx.solver, ctx.getUnits());
  if (evalRes && (!evalRes.ok || evalRes.overConstrained)) {
    return [];
  }

  const commands: Command[] = constraints.map((c) => addSketchConstraintCommand(sketch.id, c));
  if (evalRes?.solveResult.ok) {
    commands.push(...buildApplySolveCommands(sketch, evalRes.solveResult));
  }
  return commands;
}

function createConstrainSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<ConstrainSessionState>(createInitialConstrainState());

  return {
    onInput: (event: ToolEvent) => {
      if (event.kind === 'tap') {
        const hit = ctx.pick(event.position);
        const entityId = hit.entityId;
        if (entityId) {
          sessionUndo.push('Pick geometry for constraint', () =>
            toggleConstrainPick(getActiveSketch(ctx), sessionUndo.getState(), entityId),
          );
        }
      }
    },
    setParam: (key: string, value: ParamValue) => {
      if (key === 'constraintKind' && typeof value === 'string' && VALID_KINDS.has(value)) {
        const kind = value as SketchConstraintKind;
        sessionUndo.push(`Select ${kind} constraint`, () =>
          selectConstrainKind(getActiveSketch(ctx), sessionUndo.getState(), kind),
        );
      }
    },
    getParamValues: () => buildConstrainParamValues(getActiveSketch(ctx), sessionUndo.getState()),
    preview: () => {
      const sketch = getActiveSketch(ctx);
      const state = sessionUndo.getState();
      const evalRes = evaluateConstrainSession(sketch, state, ctx.solver, ctx.getUnits());
      return buildConstrainPreview(state, evalRes);
    },
    apply: () => buildConstrainApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      sessionUndo.reset(createInitialConstrainState());
    },
    canLeave: () =>
      sessionUndo.getState().pickedEntityIds.length > 0 ? 'needs-apply-or-discard' : 'ok',
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the 3d-view.constrain tool definition matching design/3d-view/mockups/3dv-05. */
export function createConstrainTool(): Tool {
  return {
    id: CONSTRAIN_TOOL_ID,
    label: 'Constrain',
    modes: ['sketch'],
    rail: { group: 'right-lower', icon: 'constraint', order: 50 },
    params: CONSTRAIN_PARAMS,
    start: (ctx) => createConstrainSession(ctx),
  };
}
