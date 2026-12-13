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

  it('handles persist, atomic writes, project index, debounce/visibility autosave, 10-snap cap, recovery, and quota errors', async () => {
    // 1. Persist once + persisted/estimate
    const persistence = createMemoryStoragePersistence({
      initialPersisted: false,
      grantPersist: true,
      initialEstimate: { usageBytes: 2048, quotaBytes: 1024 * 1024 },
    });
    const storage = createProjectStorage({
      files: createMemoryFileBackend(),
      index: createMemoryIndexBackend(),
      persistence,
    });
    expect(await storage.persisted()).toBe(false);
    expect(await storage.estimate()).toEqual({ usageBytes: 2048, quotaBytes: 1024 * 1024 });
    expect(await storage.launch()).toEqual({ kind: 'first-launch', persisted: true });
    expect(persistence.getRequestCount()).toBe(1);
    expect(await storage.launch()).toEqual({ kind: 'first-launch', persisted: true });
    expect(persistence.getRequestCount()).toBe(1);
    const fallbackPersistence = createBrowserStoragePersistence(null);
    expect(await fallbackPersistence.requestPersist()).toBe(false);
    expect(await fallbackPersistence.persisted()).toBe(false);
    expect(await fallbackPersistence.estimate()).toEqual({ usageBytes: null, quotaBytes: null });

    // 2. Atomic temp-write + replace
    const atomicFiles = createMemoryFileBackend();
    const atomicStorage = createMemoryProjectStorage({ files: atomicFiles });
    const doc1 = createDocument({ name: 'Bracket' });
    await atomicStorage.saveProject(doc1);
    const log = atomicFiles.getOperationLog();
    const writeIdx = log.findIndex((op) => op.kind === 'write' && op.path.includes('.tmp-'));
    const replaceIdx = log.findIndex(
      (op) =>
        op.kind === 'replace' &&
        op.path.includes('.tmp-') &&
        op.targetPath === `projects/${doc1.id}/project.json`,
    );
    expect(writeIdx).toBeGreaterThanOrEqual(0);
    expect(replaceIdx).toBeGreaterThan(writeIdx);
    atomicFiles.setNextWriteError(new Error('Simulated power loss during temp write'));
    const atomicStore = createDocumentStore(doc1);
    atomicStore.dispatch(renameProjectCommand('Corrupted'));
    await expect(atomicStorage.saveProject(atomicStore.getDocument())).rejects.toThrow(
      'Simulated power loss',
    );
    expect((await atomicStorage.loadProject(doc1.id))?.document.name).toBe('Bracket');
    expect([...atomicFiles.dumpFiles().keys()].filter((p) => p.includes('.tmp-'))).toEqual([]);

    // 3. Index tracking and opening last project
    let clock = 1000;
    const indexStorage = createMemoryProjectStorage({ now: () => ++clock });
    const docA = createDocument({ name: 'Part A' });
    const docB = createDocument({ name: 'Part B' });
    await indexStorage.saveProject(docA);
    await indexStorage.saveProject(docB);
    const projects = await indexStorage.listProjects();
    expect(projects.map((p) => ({ id: p.id, name: p.name }))).toEqual([
      { id: docB.id, name: 'Part B' },
      { id: docA.id, name: 'Part A' },
    ]);
    expect(projects[0]?.lastOpenedAt).toBeGreaterThan(projects[1]?.lastOpenedAt ?? 0);
    const launched = await indexStorage.launch();
    expect(launched.kind).toBe('opened');
    if (launched.kind === 'opened') {
      expect(launched.project.projectId).toBe(docB.id);
      expect(launched.project.document.name).toBe('Part B');
    }

    // 4 & 5. Debounced autosave (~1s) and immediate flush on visibilitychange hidden
    try {
      vi.useFakeTimers();
      const debStorage = createMemoryProjectStorage();
      const debStore = createDocumentStore(createDocument({ name: 'Initial' }));
      const debVis = createFakeVisibilityTarget();
      const debAutosave = createAutosaveController({
        store: debStore,
        storage: debStorage,
        visibilityTarget: debVis,
      });
      debAutosave.start();
      debStore.replaceDocument(createDocument({ name: 'ResetOnly' }), 'Test reset');
      await vi.advanceTimersByTimeAsync(2000);
      expect(await debStorage.listProjects()).toHaveLength(0);

      debStore.dispatch(renameProjectCommand('Edit 1'));
      await vi.advanceTimersByTimeAsync(DEFAULT_AUTOSAVE_DEBOUNCE_MS - 1);
      expect(await debStorage.listSnapshots(debStore.getDocument().id)).toHaveLength(0);
      debStore.dispatch(renameProjectCommand('Edit 2'));
      await vi.advanceTimersByTimeAsync(DEFAULT_AUTOSAVE_DEBOUNCE_MS - 1);
      expect(await debStorage.listSnapshots(debStore.getDocument().id)).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      const snaps = await debStorage.listSnapshots(debStore.getDocument().id);
      expect(snaps).toHaveLength(1);
      expect(snaps[0]?.reason).toBe('autosave');
      expect(
        (await debStorage.loadSnapshot(debStore.getDocument().id, snaps[0]?.id ?? ''))?.document
          .name,
      ).toBe('Edit 2');
      debAutosave.stop();

      const visStorage = createMemoryProjectStorage();
      const visDoc = createDocument({ name: 'Baseline' });
      await visStorage.saveProject(visDoc);
      const visStore = createDocumentStore(visDoc);
      const visTarget = createFakeVisibilityTarget();
      const visAutosave = createAutosaveController({
        store: visStore,
        storage: visStorage,
        visibilityTarget: visTarget,
      });
      visAutosave.start();
      expect(visTarget.getAddedEventTypes()).toEqual(['visibilitychange']);
      visStore.dispatch(renameProjectCommand('Mid-edit work'));
      expect(visAutosave.isDirty()).toBe(true);
      visTarget.setState('visible');
      await Promise.resolve();
      expect(await visStorage.listSnapshots(visDoc.id)).toHaveLength(0);
      visTarget.setState('hidden');
      expect(visAutosave.isDirty()).toBe(false);
      await visAutosave.flushNow();
      const visSnaps = await visStorage.listSnapshots(visDoc.id);
      expect(visSnaps).toHaveLength(1);
      expect(visSnaps[0]?.reason).toBe('visibility-hidden');
      expect(visAutosave.isDirty()).toBe(false);
      await vi.advanceTimersByTimeAsync(DEFAULT_AUTOSAVE_DEBOUNCE_MS + 50);
      expect(await visStorage.listSnapshots(visDoc.id)).toHaveLength(1);
      visAutosave.stop();
      expect(visTarget.listenerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }

    // 6. Snapshot cap of 10 with oldest eviction
    let snapClock = 100;
    const capFiles = createMemoryFileBackend();
    const capStorage = createMemoryProjectStorage({ files: capFiles, now: () => ++snapClock });
    const capDoc = createDocument({ name: 'Cap Test' });
    const capStore = createDocumentStore(capDoc);
    for (let i = 1; i <= 12; i += 1) {
      capStore.dispatch(renameProjectCommand(`Rev ${String(i)}`));
      await capStorage.writeSnapshot(capStore.getDocument(), 'autosave', capDoc);
    }
    const capSnaps = await capStorage.listSnapshots(capDoc.id);
    expect(capSnaps).toHaveLength(MAX_SNAPSHOTS_PER_PROJECT);
    expect(capSnaps[0]?.sequence).toBe(3);
    expect(capSnaps[9]?.sequence).toBe(12);
    expect(await capFiles.list(`projects/${capDoc.id}/snapshots`)).toHaveLength(
      MAX_SNAPSHOTS_PER_PROJECT + 1,
    );
    expect(await capStorage.loadSnapshot(capDoc.id, 'snap-000001-101')).toBeNull();

    // 7. Restore and Discard recovery on launch
    const recFiles = createMemoryFileBackend();
    const recIndex = createMemoryIndexBackend();
    const recPersist = createMemoryStoragePersistence();
    const initialDoc = createDocument({ name: 'Acknowledged Part' });
    const store1 = createDocumentStore(initialDoc);
    const storage1 = createProjectStorage({
      files: recFiles,
      index: recIndex,
      persistence: recPersist,
    });
    await storage1.saveProject(initialDoc);
    const recVis = createFakeVisibilityTarget();
    const launch1 = createLaunchController({
      store: store1,
      storage: storage1,
      visibilityTarget: recVis,
    });
    launch1.connect();
    await launch1.start();
    store1.dispatch(renameProjectCommand('Unsaved Interrupted Edit'));
    recVis.setState('hidden');
    await launch1.flushAutosave();
    launch1.dispose();

    const storeRestore = createDocumentStore();
    const launchRestore = createLaunchController({
      store: storeRestore,
      storage: createProjectStorage({ files: recFiles, index: recIndex, persistence: recPersist }),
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
    const launchAfterRestore = createLaunchController({
      store: createDocumentStore(),
      storage: createProjectStorage({ files: recFiles, index: recIndex, persistence: recPersist }),
      visibilityTarget: createFakeVisibilityTarget(),
    });
    await launchAfterRestore.start();
    expect(launchAfterRestore.getSnapshot().status).toBe('ready');
    launchRestore.dispose();
    launchAfterRestore.dispose();

    const files2 = createMemoryFileBackend();
    const storage2 = createProjectStorage({
      files: files2,
      index: createMemoryIndexBackend(),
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

    // 8. QuotaExceededError callback and safe saves
    const qFiles = createMemoryFileBackend();
    const quotaEvents: StorageFullEvent[] = [];
    const qStorage = createMemoryProjectStorage({
      files: qFiles,
      onStorageFull: (ev) => {
        quotaEvents.push(ev);
      },
    });
    const qDoc = createDocument({ name: 'Safe Baseline' });
    await qStorage.saveProject(qDoc);
    qFiles.setQuotaExceeded(true);
    const qLaunch = createLaunchController({
      store: createDocumentStore(qDoc),
      storage: qStorage,
      visibilityTarget: createFakeVisibilityTarget(),
    });
    await expect(
      qStorage.writeSnapshot({ ...qDoc, name: 'Overflow' }, 'autosave'),
    ).rejects.toBeInstanceOf(StorageQuotaError);
    expect(quotaEvents).toHaveLength(1);
    expect(quotaEvents[0]?.operation).toBe('write-snapshot');
    expect(qLaunch.getSnapshot().storageFull?.operation).toBe('write-snapshot');
    await expect(qLaunch.saveBeforeReload()).rejects.toBeInstanceOf(StorageQuotaError);
    expect((await qStorage.loadProject(qDoc.id))?.document.name).toBe('Safe Baseline');
    qLaunch.dismissStorageFull();
    expect(qLaunch.getSnapshot().storageFull).toBeNull();
    qLaunch.dispose();

    // 9. overwriteProject wipes prior snapshots, resets sequence, and cancels pending autosave
    const owFiles = createMemoryFileBackend();
    const owStorage = createMemoryProjectStorage({ files: owFiles });
    const baseDoc = createDocument({ name: 'Bracket Mount' });
    await owStorage.saveProject(baseDoc);
    await owStorage.writeWorkspace(baseDoc.id, { mode: 'part', camera: undefined } as never);
    await owStorage.writeThumbnail(baseDoc.id, new Uint8Array([1, 2, 3]));
    await owStorage.writeSnapshot({ ...baseDoc, name: 'Bracket Mount v2' }, 'autosave', baseDoc);
    await owStorage.writeSnapshot({ ...baseDoc, name: 'Bracket Mount v3' }, 'autosave', baseDoc);
    expect(await owStorage.listSnapshots(baseDoc.id)).toHaveLength(2);

    const owDoc = {
      ...baseDoc,
      name: 'Bracket Mount',
      units: { ...baseDoc.units, displayUnit: 'in' as const },
    };
    const owSaved = await owStorage.overwriteProject(owDoc, { clearAttachments: true });
    expect(owSaved.acknowledgedSequence).toBe(0);
    expect(await owStorage.listSnapshots(baseDoc.id)).toHaveLength(0);
    expect(await owStorage.readThumbnail(baseDoc.id)).toBeNull();
    expect(await owStorage.readWorkspace(baseDoc.id)).toBeNull();
    expect((await owStorage.loadProject(baseDoc.id))?.document.units.displayUnit).toBe('in');

    const relaunch = createLaunchController({
      store: createDocumentStore(),
      storage: owStorage,
      visibilityTarget: createFakeVisibilityTarget(),
    });
    await relaunch.start();
    expect(relaunch.getSnapshot().status).toBe('ready');
    expect(relaunch.getSnapshot().recovery).toBeNull();
    expect(relaunch.getSnapshot().activeProjectId).toBe(baseDoc.id);
    relaunch.dispose();

    const freshSnap = await owStorage.writeSnapshot(owDoc, 'autosave', owDoc);
    expect(freshSnap.sequence).toBe(1);

    const storeReset = createDocumentStore(owDoc);
    const launchReset = createLaunchController({
      store: storeReset,
      storage: owStorage,
      debounceMs: 10,
      visibilityTarget: createFakeVisibilityTarget(),
    });
    launchReset.connect();
    await launchReset.start();
    storeReset.dispatch(renameProjectCommand('Stale Before Reset'));
    storeReset.replaceDocument({ ...owDoc, name: 'After Overwrite' }, 'reset');
    await launchReset.cancelPendingAutosave?.();
    await new Promise((r) => setTimeout(r, 25));
    expect((await owStorage.listSnapshots(baseDoc.id)).length).toBe(1);
    launchReset.dispose();
  });

  it('overwriteProject purges leftover files even when snapshots/manifest.json is corrupt', async () => {
    const files = createMemoryFileBackend();
    const index = createMemoryIndexBackend();
    const storage = createProjectStorage({
      files,
      index,
      persistence: createMemoryStoragePersistence(),
    });
    const doc = createDocument();
    await storage.saveProject(doc);
    await files.writeText(`projects/${doc.id}/snapshots/snap-stale.json`, '{}');
    await files.writeText(`projects/${doc.id}/snapshots/manifest.json`, '{not-valid-json');

    await storage.overwriteProject({ ...doc, name: 'Clean Overwrite' }, { clearAttachments: true });
    expect(await storage.listSnapshots(doc.id)).toEqual([]);
    expect(await files.list(`projects/${doc.id}/snapshots`)).toEqual(['manifest.json']);
  });
});
