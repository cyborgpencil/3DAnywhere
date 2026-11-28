import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocument, createDocumentStore, renameProjectCommand } from '@3da/core';
import {
  DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  MAX_SNAPSHOTS_PER_PROJECT,
  StorageQuotaError,
  createAutosaveController,
  createBrowserStoragePersistence,
  createLaunchController,
  createMemoryFileBackend,
  createMemoryIndexBackend,
  createMemoryProjectStorage,
  createMemoryStoragePersistence,
  createProjectStorage,
  type StorageFullEvent,
  type VisibilityTarget,
} from '../index';

function createFakeVisibilityTarget() {
  let state: DocumentVisibilityState = 'visible';
  const listeners = new Set<() => void>();
  const addedTypes: string[] = [];

  const target: VisibilityTarget & {
    readonly setState: (next: DocumentVisibilityState) => void;
    readonly getAddedEventTypes: () => readonly string[];
    readonly listenerCount: () => number;
  } = {
    get visibilityState() {
      return state;
    },
    addEventListener: (type, listener) => {
      addedTypes.push(type);
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
    setState: (next) => {
      state = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    getAddedEventTypes: () => [...addedTypes],
    listenerCount: () => listeners.size,
  };

  return target;
}

describe('packages/io storage & recovery', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('requests navigator.storage.persist() on first launch only and exposes persisted()/estimate()', async () => {
    const persistence = createMemoryStoragePersistence({
      initialPersisted: false,
      grantPersist: true,
      initialEstimate: { usageBytes: 2048, quotaBytes: 1024 * 1024 },
    });
    const files = createMemoryFileBackend();
    const index = createMemoryIndexBackend();
    const storage = createProjectStorage({ files, index, persistence });

    expect(await storage.persisted()).toBe(false);
    expect(await storage.estimate()).toEqual({ usageBytes: 2048, quotaBytes: 1024 * 1024 });

    const first = await storage.launch();
    expect(first).toEqual({ kind: 'first-launch', persisted: true });
    expect(persistence.getRequestCount()).toBe(1);
    expect(await storage.persisted()).toBe(true);

    const second = await storage.launch();
    expect(second).toEqual({ kind: 'first-launch', persisted: true });
    expect(persistence.getRequestCount()).toBe(1);

    const fallbackPersistence = createBrowserStoragePersistence(null);
    expect(await fallbackPersistence.requestPersist()).toBe(false);
    expect(await fallbackPersistence.persisted()).toBe(false);
    expect(await fallbackPersistence.estimate()).toEqual({ usageBytes: null, quotaBytes: null });
  });

  it('uses atomic temp-write then replace and keeps target intact on failed temp write', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const doc1 = createDocument({ name: 'Bracket' });
    await storage.saveProject(doc1);

    const log = files.getOperationLog();
    const writeIdx = log.findIndex((op) => op.kind === 'write' && op.path.includes('.tmp-'));
    const replaceIdx = log.findIndex(
      (op) =>
        op.kind === 'replace' &&
        op.path.includes('.tmp-') &&
        op.targetPath === `projects/${doc1.id}/project.json`,
    );
    expect(writeIdx).toBeGreaterThanOrEqual(0);
    expect(replaceIdx).toBeGreaterThan(writeIdx);

    files.setNextWriteError(new Error('Simulated power loss during temp write'));
    const store = createDocumentStore(doc1);
    store.dispatch(renameProjectCommand('Corrupted'));
    await expect(storage.saveProject(store.getDocument())).rejects.toThrow('Simulated power loss');

    const loaded = await storage.loadProject(doc1.id);
    expect(loaded?.document.name).toBe('Bracket');
    const leftoverTemps = [...files.dumpFiles().keys()].filter((p) => p.includes('.tmp-'));
    expect(leftoverTemps).toEqual([]);
  });

  it('tracks index entries (id, name, lastOpenedAt) and opens the last project on later launches', async () => {
    let clock = 1000;
    const storage = createMemoryProjectStorage({ now: () => ++clock });
    const docA = createDocument({ name: 'Part A' });
    const docB = createDocument({ name: 'Part B' });

    await storage.saveProject(docA);
    await storage.saveProject(docB);

    const projects = await storage.listProjects();
    expect(projects.map((p) => ({ id: p.id, name: p.name }))).toEqual([
      { id: docB.id, name: 'Part B' },
      { id: docA.id, name: 'Part A' },
    ]);
    expect(projects[0]?.lastOpenedAt).toBeGreaterThan(projects[1]?.lastOpenedAt ?? 0);

    const launched = await storage.launch();
    expect(launched.kind).toBe('opened');
    if (launched.kind === 'opened') {
      expect(launched.project.projectId).toBe(docB.id);
      expect(launched.project.document.name).toBe('Part B');
    }
  });

  it('debounces snapshots ~1s after committed commands and ignores reset events', async () => {
    vi.useFakeTimers();
    const storage = createMemoryProjectStorage();
    const doc = createDocument({ name: 'Initial' });
    const store = createDocumentStore(doc);
    const visibility = createFakeVisibilityTarget();
    const autosave = createAutosaveController({
      store,
      storage,
      visibilityTarget: visibility,
    });
    autosave.start();

    store.replaceDocument(createDocument({ name: 'ResetOnly' }), 'Test reset');
    await vi.advanceTimersByTimeAsync(2000);
    expect(await storage.listProjects()).toHaveLength(0);

    store.dispatch(renameProjectCommand('Edit 1'));
    await vi.advanceTimersByTimeAsync(DEFAULT_AUTOSAVE_DEBOUNCE_MS - 1);
    expect(await storage.listSnapshots(store.getDocument().id)).toHaveLength(0);

    store.dispatch(renameProjectCommand('Edit 2'));
    await vi.advanceTimersByTimeAsync(DEFAULT_AUTOSAVE_DEBOUNCE_MS - 1);
    expect(await storage.listSnapshots(store.getDocument().id)).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    const snaps = await storage.listSnapshots(store.getDocument().id);
    expect(snaps).toHaveLength(1);
    expect(snaps[0]?.reason).toBe('autosave');
    const loadedSnap = await storage.loadSnapshot(store.getDocument().id, snaps[0]?.id ?? '');
    expect(loadedSnap?.document.name).toBe('Edit 2');

    autosave.stop();
  });

  it('writes immediately on visibilitychange hidden and never uses unload/pagehide', async () => {
    vi.useFakeTimers();
    const storage = createMemoryProjectStorage();
    const doc = createDocument({ name: 'Baseline' });
    await storage.saveProject(doc);

    const store = createDocumentStore(doc);
    const visibility = createFakeVisibilityTarget();
    const autosave = createAutosaveController({
      store,
      storage,
      visibilityTarget: visibility,
    });
    autosave.start();

    expect(visibility.getAddedEventTypes()).toEqual(['visibilitychange']);

    store.dispatch(renameProjectCommand('Mid-edit work'));
    expect(autosave.isDirty()).toBe(true);

    // Visible state does not flush.
    visibility.setState('visible');
    await Promise.resolve();
    expect(await storage.listSnapshots(doc.id)).toHaveLength(0);

    // Hidden flushes immediately without waiting for the 1s debounce.
    visibility.setState('hidden');
    expect(autosave.isDirty()).toBe(false);
    await autosave.flushNow();

    const snaps = await storage.listSnapshots(doc.id);
    expect(snaps).toHaveLength(1);
    expect(snaps[0]?.reason).toBe('visibility-hidden');
    expect(autosave.isDirty()).toBe(false);

    // Debounce timer was cancelled, so advancing 1s produces no duplicate snapshot.
    await vi.advanceTimersByTimeAsync(DEFAULT_AUTOSAVE_DEBOUNCE_MS + 50);
    expect(await storage.listSnapshots(doc.id)).toHaveLength(1);

    autosave.stop();
    expect(visibility.listenerCount()).toBe(0);
  });

  it('caps snapshots at 10 per project and evicts the oldest files', async () => {
    let clock = 100;
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files, now: () => ++clock });
    const doc = createDocument({ name: 'Cap Test' });
    const store = createDocumentStore(doc);

    for (let i = 1; i <= 12; i += 1) {
      store.dispatch(renameProjectCommand(`Rev ${String(i)}`));
      await storage.writeSnapshot(store.getDocument(), 'autosave', doc);
    }

    const snaps = await storage.listSnapshots(doc.id);
    expect(snaps).toHaveLength(MAX_SNAPSHOTS_PER_PROJECT);
    expect(snaps[0]?.sequence).toBe(3);
    expect(snaps[9]?.sequence).toBe(12);

    const storedSnapFiles = await files.list(`projects/${doc.id}/snapshots`);
    // 10 snapshot files + manifest.json = 11 files
    expect(storedSnapFiles).toHaveLength(MAX_SNAPSHOTS_PER_PROJECT + 1);
    expect(await storage.loadSnapshot(doc.id, 'snap-000001-101')).toBeNull();
  });

  it('handles Restore and Discard on launch after an interrupted visibilitychange snapshot', async () => {
    const files = createMemoryFileBackend();
    const index = createMemoryIndexBackend();
    const persistence = createMemoryStoragePersistence();

    const initialDoc = createDocument({ name: 'Acknowledged Part' });
    const store1 = createDocumentStore(initialDoc);
    const storage1 = createProjectStorage({ files, index, persistence });
    await storage1.saveProject(initialDoc);

    const visibility = createFakeVisibilityTarget();
    const launch1 = createLaunchController({
      store: store1,
      storage: storage1,
      visibilityTarget: visibility,
    });
    launch1.connect();
    await launch1.start();

    store1.dispatch(renameProjectCommand('Unsaved Interrupted Edit'));
    visibility.setState('hidden');
    await launch1.flushAutosave();
    launch1.dispose();

    // Test Restore branch on next launch.
    const storeRestore = createDocumentStore();
    const storageRestore = createProjectStorage({ files, index, persistence });
    const launchRestore = createLaunchController({
      store: storeRestore,
      storage: storageRestore,
      visibilityTarget: createFakeVisibilityTarget(),
    });
    await launchRestore.start();
    expect(launchRestore.getSnapshot().status).toBe('recovery-needed');
    expect(launchRestore.getSnapshot().recovery?.snapshot.document.name).toBe(
      'Unsaved Interrupted Edit',
    );
    expect(storeRestore.getDocument().name).toBe('Acknowledged Part');

    await launchRestore.restoreRecovery();
    expect(launchRestore.getSnapshot().status).toBe('ready');
    expect(launchRestore.getSnapshot().recovery).toBeNull();
    expect(storeRestore.getDocument().name).toBe('Unsaved Interrupted Edit');

    // Subsequent launch opens cleanly without prompting again.
    const launchAfterRestore = createLaunchController({
      store: createDocumentStore(),
      storage: createProjectStorage({ files, index, persistence }),
      visibilityTarget: createFakeVisibilityTarget(),
    });
    await launchAfterRestore.start();
    expect(launchAfterRestore.getSnapshot().status).toBe('ready');
    launchRestore.dispose();
    launchAfterRestore.dispose();

    // Now simulate another interrupted edit and test Discard branch.
    const files2 = createMemoryFileBackend();
    const index2 = createMemoryIndexBackend();
    const storage2 = createProjectStorage({
      files: files2,
      index: index2,
      persistence: createMemoryStoragePersistence(),
    });
    await storage2.saveProject(initialDoc);
    await storage2.writeSnapshot(
      { ...initialDoc, name: 'Interrupted Draft' },
      'visibility-hidden',
      initialDoc,
    );

    const storeDiscard = createDocumentStore();
    const launchDiscard = createLaunchController({
      store: storeDiscard,
      storage: storage2,
      visibilityTarget: createFakeVisibilityTarget(),
    });
    await launchDiscard.start();
    expect(launchDiscard.getSnapshot().status).toBe('recovery-needed');

    await launchDiscard.discardRecovery();
    expect(launchDiscard.getSnapshot().status).toBe('ready');
    expect(storeDiscard.getDocument().name).toBe('Acknowledged Part');

    const launchAfterDiscard = createLaunchController({
      store: createDocumentStore(),
      storage: storage2,
      visibilityTarget: createFakeVisibilityTarget(),
    });
    await launchAfterDiscard.start();
    expect(launchAfterDiscard.getSnapshot().status).toBe('ready');
    expect(launchAfterDiscard.getSnapshot().recovery).toBeNull();
    launchDiscard.dispose();
    launchAfterDiscard.dispose();
  });

  it('surfaces QuotaExceededError through storage-full callback and keeps existing saves safe', async () => {
    const files = createMemoryFileBackend();
    const quotaEvents: StorageFullEvent[] = [];
    const storage = createMemoryProjectStorage({
      files,
      onStorageFull: (ev) => {
        quotaEvents.push(ev);
      },
    });

    const doc = createDocument({ name: 'Safe Baseline' });
    await storage.saveProject(doc);

    files.setQuotaExceeded(true);
    const store = createDocumentStore(doc);
    const launch = createLaunchController({
      store,
      storage,
      visibilityTarget: createFakeVisibilityTarget(),
    });

    await expect(
      storage.writeSnapshot({ ...doc, name: 'Overflow' }, 'autosave'),
    ).rejects.toBeInstanceOf(StorageQuotaError);
    expect(quotaEvents).toHaveLength(1);
    expect(quotaEvents[0]?.operation).toBe('write-snapshot');
    expect(launch.getSnapshot().storageFull?.operation).toBe('write-snapshot');

    await expect(launch.saveBeforeReload()).rejects.toBeInstanceOf(StorageQuotaError);
    expect((await storage.loadProject(doc.id))?.document.name).toBe('Safe Baseline');

    launch.dismissStorageFull();
    expect(launch.getSnapshot().storageFull).toBeNull();
    launch.dispose();
  });
});
