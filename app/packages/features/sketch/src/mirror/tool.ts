import {
  addSketchConstraintCommand,
  addSketchEntityCommand,
  createSessionUndoStack,
  deleteSketchConstraintCommand,
  removeSketchDimensionCommand,
  removeSketchEntityCommand,
  type Command,
  type ParamValue,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
} from '@3da/core';
import { planSketchMirror, resolveSketchMirrorAxis } from '@3da/sketch';
import { getActiveSketch } from '../shared/helpers';
import { MIRROR_TOOL_DESCRIPTOR } from './manifest';
import type { MirrorSessionState } from './state';
import {
  buildMirrorParamValues,
  buildMirrorPreview,
  createInitialMirrorState,
  hasPendingMirrorWork,
  pickMirrorLineEntity,
  toggleMirrorShapePick,
} from './state';

export { MIRROR_TOOL_ID } from './manifest';

function buildMirrorApplyCommands(ctx: ToolContext, state: MirrorSessionState): readonly Command[] {
  const sketch = getActiveSketch(ctx);
  if (!sketch) return [];
  const axis = resolveSketchMirrorAxis(sketch, state.axisKind, state.mirrorLineId);
  if (!axis) return [];

  const plan = planSketchMirror(
    sketch,
    state.selectedEntityIds,
    axis,
    {
      keepOriginal: state.keepOriginal === 'yes',
      keepSymmetric: state.keepSymmetric === 'yes',
      construction: state.kind === 'construction',
    },
    ctx.nextId,
  );
  if (plan.mirroredSourceIds.length === 0 || plan.addEntities.length === 0) {
    return [];
  }

  const commands: Command[] = [];
  for (const entity of plan.addEntities) {
    commands.push(addSketchEntityCommand(sketch.id, entity));
  }
  for (const constraint of plan.addConstraints) {
    commands.push(addSketchConstraintCommand(sketch.id, constraint));
  }
  for (const constraintId of plan.removeConstraintIds) {
    commands.push(deleteSketchConstraintCommand(sketch.id, constraintId));
  }
  for (const dimId of plan.removeDimensionIds) {
    commands.push(removeSketchDimensionCommand(sketch.id, dimId));
  }
  for (const entityId of plan.removeEntityIds) {
    commands.push(removeSketchEntityCommand(sketch.id, entityId));
  }
  return commands;
}

function applyMirrorParam(
  sessionUndo: ReturnType<typeof createSessionUndoStack<MirrorSessionState>>,
  key: string,
  value: ParamValue,
): void {
  const cur = sessionUndo.getState();
  if (key === 'pickStep' && (value === 'shapes' || value === 'axis') && value !== cur.pickStep) {
    sessionUndo.push('Set mirror pick step', (draft) => {
      draft.pickStep = value;
    });
  } else if (key === 'axisKind' && (value === 'line' || value === 'x' || value === 'y')) {
    if (value !== cur.axisKind) {
      sessionUndo.push('Set mirror axis', (draft) => {
        draft.axisKind = value;
        if (value !== 'line') {
          draft.mirrorLineId = null;
          draft.pickStep = 'shapes';
        } else if (draft.mirrorLineId === null && draft.selectedEntityIds.length > 0) {
          draft.pickStep = 'axis';
        }
      });
    }
  } else if (
    key === 'keepOriginal' &&
    (value === 'yes' || value === 'no') &&
    value !== cur.keepOriginal
  ) {
    sessionUndo.push('Set keep original', (draft) => {
      draft.keepOriginal = value;
    });
  } else if (
    key === 'keepSymmetric' &&
    (value === 'yes' || value === 'no') &&
    value !== cur.keepSymmetric
  ) {
    sessionUndo.push('Set keep symmetric', (draft) => {
      draft.keepSymmetric = value;
    });
  } else if (
    key === 'kind' &&
    (value === 'sketch' || value === 'construction') &&
    value !== cur.kind
  ) {
    sessionUndo.push('Set mirror type', (draft) => {
      draft.kind = value;
    });
  }
}

function createMirrorSession(ctx: ToolContext): ToolSession {
  const initialSketch = getActiveSketch(ctx);
  const preselected = ctx.getSelectedSketchEntityIds?.() ?? [];
  const sessionUndo = createSessionUndoStack<MirrorSessionState>(
    createInitialMirrorState(initialSketch, preselected),
  );

  return {
    onInput: (event: ToolEvent) => {
      if (event.kind !== 'tap') return;
      const sketch = getActiveSketch(ctx);
      const hit = ctx.pick(event.position);
      const entityId = hit.entityId;
      if (!entityId || !sketch) return;
      const cur = sessionUndo.getState();
      if (cur.pickStep === 'axis') {
        if (sketch.entities[entityId]?.kind === 'line') {
          sessionUndo.push('Pick mirror line', () => pickMirrorLineEntity(sketch, cur, entityId));
        }
        return;
      }
      sessionUndo.push('Toggle mirror shape', () => toggleMirrorShapePick(sketch, cur, entityId));
    },
    setParam: (key: string, value: ParamValue) => {
      applyMirrorParam(sessionUndo, key, value);
    },
    getParamValues: () => buildMirrorParamValues(getActiveSketch(ctx), sessionUndo.getState()),
    preview: () => buildMirrorPreview(getActiveSketch(ctx), sessionUndo.getState()),
    apply: () => buildMirrorApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      sessionUndo.reset(createInitialMirrorState(null));
    },
    canLeave: () =>
      hasPendingMirrorWork(getActiveSketch(ctx), sessionUndo.getState())
        ? 'needs-apply-or-discard'
        : 'ok',
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the sketch.mirror tool definition (Modify › Mirror). */
export function createMirrorTool(): Tool {
  return {
    ...MIRROR_TOOL_DESCRIPTOR,
    start: (ctx) => createMirrorSession(ctx),
  };
}
