import { describe, expect, it, vi } from 'vitest';
import {
  createDocument,
  createDocumentStore,
  createToolManager,
  createToolRegistry,
  type InputModifiers,
  type ParamValue,
  type Tool,
  type ToolEvent,
} from '@3da/core';
import type { SketchToolDescriptor } from '../../../features/sketch/src/manifest';
import { STEP1_SKETCH_TOOL_DESCRIPTORS } from '../../../features/sketch/src/manifest';
import { ELLIPSE_TOOL_DESCRIPTOR } from '../../../features/sketch/src/ellipse/manifest';
import { MIRROR_TOOL_DESCRIPTOR } from '../../../features/sketch/src/mirror/manifest';
import { POLYGON_TOOL_DESCRIPTOR } from '../../../features/sketch/src/polygon/manifest';
import { SPLINE_TOOL_DESCRIPTOR } from '../../../features/sketch/src/spline/manifest';
import { TRIM_TOOL_DESCRIPTOR } from '../../../features/sketch/src/trim/manifest';
import {
  createLazySketchTools,
  createSketchToolsLoader,
  loadEllipseTool,
  loadMirrorTool,
  loadPolygonTool,
  loadSplineTool,
  loadTrimTool,
  loadSketchTools,
  type SketchToolsLoader,
  type SketchToolsModule,
} from './lazySketchTools';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };
const tap = (x: number): ToolEvent => ({
  kind: 'tap',
  position: { x, y: 0 },
  modifiers: NO_MODS,
  timestampMs: x,
});

const DESCRIPTOR: SketchToolDescriptor = {
  id: 'sketch.fake',
  label: 'Fake',
  modes: ['sketch'],
  rail: { group: 'right-upper', icon: 'line', order: 1 },
  params: [],
};

type Log = { inputs: number[]; params: [string, ParamValue][]; starts: number };

function makeRealTool(log: Log): Tool {
  return {
    ...DESCRIPTOR,
    start: () => {
      log.starts += 1;
      return {
        onInput: (event) => {
          if (event.kind === 'tap') log.inputs.push(event.position.x);
        },
        preview: () => ({ points: [], segments: [], label: `taps ${String(log.inputs.length)}` }),
        apply: () => [],
        cancel: () => undefined,
        canLeave: () => (log.inputs.length > 0 ? 'needs-apply-or-discard' : 'ok'),
        setParam: (key, value) => {
          log.params.push([key, value]);
        },
      };
    },
  };
}

function deferredLoader(log: Log): { loader: SketchToolsLoader; resolve: () => void } {
  let resolveImport!: () => void;
  const loader = createSketchToolsLoader(
    () =>
      new Promise<SketchToolsModule>((resolve) => {
        resolveImport = () => {
          resolve({ createStep1SketchTools: () => [makeRealTool(log)] });
        };
      }),
  );
  return {
    loader,
    resolve: () => {
      resolveImport();
    },
  };
}

