import {
  createDocument,
  createDocumentStore,
  getSketchNode,
  setDisplayUnitCommand,
} from '@3da/core';
import { createLaunchController, createMemoryProjectStorage } from '@3da/io';
import { describe, expect, it, vi } from 'vitest';
import type { AppRuntime } from '../runtime';
import { createSequentialIdGenerator } from '../sequentialIds';
import { createWorkspaceBridge } from '../workspaceState/workspaceBridge';
import {
  canSaveOpenProjectDirectly,
  deleteOpenProject,
  deleteProjectFromScreen,
  isUntitledProjectName,
  listSavedProjectsForSaveAs,
  openStoredProject,
  saveOpenProject,
  saveOpenProjectAsNew,
  saveOpenProjectOverwrite,
  startNewProject,
} from './projectFileActions';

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

function controlledClockRuntime() {
  let clock = 100;
  const storage = createMemoryProjectStorage({ now: () => clock });
  const nextId = createSequentialIdGenerator();
  const store = createDocumentStore(createDocument({ idGenerator: nextId }));
  const workspace = createWorkspaceBridge(storage, () => store.getDocument().id, 0);
  const runtime = {
    storage,
    store,
    workspace,
    nextId,
    launch: { flushAutosave: () => Promise.resolve() },
  } as unknown as AppRuntime;
  return {
    runtime,
    setClock: (value: number) => {
      clock = value;
    },
  };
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

describe('deleteProjectFromScreen', () => {
  it('deletes a non-active project without switching the active project', async () => {
    const { runtime, setClock } = controlledClockRuntime();
    await startNewProject(runtime, 'First');
    const firstId = runtime.store.getDocument().id;
    setClock(200);
    await startNewProject(runtime, 'Second');
    const secondId = runtime.store.getDocument().id;

    const result = await deleteProjectFromScreen(runtime, firstId);
    expect(result).toEqual({ deletedActive: false, switchedToId: null, empty: false });
    expect(runtime.store.getDocument().id).toBe(secondId);
    const list = await runtime.storage.listProjects();
    expect(list.map((entry) => entry.id)).toEqual([secondId]);
  });

  it('switches to the next most recent saved project when deleting the active project', async () => {
    const { runtime, setClock } = controlledClockRuntime();
    await startNewProject(runtime, 'Oldest');
    const oldestId = runtime.store.getDocument().id;
    setClock(200);
    await startNewProject(runtime, 'Newer');
    const newerId = runtime.store.getDocument().id;
    setClock(300);
    await startNewProject(runtime, 'Active');
    const activeId = runtime.store.getDocument().id;

    const result = await deleteProjectFromScreen(runtime, activeId);
    expect(result).toEqual({ deletedActive: true, switchedToId: newerId, empty: false });
    expect(runtime.store.getDocument().id).toBe(newerId);
    expect(runtime.store.getDocument().name).toBe('Newer');
    const list = await runtime.storage.listProjects();
    expect(list.map((entry) => entry.id).sort()).toEqual([newerId, oldestId].sort());
  });

  it('opens an unsaved fresh Untitled Sketch project and leaves storage empty when deleting the last project', async () => {
    const runtime = blankRuntime();
    await startNewProject(runtime, 'Only project');
    const onlyId = runtime.store.getDocument().id;

    const result = await deleteProjectFromScreen(runtime, onlyId);
    expect(result).toEqual({ deletedActive: true, switchedToId: null, empty: true });
    expect(await runtime.storage.listProjects()).toEqual([]);
    expect(runtime.store.getDocument().name).toBe('Untitled.3da');
    expectSketchStart(runtime);
  });
});

describe('Save and Save As overwrite actions', () => {
  it('detects untitled names and whether direct Save can skip prompting', async () => {
    expect(isUntitledProjectName('Untitled.3da')).toBe(true);
    expect(isUntitledProjectName('Untitled')).toBe(true);
    expect(isUntitledProjectName('  ')).toBe(true);
    expect(isUntitledProjectName('Alpha Plate')).toBe(false);

    const runtime = blankRuntime();
    runtime.store.replaceDocument({ ...runtime.store.getDocument(), name: 'Untitled.3da' }, 'init');
    expect(await canSaveOpenProjectDirectly(runtime)).toBe(false);

    await startNewProject(runtime, 'Alpha Plate');
    expect(await canSaveOpenProjectDirectly(runtime)).toBe(true);
  });

  it('saves directly over the active named project and reuses id when saving an untitled project', async () => {
    const runtime = blankRuntime();
    runtime.store.replaceDocument({ ...runtime.store.getDocument(), name: 'Untitled.3da' }, 'init');
    const initialId = runtime.store.getDocument().id;

    const saved = await saveOpenProjectAsNew(runtime, 'Alpha Plate', {
      reuseCurrentIdIfUntitledOrUnsaved: true,
    });
    expect(saved.id).toBe(initialId);
    expect(saved.name).toBe('Alpha Plate');

    const sketchId = runtime.store.getDocument().activeSketchId;
    expect(sketchId).toBeNull();
    await saveOpenProject(runtime);
    const list = await listSavedProjectsForSaveAs(runtime);
    expect(list).toEqual([{ id: initialId, name: 'Alpha Plate' }]);
  });

  it('creates a separate saved copy on Save As new name and overwrites another project on Save As overwrite', async () => {
    const { runtime, setClock } = controlledClockRuntime();
    await startNewProject(runtime, 'Alpha Plate');
    const alphaId = runtime.store.getDocument().id;

    setClock(200);
    const betaDoc = await saveOpenProjectAsNew(runtime, 'Beta Bracket');
    expect(betaDoc.id).not.toBe(alphaId);
    expect(betaDoc.name).toBe('Beta Bracket');

    runtime.store.replaceDocument(
      {
        ...runtime.store.getDocument(),
        units: { ...runtime.store.getDocument().units, displayUnit: 'in' },
      },
      'edit beta',
    );
    setClock(300);
    const overwritten = await saveOpenProjectOverwrite(runtime, alphaId, 'Alpha Plate');
    expect(overwritten.id).toBe(alphaId);
    expect(overwritten.name).toBe('Alpha Plate');
    expect(overwritten.units.displayUnit).toBe('in');

    const storedAlpha = await runtime.storage.loadProject(alphaId);
    expect(storedAlpha?.document.units.displayUnit).toBe('in');
    const storedBeta = await runtime.storage.loadProject(betaDoc.id);
    expect(storedBeta?.document.units.displayUnit).toBe('mm');
  });

  it('wipes all old snapshots on same-project & cross-project overwrite, restarts at sequence 1, and preserves latest edits on reload', async () => {
    let clock = 100;
    const storage = createMemoryProjectStorage({ now: () => ++clock });
    const nextId = createSequentialIdGenerator();
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const workspace = createWorkspaceBridge(storage, () => store.getDocument().id, 20);
    const launch = createLaunchController({
      store,
      storage,
      debounceMs: 20,
      visibilityTarget: null,
    });
    const runtime = { storage, store, workspace, nextId, launch } as unknown as AppRuntime;

    await startNewProject(runtime, 'Bracket Mount');
    const bracketId = runtime.store.getDocument().id;
    await storage.writeSnapshot(runtime.store.getDocument(), 'autosave');
    await saveOpenProject(runtime);
    await storage.writeSnapshot(runtime.store.getDocument(), 'autosave');
    expect((await storage.listSnapshots(bracketId)).length).toBeGreaterThanOrEqual(2);

    // Mutate current project and overwrite SAME project ("Bracket Mount")
    store.dispatch(setDisplayUnitCommand('in'));
    await saveOpenProjectOverwrite(runtime, bracketId, 'Bracket Mount');
    expect(await storage.listSnapshots(bracketId)).toEqual([]);
    expect((await storage.loadProject(bracketId))?.document.units.displayUnit).toBe('in');
    const relaunchSame = await storage.launch();
    expect(relaunchSame.kind).toBe('opened');
    if (relaunchSame.kind === 'opened') {
      expect(relaunchSame.project.document.units.displayUnit).toBe('in');
    }

    // Save As copy, edit it back to mm, then cross-project overwrite "Bracket Mount"
    const copyDoc = await saveOpenProjectAsNew(runtime, 'Temp Copy');
    expect(copyDoc.id).not.toBe(bracketId);
    store.dispatch(setDisplayUnitCommand('mm'));
    await saveOpenProject(runtime);
    // Add extra snapshot on Bracket Mount to prove cross-project overwrite wipes target history too
    await storage.writeSnapshot({ ...copyDoc, id: bracketId, name: 'Bracket Mount' }, 'autosave');
    await saveOpenProjectOverwrite(runtime, bracketId, 'Bracket Mount');
    expect(await storage.listSnapshots(bracketId)).toEqual([]);
    expect((await storage.loadProject(bracketId))?.document.units.displayUnit).toBe('mm');

    // Switch away and back via openStoredProject, and verify launch & next snapshot sequence = 1
    await openStoredProject(runtime, copyDoc.id);
    expect(runtime.store.getDocument().id).toBe(copyDoc.id);
    await openStoredProject(runtime, bracketId);
    expect(runtime.store.getDocument().id).toBe(bracketId);
    expect(runtime.store.getDocument().units.displayUnit).toBe('mm');
    const nextSnap = await storage.writeSnapshot(runtime.store.getDocument(), 'autosave');
    expect(nextSnap.sequence).toBe(1);
    launch.dispose();
  });

  it('cancels debounced autosave on overwrite and restores latest snapshot when switching projects', async () => {
    vi.useFakeTimers();
    try {
      const storage = createMemoryProjectStorage();
      const nextId = createSequentialIdGenerator();
      const store = createDocumentStore(createDocument({ idGenerator: nextId }));
      const workspace = createWorkspaceBridge(storage, () => store.getDocument().id, 200);
      const launch = createLaunchController({
        store,
        storage,
        debounceMs: 200,
        visibilityTarget: null,
      });
      const runtime = { storage, store, workspace, nextId, launch } as unknown as AppRuntime;

      await startNewProject(runtime, 'Target Project');
      const targetId = runtime.store.getDocument().id;
      launch.connect();
      await launch.start();

      await startNewProject(runtime, 'Working Copy');
      const workId = runtime.store.getDocument().id;
      store.dispatch(setDisplayUnitCommand('in'));
      // Debounce timer is now armed for workId; immediately overwrite targetId
      await saveOpenProjectOverwrite(runtime, targetId, 'Target Project');
      await vi.advanceTimersByTimeAsync(300);
      expect(await storage.listSnapshots(targetId)).toEqual([]);
      expect((await storage.loadProject(targetId))?.document.units.displayUnit).toBe('in');

      // Now edit Target Project without manual Save, wait for autosave, switch away & back
      store.dispatch(setDisplayUnitCommand('mm'));
      await vi.advanceTimersByTimeAsync(300);
      expect((await storage.listSnapshots(targetId)).length).toBeGreaterThanOrEqual(1);
      await openStoredProject(runtime, workId);
      await openStoredProject(runtime, targetId);
      expect(runtime.store.getDocument().units.displayUnit).toBe('mm');
      launch.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
