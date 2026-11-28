import { addSketchEntityCommand } from '../commands/sketchCommands';
import type { Command } from '../commands/types';
import type { Vec2Mm } from '../document/types';
import { createSessionUndoStack } from '../store/sessionUndo';
import type { Point2D, ToolEvent } from './events';
import type { PreviewGeometry, PreviewPoint, Tool, ToolContext, ToolSession } from './types';

export const DUMMY_POINT_TOOL_ID = 'test.point-placer';

type DummySessionState = {
  readonly points: readonly Vec2Mm[];
};

function projectAndSnap(ctx: ToolContext, point: Point2D): Vec2Mm | null {
  const projected = ctx.projectToSketch(point);
  if (!projected) {
    return null;
  }
  return ctx.snap(projected).positionMm;
}

function buildDummyPreview(
  points: readonly Vec2Mm[],
  dragPoint: Vec2Mm | null,
  hoverPoint: Vec2Mm | null,
): PreviewGeometry | null {
  const previewPoints: PreviewPoint[] = points.map((positionMm, index) => ({
    id: `point-${String(index)}`,
    positionMm,
    style: 'active',
  }));
  if (dragPoint) {
    previewPoints.push({ id: 'drag-preview', positionMm: dragPoint, style: 'snap' });
  } else if (hoverPoint) {
    previewPoints.push({ id: 'hover-preview', positionMm: hoverPoint, style: 'hover' });
  }
  if (previewPoints.length === 0) {
    return null;
  }
  return {
    points: previewPoints,
    segments: [],
    label: `Points: ${String(points.length)}`,
  };
}

function createDummySession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<DummySessionState>({ points: [] });
  let dragPoint: Vec2Mm | null = null;
  let hoverPoint: Vec2Mm | null = null;

  const commitPoint = (point: Point2D, label: string): void => {
    const snapped = projectAndSnap(ctx, point);
    if (!snapped) {
      return;
    }
    sessionUndo.push(label, (draft) => {
      draft.points.push(snapped);
    });
  };

  return {
    onInput: (event: ToolEvent) => {
      switch (event.kind) {
        case 'hover':
          hoverPoint = projectAndSnap(ctx, event.position);
          break;
        case 'hoverEnd':
          hoverPoint = null;
          break;
        case 'tap':
          hoverPoint = null;
          commitPoint(event.position, 'Place point');
          break;
        case 'dragStart':
        case 'dragMove':
          dragPoint = projectAndSnap(ctx, event.position);
          break;
        case 'dragEnd':
          dragPoint = null;
          commitPoint(event.position, 'Place dragged point');
          break;
        case 'dragCancel':
          dragPoint = null;
          break;
        case 'doubleTap':
        case 'longPress':
          break;
      }
    },
    preview: () => buildDummyPreview(sessionUndo.getState().points, dragPoint, hoverPoint),
    apply: (): readonly Command[] => {
      const sketchId = ctx.getDocument().activeSketchId;
      if (sketchId === null) {
        return [];
      }
      return sessionUndo.getState().points.map((pt) =>
        addSketchEntityCommand(sketchId, {
          id: ctx.nextId(),
          kind: 'point',
          xMm: pt.x,
          yMm: pt.y,
          construction: false,
        }),
      );
    },
    cancel: () => {
      dragPoint = null;
      hoverPoint = null;
      sessionUndo.reset({ points: [] });
    },
    canLeave: () => (sessionUndo.getState().points.length > 0 ? 'needs-apply-or-discard' : 'ok'),
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Test-only point-placing tool used by the step-0 input parity harness. */
export function createDummyPointTool(): Tool {
  return {
    id: DUMMY_POINT_TOOL_ID,
    label: 'Point Placer (Test)',
    modes: ['sketch'],
    rail: { group: 'hidden', icon: 'node', order: 999 },
    params: [],
    start: (ctx) => createDummySession(ctx),
  };
}
