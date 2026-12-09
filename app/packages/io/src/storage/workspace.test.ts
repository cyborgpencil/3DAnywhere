import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultWorkspace,
  createDocument,
  createDocumentStore,
} from '@3da/core';
import {
  createLaunchController,
  createMemoryFileBackend,
  createMemoryProjectStorage,
  createWorkspaceAutosave,
  type StoredProjectFile,
} from '../index';

const PART = { ...createDefaultWorkspace('part'), viewLock: 'front' };

describe('workspace section storage (schema 2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes and reads workspace.json, and a damaged file reads as null', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const doc = createDocument({ name: 'W' });
    await storage.saveProject(doc);
    expect(await storage.readWorkspace(doc.id)).toBeNull();
    await storage.writeWorkspace(doc.id, PART);
    expect(await storage.readWorkspace(doc.id)).toEqual(PART);
    await files.writeText(`projects/${doc.id}/workspace.json`, '{not json');
    expect(await storage.readWorkspace(doc.id)).toBeNull();
    await storage.deleteProject(doc.id);
    expect(await files.readText(`projects/${doc.id}/workspace.json`)).toBeNull();
  });

  it('stamps snapshots with the workspace source and restores it with Restore', async () => {
    const storage = createMemoryProjectStorage();
    const doc = createDocument({ name: 'Snap' });
    await storage.saveProject(doc);
    storage.setWorkspaceSource((id) => (id === doc.id ? PART : null));
    const meta = await storage.writeSnapshot({ ...doc, name: 'Snap 2' }, 'autosave');
    expect((await storage.loadSnapshot(doc.id, meta.id))?.workspace).toEqual(PART);

    const store = createDocumentStore(createDocument({ name: 'Blank' }));
    const opened = vi.fn();
    const launch = createLaunchController({ store, storage, onProjectOpened: opened });
    await launch.start();
    expect(launch.getSnapshot().status).toBe('recovery-needed');
    await launch.restoreRecovery();
    expect(store.getDocument().name).toBe('Snap 2');
    expect(opened).toHaveBeenLastCalledWith({ document: store.getDocument(), workspace: PART });
  });

  it('launch passes the saved workspace with the opened project', async () => {
    const storage = createMemoryProjectStorage();
    const doc = createDocument({ name: 'Open me' });
    await storage.saveProject(doc);
    await storage.writeWorkspace(doc.id, PART);
    const store = createDocumentStore(createDocument({ name: 'Blank' }));
    const opened = vi.fn();
    await createLaunchController({ store, storage, onProjectOpened: opened }).start();
    expect(opened).toHaveBeenCalledWith({ document: store.getDocument(), workspace: PART });
  });

  it('migrates a stored schema 1 project on open and keeps a snapshot before overwriting it', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const doc = createDocument({ name: 'Old' });
    await storage.saveProject(doc);
    const path = `projects/${doc.id}/project.json`;
    const stored = JSON.parse((await files.readText(path)) ?? '{}') as StoredProjectFile;
    await files.writeText(
      path,
      JSON.stringify({ ...stored, document: { ...doc, schemaVersion: 1 } }),
    );

    const loaded = await storage.loadProject(doc.id);
    expect(loaded?.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(await storage.listSnapshots(doc.id)).toHaveLength(0);

    await storage.saveProject({ ...doc, name: 'Old (upgraded)' });
    const snaps = await storage.listSnapshots(doc.id);
    expect(snaps).toHaveLength(1);
    expect(snaps[0]?.reason).toBe('pre-migration');
    expect(snaps[0]?.label).toBe(`Before format ${String(CURRENT_SCHEMA_VERSION)} upgrade`);
    const kept = JSON.parse(
      (await files.readText(`projects/${doc.id}/snapshots/${snaps[0]?.id ?? ''}.json`)) ?? '{}',
    ) as { readonly document: { readonly schemaVersion: number } };
    expect(kept.document.schemaVersion).toBe(1);
    // The pre-migration snapshot is acknowledged, so the next launch does not ask to recover.
    const store = createDocumentStore(createDocument({ name: 'Blank' }));
    const launch = createLaunchController({ store, storage });
    await launch.start();
    expect(launch.getSnapshot().status).toBe('ready');
    // A second save does not snapshot again.
    await storage.saveProject({ ...doc, name: 'Again' });
    expect(await storage.listSnapshots(doc.id)).toHaveLength(1);
  });

  it('refuses a stored project from a newer schema at launch', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const doc = createDocument({ name: 'Future' });
    await storage.saveProject(doc);
    const path = `projects/${doc.id}/project.json`;
    const stored = JSON.parse((await files.readText(path)) ?? '{}') as StoredProjectFile;
    await files.writeText(
      path,
      JSON.stringify({
        ...stored,
        document: { ...doc, schemaVersion: CURRENT_SCHEMA_VERSION + 1 },
      }),
    );
    const store = createDocumentStore(createDocument({ name: 'Blank' }));
    const launch = createLaunchController({ store, storage });
    await launch.start();
    expect(launch.getSnapshot().status).toBe('error');
    expect(launch.getSnapshot().recoveryError).toMatch(/needs a newer app/);
    expect(store.getDocument().name).toBe('Blank');
  });

  it('workspace autosave debounces, skips unchanged writes and flushes when hidden', async () => {
    vi.useFakeTimers();
    const writes: string[] = [];
    let hidden: (() => void) | null = null;
    let state: DocumentVisibilityState = 'visible';
    const autosave = createWorkspaceAutosave({
      storage: {
        writeWorkspace: (id, ws) => {
          writes.push(`${id}:${ws.mode}`);
          return Promise.resolve();
        },
      },
      debounceMs: 1000,
      visibilityTarget: {
        get visibilityState() {
          return state;
        },
        addEventListener: (_type, listener) => {
          hidden = listener;
        },
        removeEventListener: () => undefined,
      },
    });
    autosave.update('p', PART);
    autosave.update('p', PART);
    expect(writes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(writes).toEqual(['p:part']);
    autosave.update('p', PART);
    await vi.advanceTimersByTimeAsync(1000);
    expect(writes).toEqual(['p:part']);
    autosave.update('p', createDefaultWorkspace('sketch'));
    state = 'hidden';
    (hidden as (() => void) | null)?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(writes).toEqual(['p:part', 'p:sketch']);
    autosave.update('p', PART);
    autosave.cancel();
    await vi.advanceTimersByTimeAsync(2000);
    expect(writes).toHaveLength(2);
    autosave.dispose();
  });

  it('rejects oversized workspace.json (>256 KB) as null and preserves the 10-snapshot cap on pre-migration', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const doc = createDocument({ name: 'Cap' });
    await storage.saveProject(doc);
    await files.writeText(
      `projects/${doc.id}/workspace.json`,
      JSON.stringify({ projectId: doc.id, savedAt: 1, workspace: { pad: 'x'.repeat(270 * 1024) } }),
    );
    expect(await storage.readWorkspace(doc.id)).toBeNull();

    for (let i = 0; i < 10; i += 1) {
      await storage.writeSnapshot({ ...doc, name: `S${String(i)}` }, 'autosave');
    }
    expect(await storage.listSnapshots(doc.id)).toHaveLength(10);
    const projectPath = `projects/${doc.id}/project.json`;
    const stored = JSON.parse((await files.readText(projectPath)) ?? '{}') as StoredProjectFile;
    await files.writeText(
      projectPath,
      JSON.stringify({ ...stored, document: { ...doc, schemaVersion: 1 } }),
    );
    const launch = createLaunchController({
      store: createDocumentStore(createDocument({ name: 'Blank' })),
      storage,
      onProjectOpened: vi.fn(),
    });
    const launched = await storage.launch();
    expect(launched.kind).toBe('recovery-needed');
    if (launched.kind === 'recovery-needed') {
      expect(launched.migratedFromSchema).toBe(1);
    }
    await storage.saveProject({ ...doc, name: 'Upgraded' });
    const snaps = await storage.listSnapshots(doc.id);
    expect(snaps).toHaveLength(10);
    expect(snaps[9]?.reason).toBe('pre-migration');
    launch.dispose();
  });

  it('persists and parses workspace navigation preset options cleanly', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const doc = createDocument({ name: 'NavWS' });
    await storage.saveProject(doc);
    const ws = {
      ...PART,
      navigation: {
        preset: 'blender' as const,
        emulateThreeButtonMouse: true,
        zoomToCursor: false,
      },
    };
    await storage.writeWorkspace(doc.id, ws);
    expect(await storage.readWorkspace(doc.id)).toEqual(ws);
  });
});