function setup(loader: SketchToolsLoader) {
  const store = createDocumentStore(createDocument());
  const registry = createToolRegistry(createLazySketchTools([DESCRIPTOR], loader));
  const manager = createToolManager({ store, registry });
  return { manager };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

describe('lazySketchTools', () => {
  it('keeps every descriptor eager so rails and shortcuts need no tool code', () => {
    const tools = createLazySketchTools(STEP1_SKETCH_TOOL_DESCRIPTORS);
    expect(tools.map((tool) => tool.id)).toEqual([
      'sketch.node',
      'sketch.line',
      'sketch.rect',
      'sketch.circle',
      'sketch.arc',
    ]);
    expect(tools.map((tool) => tool.label)).toEqual(['Node', 'Line', 'Rectangle', 'Circle', 'Arc']);
  });

  it('caches the import and retries after a failure', async () => {
    const importer = vi
      .fn<() => Promise<SketchToolsModule>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValue({ createStep1SketchTools: () => [] });
    const loader = createSketchToolsLoader(importer);
    await expect(loader.load()).rejects.toThrow('chunk failed');
    expect(loader.getLoaded()).toBeNull();
    const p1 = loader.load();
    expect(loader.load()).toBe(p1);
    await p1;
    expect(importer).toHaveBeenCalledTimes(2);
    expect(loader.getLoaded()).not.toBeNull();
  });

  it('replays input and params made before the chunk arrived, in order, and refreshes the manager', async () => {
    const log: Log = { inputs: [], params: [], starts: 0 };
    const { loader, resolve } = deferredLoader(log);
    const { manager } = setup(loader);
    const listener = vi.fn();
    manager.subscribe(listener);

    expect(manager.activate(DESCRIPTOR.id).status).toBe('activated');
    manager.handleInput(tap(1));
    manager.setParam('length', 5);
    manager.handleInput(tap(2));
    expect(log.starts).toBe(0);
    expect(manager.getSnapshot().preview).toBeNull();
    expect(manager.getSnapshot().canLeave).toBe('ok');

    listener.mockClear();
    resolve();
    await flush();
    expect(log.starts).toBe(1);
    expect(log.inputs).toEqual([1, 2]);
    expect(log.params).toEqual([['length', 5]]);
    expect(listener).toHaveBeenCalled();
    expect(manager.getSnapshot().preview?.label).toBe('taps 2');
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');

    manager.handleInput(tap(3));
    expect(log.inputs).toEqual([1, 2, 3]);
  });

  it('starts the loaded tool directly once the chunk is in (first click is synchronous)', async () => {
    const log: Log = { inputs: [], params: [], starts: 0 };
    const { loader, resolve } = deferredLoader(log);
    const load = loader.load();
    resolve();
    await load;
    const { manager } = setup(loader);
    manager.activate(DESCRIPTOR.id);
    expect(log.starts).toBe(1);
    manager.handleInput(tap(7));
    expect(log.inputs).toEqual([7]);
    expect(manager.getSnapshot().preview?.label).toBe('taps 1');
  });

  it('never starts a session late after the user switched tools or cancelled', async () => {
    const log: Log = { inputs: [], params: [], starts: 0 };
    const { loader, resolve } = deferredLoader(log);
    const { manager } = setup(loader);
    manager.activate(DESCRIPTOR.id);
    manager.handleInput(tap(1));
    manager.deactivate({ force: 'discard' });
    manager.activate(DESCRIPTOR.id);
    manager.cancel();
    resolve();
    await flush();
    // Only the session that is still active (fresh after Cancel, no input) starts.
    expect(log.starts).toBe(1);
    expect(log.inputs).toEqual([]);
  });

  it('loads the real Step 1 sketch tools chunk', async () => {
    const tools = await loadSketchTools();
    expect([...tools.keys()]).toEqual(STEP1_SKETCH_TOOL_DESCRIPTORS.map((d) => d.id));
  });

  it('keeps Polygon in its own lazy chunk separate from Step 1 tools', async () => {
    const eager = createLazySketchTools([POLYGON_TOOL_DESCRIPTOR]);
    expect(eager.map((t) => t.id)).toEqual(['sketch.polygon']);
    const loaded = await loadPolygonTool();
    expect([...loaded.keys()]).toEqual(['sketch.polygon']);
  });

  it('keeps Mirror in its own lazy chunk separate from Step 1 tools', async () => {
    const eager = createLazySketchTools([MIRROR_TOOL_DESCRIPTOR]);
    expect(eager.map((t) => t.id)).toEqual(['sketch.mirror']);
    const loaded = await loadMirrorTool();
    expect([...loaded.keys()]).toEqual(['sketch.mirror']);
  });

  it('keeps Trim in its own lazy chunk separate from Step 1 tools', async () => {
    const eager = createLazySketchTools([TRIM_TOOL_DESCRIPTOR]);
    expect(eager.map((t) => t.id)).toEqual(['sketch.trim']);
    const loaded = await loadTrimTool();
    expect([...loaded.keys()]).toEqual(['sketch.trim']);
  });

  it('keeps Spline in its own lazy chunk separate from Step 1 tools', async () => {
    const eager = createLazySketchTools([SPLINE_TOOL_DESCRIPTOR]);
    expect(eager.map((t) => t.id)).toEqual(['sketch.spline']);
    const loaded = await loadSplineTool();
    expect([...loaded.keys()]).toEqual(['sketch.spline']);
  });

  it('keeps Ellipse in its own lazy chunk separate from Step 1 tools', async () => {
    const eager = createLazySketchTools([ELLIPSE_TOOL_DESCRIPTOR]);
    expect(eager.map((t) => t.id)).toEqual(['sketch.ellipse']);
    const loaded = await loadEllipseTool();
    expect([...loaded.keys()]).toEqual(['sketch.ellipse']);
  });
});
