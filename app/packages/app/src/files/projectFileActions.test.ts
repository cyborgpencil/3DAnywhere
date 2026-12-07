import { createDocument, createDocumentStore, getSketchNode } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { describe, expect, it } from 'vitest';
import type { AppRuntime } from '../runtime';
import { createSequentialIdGenerator } from '../sequentialIds';
import { createWorkspaceBridge } from '../workspaceState/workspaceBridge';
import { deleteOpenProject, startNewProject } from './projectFileActions';

function blankRuntime(): AppRuntime {
  const storage = createMemoryProjectStorage();
  const nextId = createSequentialIdGenerator();
  const store = createDocumentStore(createDocument({ idGenerator: nextId }));
  const workspace = createWorkspaceBridge(storage, () => store.getDocument().id, 0);
  return {
    storage,
    store,
    workspace,
    nextId,
    launch: { flushAutosave: () => Promise.resolve() },
  } as unknown as AppRuntime;
}

function expectSketchStart(runtime: AppRuntime): void {
  const doc = runtime.store.getDocument();
  const sketchId = doc.activeSketchId;
  expect(sketchId).not.toBeNull();
  const sketch = sketchId !== null ? getSketchNode(doc, sketchId) : undefined;
  expect(sketch?.name).toBe('Sketch 1');
  expect(sketch?.kind).toBe('sketch');
  expect(runtime.workspace.getPending()?.workspace.mode).toBe('sketch');
}

describe('blank projects open in Sketch', () => {
  it('starts a new project in Sketch with Sketch 1, matching first launch', async () => {
    const runtime = blankRuntime();
    expect(runtime.store.getDocument().activeSketchId).toBeNull();
    await startNewProject(runtime);
    expectSketchStart(runtime);
  });

  it('opens Sketch again after the open project is deleted', async () => {
    const runtime = blankRuntime();
    await runtime.storage.saveProject(runtime.store.getDocument());
    await deleteOpenProject(runtime);
    expectSketchStart(runtime);
  });
});
