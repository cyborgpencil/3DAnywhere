import type { Command } from '../commands/types';
import { createId, type IdGenerator, type NodeId } from '../document/ids';
import type { Vec2Mm } from '../document/types';
import type { Unsubscribe } from '../events/emitter';
import type { DocumentStore, RedoResult, UndoResult } from '../store/documentStore';
import type { Point2D, ToolEvent } from './events';
import type { ToolRegistry } from './registry';
import type {
  ParamFieldState,
  ParamValue,
  PickResult,
  PreviewGeometry,
  SnapQueryOptions,
  SnapResult,
  Tool,
  ToolContext,
  ToolLeaveState,
  ToolSession,
  ToolSolverFacade,
} from './types';

export type LeaveToolForce = 'apply' | 'discard';

export type ActivateToolOptions = {
  readonly force?: LeaveToolForce | undefined;
};

export type ActivateToolResult =
  | { readonly status: 'activated'; readonly toolId: string }
  | { readonly status: 'needs-apply-or-discard'; readonly activeToolId: string };

export type DeactivateToolResult =
  | { readonly status: 'deactivated' }
  | { readonly status: 'needs-apply-or-discard'; readonly activeToolId: string };

export type ToolManagerSnapshot = {
  readonly activeToolId: string | null;
  readonly activeToolLabel: string | null;
  readonly canLeave: ToolLeaveState;
  readonly preview: PreviewGeometry | null;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
};

