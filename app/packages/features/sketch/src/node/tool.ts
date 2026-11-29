import {
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createSessionUndoStack,
  type Command,
  type ParamValue,
  type Point2D,
  type SnapResult,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
  type Vec2Mm,
} from '@3da/core';
import { buildPointSnapAutoConstraints } from '@3da/sketch';
import { buildLockedDimension, getActiveSketch, projectAndSnap } from '../shared/helpers';
import { NODE_PARAMS, type NodeTypeOption } from './params';
import {
  applyNodePosition,
  applyTypedNodeCoordinate,
  buildNodeParamValues,
  buildNodePreview,
  createInitialNodeState,
  hasPendingNodeWork,
  type NodeSessionState,
} from './state';

export const NODE_TOOL_ID = 'sketch.node';

function buildNodeApplyCommands(ctx: ToolContext, state: NodeSessionState): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  if (sketchId === null || !state.pointMm) {
    return [];
  }
  const pointId = ctx.nextId();
  const construction = state.nodeType === 'construction';
  const commands: Command[] = [
    addSketchEntityCommand(sketchId, {
      id: pointId,
      kind: 'point',
      xMm: state.pointMm.x,
      yMm: state.pointMm.y,
      construction,
    }),
  ];
  if (state.lockedX) {
    commands.push(
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(ctx.nextId(), 'distance-x', [pointId], state.pointMm.x, {
          x: 0,
          y: -8,
        }),
      ),
    );
  }
  if (state.lockedY) {
    commands.push(
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(ctx.nextId(), 'distance-y', [pointId], state.pointMm.y, {
          x: -12,
          y: 0,
        }),
      ),
    );
  }
  if (!state.lockedX && !state.lockedY && state.snap) {
    commands.push(
      ...buildPointSnapAutoConstraints({
        sketchId,
        sketch: getActiveSketch(ctx),
        pointId,
        snap: state.snap,
        nextId: ctx.nextId,
        allowPointCoincident: true,
      }),
    );
  }
  return commands;
}

function createNodeSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<NodeSessionState>(createInitialNodeState());
  let dragMm: Vec2Mm | null = null;
  let hoverMm: Vec2Mm | null = null;
  let lastSnap: SnapResult | null = null;

  const commitPoint = (point: Point2D, label: string): void => {
    const hit = projectAndSnap(ctx, point);
    if (!hit) {
      return;
    }
    lastSnap = hit.snap;
    sessionUndo.push(label, () => applyNodePosition(sessionUndo.getState(), hit.pointMm, hit.snap));
  };

  return {
    onInput: (event: ToolEvent) => {
      if (event.kind === 'hover') {
        const hit = projectAndSnap(ctx, event.position);
        hoverMm = hit?.pointMm ?? null;
        lastSnap = hit?.snap ?? null;
      } else if (event.kind === 'hoverEnd') {
        hoverMm = null;
        lastSnap = null;
      } else if (event.kind === 'tap') {
        hoverMm = null;
        commitPoint(event.position, 'Place node');
      } else if (event.kind === 'dragStart' || event.kind === 'dragMove') {
        const hit = projectAndSnap(ctx, event.position);
        dragMm = hit?.pointMm ?? null;
        lastSnap = hit?.snap ?? null;
      } else if (event.kind === 'dragEnd') {
        dragMm = null;
        commitPoint(event.position, 'Drop node');
      } else if (event.kind === 'dragCancel') {
        dragMm = null;
        lastSnap = null;
      }
    },
    setParam: (key: string, value: ParamValue) => {
      if ((key === 'x' || key === 'y') && typeof value === 'number' && Number.isFinite(value)) {
        sessionUndo.push(`Set ${key.toUpperCase()}`, () =>
          applyTypedNodeCoordinate(sessionUndo.getState(), key, value),
        );
      } else if (key === 'type' && (value === 'sketch' || value === 'construction')) {
        const nextType: NodeTypeOption = value;
        sessionUndo.push('Set node type', (draft) => {
          draft.nodeType = nextType;
        });
      }
    },
    unlockParam: (key: string) => {
      if (key === 'x' || key === 'y') {
        sessionUndo.push(`Unlock ${key.toUpperCase()}`, (draft) => {
          if (key === 'x') {
            draft.lockedX = false;
          } else {
            draft.lockedY = false;
          }
        });
      }
    },
    getParamValues: () => buildNodeParamValues(sessionUndo.getState()),
    preview: () =>
      buildNodePreview(sessionUndo.getState(), dragMm, hoverMm, lastSnap, ctx.getUnits()),
    apply: () => buildNodeApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      dragMm = null;
      hoverMm = null;
      lastSnap = null;
      sessionUndo.reset(createInitialNodeState());
    },
    canLeave: () => (hasPendingNodeWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok'),
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the sketch.node tool definition. */
export function createNodeTool(): Tool {
  return {
    id: NODE_TOOL_ID,
    label: 'Node',
    modes: ['sketch'],
    rail: { group: 'right-lower', icon: 'node', order: 10 },
    params: NODE_PARAMS,
    start: (ctx) => createNodeSession(ctx),
  };
}
