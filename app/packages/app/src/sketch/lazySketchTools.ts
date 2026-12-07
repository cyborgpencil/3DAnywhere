import type {
  ParamValue,
  SessionUndoHandler,
  Tool,
  ToolContext,
  ToolEvent,
  ToolSession,
} from '@3da/core';
import type { SketchToolDescriptor } from '../../../features/sketch/src/manifest';
import type * as SketchToolsFeature from './sketchToolsFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type SketchToolsModule = typeof SketchToolsFeature;

export type SketchToolsLoader = {
  readonly load: () => Promise<ReadonlyMap<string, Tool>>;
  readonly getLoaded: () => ReadonlyMap<string, Tool> | null;
};

export const SKETCH_TOOLS_IDLE_PRELOAD_DELAY_MS = 0;

/** Caches the dynamic import of the sketch tool sessions chunk and retries after a failure. */
export function createSketchToolsLoader(
  importer: () => Promise<SketchToolsModule>,
): SketchToolsLoader {
  let pending: Promise<ReadonlyMap<string, Tool>> | null = null;
  let loaded: ReadonlyMap<string, Tool> | null = null;
  const load = (): Promise<ReadonlyMap<string, Tool>> => {
    if (pending) return pending;
    pending = importer().then(
      (mod) => {
        const tools = new Map(mod.createStep1SketchTools().map((tool) => [tool.id, tool]));
        loaded = tools;
        return tools;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };
  return { load, getLoaded: () => loaded };
}

const defaultLoader = createSketchToolsLoader(() => import('./sketchToolsFeature'));

export const loadSketchTools = defaultLoader.load;

export const polygonToolLoader = createSketchToolsLoader(() =>
  import('./polygonToolFeature').then((mod) => ({
    createStep1SketchTools: () => [mod.createPolygonTool()],
  })),
);

export const loadPolygonTool = polygonToolLoader.load;

export const mirrorToolLoader = createSketchToolsLoader(() =>
  import('./mirrorToolFeature').then((mod) => ({
    createStep1SketchTools: () => [mod.createMirrorTool()],
  })),
);

export const loadMirrorTool = mirrorToolLoader.load;

export const trimToolLoader = createSketchToolsLoader(() =>
  import('./trimToolFeature').then((mod) => ({
    createStep1SketchTools: () => [mod.createTrimTool()],
  })),
);

export const loadTrimTool = trimToolLoader.load;

export const splineToolLoader = createSketchToolsLoader(() =>
  import('./splineToolFeature').then((mod) => ({
    createStep1SketchTools: () => [mod.createSplineTool()],
  })),
);

export const loadSplineTool = splineToolLoader.load;

export const ellipseToolLoader = createSketchToolsLoader(() =>
  import('./ellipseToolFeature').then((mod) => ({
    createStep1SketchTools: () => [mod.createEllipseTool()],
  })),
);

export const loadEllipseTool = ellipseToolLoader.load;

/** Preloads the sketch tools chunks once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleSketchToolsPreload(
  preload: () => Promise<unknown> = () =>
    Promise.all([
      loadSketchTools(),
      loadPolygonTool(),
      loadMirrorTool(),
      loadTrimTool(),
      loadSplineTool(),
      loadEllipseTool(),
    ]),
  delayMs = SKETCH_TOOLS_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

type PendingCall =
  | { readonly kind: 'input'; readonly event: ToolEvent }
  | { readonly kind: 'set'; readonly key: string; readonly value: ParamValue }
  | { readonly kind: 'unlock'; readonly key: string };

/**
 * Session used only when a tool starts before its chunk has arrived (normally the chunk is
 * preloaded at launch). It queues input and parameter edits, then starts the real session and
 * replays them in order; `subscribe` tells the tool manager to refresh once that happens.
 */
export function createPendingSketchSession(
  ctx: ToolContext,
  toolId: string,
  ready: Promise<ReadonlyMap<string, Tool>>,
): ToolSession {
  const queue: PendingCall[] = [];
  const listeners = new Set<() => void>();
  const undoListeners = new Set<() => void>();
  let real: ToolSession | null = null;
  let closed = false;

  const notify = (): void => {
    for (const listener of [...listeners]) listener();
    for (const listener of [...undoListeners]) listener();
  };

  void ready.then(
    (tools) => {
      const tool = tools.get(toolId);
      if (closed || !tool) return;
      const session = tool.start(ctx);
      real = session;
      session.undoHandler?.subscribe?.(() => {
        for (const listener of [...undoListeners]) listener();
      });
      for (const call of queue.splice(0)) {
        if (call.kind === 'input') session.onInput(call.event);
        else if (call.kind === 'set') session.setParam?.(call.key, call.value);
        else session.unlockParam?.(call.key);
      }
      notify();
    },
    () => undefined,
  );

  const undoHandler: SessionUndoHandler = {
    canUndo: () => real?.undoHandler?.canUndo() ?? false,
    canRedo: () => real?.undoHandler?.canRedo() ?? false,
    undo: () => real?.undoHandler?.undo() ?? 'pass-through',
    redo: () => real?.undoHandler?.redo() ?? false,
    subscribe: (listener) => {
      undoListeners.add(listener);
      return () => {
        undoListeners.delete(listener);
      };
    },
  };

  return {
    onInput: (event) => {
      if (real) real.onInput(event);
      else queue.push({ kind: 'input', event });
    },
    preview: () => real?.preview() ?? null,
    apply: () => {
      closed = true;
      return real?.apply() ?? [];
    },
    cancel: () => {
      closed = true;
      queue.length = 0;
      real?.cancel();
    },
    canLeave: () => real?.canLeave() ?? 'ok',
    setParam: (key, value) => {
      if (real) real.setParam?.(key, value);
      else queue.push({ kind: 'set', key, value });
    },
    unlockParam: (key) => {
      if (real) real.unlockParam?.(key);
      else queue.push({ kind: 'unlock', key });
    },
    getParamValues: () => real?.getParamValues?.() ?? {},
    undoHandler,
    consumeAutoApply: () => real?.consumeAutoApply?.() ?? false,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        // The manager unsubscribes when it drops this session (tool switch): never start late.
        if (listeners.size === 0 && real === null) closed = true;
      };
    },
  };
}

/**
 * Registry entries for the sketch tools: the descriptor (id, label, rail, params) is eager so
 * rails, shortcuts and the tool pill work at once; `start` uses the loaded tool when its chunk is
 * in, otherwise a pending session that catches up as soon as it arrives.
 */
export function createLazySketchTools(
  descriptors: readonly SketchToolDescriptor[],
  loader: SketchToolsLoader = defaultLoader,
): readonly Tool[] {
  return descriptors.map((descriptor) => ({
    ...descriptor,
    start: (ctx: ToolContext): ToolSession => {
      const loaded = loader.getLoaded()?.get(descriptor.id);
      if (loaded) return loaded.start(ctx);
      return createPendingSketchSession(ctx, descriptor.id, loader.load());
    },
  }));
}
