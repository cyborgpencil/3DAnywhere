import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDocumentStore,
  createSketchCommand,
  getSketchNode,
  type InputModifiers,
} from '@3da/core';
import {
  createLaunchController,
  createMemoryFileBackend,
  createMemoryIndexBackend,
  createMemoryProjectStorage,
  createMemoryStoragePersistence,
  createProjectStorage,
  type VisibilityTarget,
} from '@3da/io';
import { detectSketchProfiles } from '@3da/sketch';
import { RECT_TOOL_ID } from '../../features/sketch/src/index';
import { createAppRuntime } from './runtime';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function createMockVisibilityTarget() {
  let state: DocumentVisibilityState = 'visible';
  const listeners = new Set<() => void>();
  const target: VisibilityTarget & { readonly setState: (s: DocumentVisibilityState) => void } = {
    get visibilityState() {
      return state;
    },
    addEventListener: (_type, fn) => {
      listeners.add(fn);
    },
    removeEventListener: (_type, fn) => {
      listeners.delete(fn);
    },
    setState: (next) => {
      state = next;
      for (const fn of [...listeners]) {
        fn();
      }
    },
  };
  return target;
}

describe('sketch edits autosave & recovery integration', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('persists sketch tool edits after 1 s debounce and restores identical sketch on relaunch', async () => {
    vi.useFakeTimers();
    const files = createMemoryFileBackend();
    const index = createMemoryIndexBackend();
    const persistence = createMemoryStoragePersistence();
    const storage1 = createProjectStorage({ files, index, persistence });

    const runtime = createAppRuntime({ storage: storage1 });
    await runtime.launch.start();
    runtime.launch.connect();

    // Create Sketch 1 and draw a 60x40 rectangle
    runtime.store.dispatch(createSketchCommand({ id: 'sk-autosave' }));
    runtime.toolManager.activate(RECT_TOOL_ID);
    runtime.toolManager.handleInput({
      kind: 'tap',
      position: { x: 376, y: 417 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    runtime.toolManager.handleInput({
      kind: 'tap',
      position: { x: 376 + 60 * 4, y: 417 - 40 * 4 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    runtime.toolManager.setParam('width', 60);
    runtime.toolManager.setParam('height', 40);
    expect(runtime.toolManager.apply()).toBe(true);

    const committedDoc = runtime.store.getDocument();

    // Advance 1000 ms for autosave debounce and flush microtasks
    await vi.advanceTimersByTimeAsync(1000);
    runtime.launch.dispose();

    // Relaunch with a fresh store & launch controller on the same storage backends
    const storage2 = createProjectStorage({ files, index, persistence });
    const store2 = createDocumentStore();
    const launch2 = createLaunchController({ store: store2, storage: storage2 });
    await launch2.start();
    expect(launch2.getSnapshot().status).toBe('recovery-needed');

    await launch2.restoreRecovery();
    expect(store2.getDocument()).toEqual(committedDoc);
    const restoredSketch = getSketchNode(store2.getDocument(), 'sk-autosave');
    if (!restoredSketch) {
      throw new Error('Expected restored sketch');
    }
    expect(detectSketchProfiles(restoredSketch).profiles).toHaveLength(1);
    launch2.dispose();
  });

  it('flushes sketch edits immediately on visibilitychange hidden without waiting 1 s', async () => {
    vi.useFakeTimers();
    const files = createMemoryFileBackend();
    const index = createMemoryIndexBackend();
    const persistence = createMemoryStoragePersistence();
    const storage1 = createMemoryProjectStorage({ files, index, persistence });
    const visibility = createMockVisibilityTarget();
    const store1 = createDocumentStore();
    const launch1 = createLaunchController({
      store: store1,
      storage: storage1,
      debounceMs: 1000,
      visibilityTarget: visibility,
    });
    await launch1.start();
    launch1.connect();

    store1.dispatch(createSketchCommand({ id: 'sk-vis' }));
    const expectedDoc = store1.getDocument();

    // Immediately hide tab without advancing 1000 ms timer, then await the in-flight write.
    visibility.setState('hidden');
    await launch1.flushAutosave();
    launch1.dispose();

    const storage2 = createProjectStorage({ files, index, persistence });
    const store2 = createDocumentStore();
    const launch2 = createLaunchController({ store: store2, storage: storage2 });
    await launch2.start();
    const snap = launch2.getSnapshot();
    expect(snap.status).toBe('recovery-needed');
    expect(snap.recovery?.snapshot.meta.reason).toBe('visibility-hidden');
    await launch2.restoreRecovery();
    expect(store2.getDocument()).toEqual(expectedDoc);
    launch2.dispose();
  });
});