export type ToolManagerOptions = {
  readonly store: DocumentStore;
  readonly registry: ToolRegistry;
  readonly nextId?: IdGenerator | undefined;
  readonly projectToSketch?: ((point: Point2D) => Vec2Mm | null) | undefined;
  readonly snap?: ((pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult) | undefined;
  readonly pick?: ((point: Point2D) => PickResult) | undefined;
  readonly solver?: ToolSolverFacade | undefined;
  readonly getSelectedSketchEntityIds?: (() => readonly NodeId[]) | undefined;
};

export type ToolManager = {
  readonly activate: (toolId: string, options?: ActivateToolOptions) => ActivateToolResult;
  readonly deactivate: (options?: ActivateToolOptions) => DeactivateToolResult;
  readonly getActiveTool: () => Tool | null;
  readonly getActiveSession: () => ToolSession | null;
  readonly handleInput: (event: ToolEvent) => void;
  readonly setParam: (key: string, value: ParamValue) => void;
  readonly unlockParam: (key: string) => void;
  readonly apply: () => boolean;
  readonly cancel: () => void;
  readonly stepBack: () => UndoResult;
  readonly stepForward: () => RedoResult;
  readonly getSnapshot: () => ToolManagerSnapshot;
  readonly subscribe: (listener: () => void) => Unsubscribe;
};

type ManagerRuntime = {
  readonly store: DocumentStore;
  readonly registry: ToolRegistry;
  readonly context: ToolContext;
  readonly listeners: Set<() => void>;
  activeTool: Tool | null;
  activeSession: ToolSession | null;
  sessionUndoDetach: Unsubscribe | null;
  sessionChangeDetach: Unsubscribe | null;
  snapshot: ToolManagerSnapshot;
};

const EMPTY_SNAPSHOT: ToolManagerSnapshot = {
  activeToolId: null,
  activeToolLabel: null,
  canLeave: 'ok',
  preview: null,
  paramValues: {},
};

function buildSnapshot(tool: Tool | null, session: ToolSession | null): ToolManagerSnapshot {
  if (!tool || !session) {
    return EMPTY_SNAPSHOT;
  }
  return {
    activeToolId: tool.id,
    activeToolLabel: tool.label,
    canLeave: session.canLeave(),
    preview: session.preview(),
    paramValues: session.getParamValues ? session.getParamValues() : {},
  };
}

function notifyManager(rt: ManagerRuntime): void {
  rt.snapshot = buildSnapshot(rt.activeTool, rt.activeSession);
  for (const listener of [...rt.listeners]) {
    listener();
  }
}

function detachActiveSession(rt: ManagerRuntime): void {
  rt.sessionUndoDetach?.();
  rt.sessionUndoDetach = null;
  rt.sessionChangeDetach?.();
  rt.sessionChangeDetach = null;
  rt.activeSession = null;
  rt.activeTool = null;
}

function startSessionForTool(rt: ManagerRuntime, tool: Tool): void {
  const session = tool.start(rt.context);
  rt.activeTool = tool;
  rt.activeSession = session;
  rt.sessionUndoDetach = session.undoHandler
    ? rt.store.attachSessionUndo(session.undoHandler)
    : null;
  rt.sessionChangeDetach =
    session.subscribe?.(() => {
      if (rt.activeSession === session) notifyManager(rt);
    }) ?? null;
}

function commitActiveSession(rt: ManagerRuntime): boolean {
  if (!rt.activeTool || !rt.activeSession) {
    return false;
  }
  const commands = rt.activeSession.apply();
  return commands.length > 0 ? rt.store.dispatchBatch(rt.activeTool.label, commands) : false;
}

function resolveLeaveBeforeSwitch(
  rt: ManagerRuntime,
  force: LeaveToolForce | undefined,
): string | null {
  if (!rt.activeTool || !rt.activeSession) {
    return null;
  }
  if (rt.activeSession.canLeave() === 'needs-apply-or-discard') {
    if (!force) {
      return rt.activeTool.id;
    }
    if (force === 'apply') {
      commitActiveSession(rt);
    } else {
      rt.activeSession.cancel();
    }
  } else {
    rt.activeSession.cancel();
  }
  detachActiveSession(rt);
  return null;
}

function createToolContext(options: ToolManagerOptions): ToolContext {
  const defaultProject = (point: Point2D): Vec2Mm => ({ x: point.x, y: point.y });
  const defaultSnap = (pointMm: Vec2Mm): SnapResult => ({ positionMm: pointMm, kind: 'none' });
  const defaultPick = (): PickResult => ({ nodeId: null, entityId: null });

  return {
    getDocument: () => options.store.getDocument(),
    getUnits: () => options.store.getDocument().units,
    nextId: options.nextId ?? createId,
    projectToSketch: options.projectToSketch ?? defaultProject,
    snap: options.snap ?? defaultSnap,
    pick: options.pick ?? defaultPick,
    emit: (command: Command) => {
      options.store.dispatch(command);
    },
    ...(options.solver ? { solver: options.solver } : {}),
    ...(options.getSelectedSketchEntityIds
      ? { getSelectedSketchEntityIds: options.getSelectedSketchEntityIds }
      : {}),
  };
}

function applyCurrentSession(rt: ManagerRuntime): boolean {
  const tool = rt.activeTool;
  if (!tool || !rt.activeSession) {
    return false;
  }
  // A conflicting size blocks ✓ Apply (DESIGN.md §8): keep the session so ✗ Cancel can drop it.
  if (rt.activeSession.preview()?.overConstraint) {
    return false;
  }
  const committed = commitActiveSession(rt);
  detachActiveSession(rt);
  // Tool stays active after Apply by starting a fresh session of the same tool.
  startSessionForTool(rt, tool);
  notifyManager(rt);
  return committed;
}

function cancelCurrentSession(rt: ManagerRuntime): void {
  const tool = rt.activeTool;
  if (!tool || !rt.activeSession) {
    return;
  }
  rt.activeSession.cancel();
  detachActiveSession(rt);
  startSessionForTool(rt, tool);
  notifyManager(rt);
}

function stepBackCurrentSession(rt: ManagerRuntime): UndoResult {
  const result = rt.store.undo();
  const tool = rt.activeTool;
  if (result === 'session-cancelled' && tool && rt.activeSession) {
    rt.activeSession.cancel();
    detachActiveSession(rt);
    startSessionForTool(rt, tool);
  }
  notifyManager(rt);
  return result;
}

/** Coordinates active tool sessions, single-transaction Apply, Cancel, and session step-back. */
export function createToolManager(options: ToolManagerOptions): ToolManager {
  const rt: ManagerRuntime = {
    store: options.store,
    registry: options.registry,
    context: createToolContext(options),
    listeners: new Set<() => void>(),
    activeTool: null,
    activeSession: null,
    sessionUndoDetach: null,
    sessionChangeDetach: null,
    snapshot: EMPTY_SNAPSHOT,
  };

  return {
    activate: (toolId, activateOptions) => {
      const tool = rt.registry.get(toolId);
      if (!tool) {
        throw new Error(`Tool "${toolId}" is not registered.`);
      }
      const blockedBy = resolveLeaveBeforeSwitch(rt, activateOptions?.force);
      if (blockedBy !== null) {
        return { status: 'needs-apply-or-discard', activeToolId: blockedBy };
      }
      startSessionForTool(rt, tool);
      notifyManager(rt);
      return { status: 'activated', toolId: tool.id };
    },
    deactivate: (deactivateOptions) => {
      const blockedBy = resolveLeaveBeforeSwitch(rt, deactivateOptions?.force);
      if (blockedBy !== null) {
        return { status: 'needs-apply-or-discard', activeToolId: blockedBy };
      }
      notifyManager(rt);
      return { status: 'deactivated' };
    },
    getActiveTool: () => rt.activeTool,
    getActiveSession: () => rt.activeSession,
    handleInput: (event) => {
      if (!rt.activeSession) {
        return;
      }
      rt.activeSession.onInput(event);
      if (rt.activeSession.consumeAutoApply?.()) {
        applyCurrentSession(rt);
        return;
      }
      notifyManager(rt);
    },
    setParam: (key, value) => {
      if (!rt.activeSession?.setParam) {
        return;
      }
      rt.activeSession.setParam(key, value);
      notifyManager(rt);
    },
    unlockParam: (key) => {
      if (!rt.activeSession?.unlockParam) {
        return;
      }
      rt.activeSession.unlockParam(key);
      notifyManager(rt);
    },
    apply: () => applyCurrentSession(rt),
    cancel: () => {
      cancelCurrentSession(rt);
    },
    stepBack: () => stepBackCurrentSession(rt),
    stepForward: () => {
      const result = rt.store.redo();
      notifyManager(rt);
      return result;
    },
    getSnapshot: () => rt.snapshot,
    subscribe: (listener) => {
      rt.listeners.add(listener);
      return () => {
        rt.listeners.delete(listener);
      };
    },
  };
}
