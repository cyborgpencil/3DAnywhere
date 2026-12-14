import { describe, expect, it, vi } from 'vitest';
import {
  addNodeCommand,
  addSketchEntityCommand,
  createCommand,
  createDocument,
  createDocumentStore,
  createSessionUndoStack,
  getNodeChildren,
  getSketchNode,
  renameNodeCommand,
  renameProjectCommand,
  setDisplayUnitCommand,
  updateSketchPointCommand,
  type CameraState,
  type DocumentChangeEvent,
  type SketchNode,
} from '@3da/core';

function createSeqIdGenerator() {
  let seq = 0;
  return () => {
    seq += 1;
    return `node-${String(seq)}`;
  };
}

function makeSketch(id: string, parentId: string, planeId: string): SketchNode {
  return {
    id,
    kind: 'sketch',
    name: 'Sketch 1',
    parentId,
    visible: true,
    locked: false,
    planeId,
    entities: {},
    dimensions: {},
    constraints: {},
  };
}

describe('DocumentStore, transactions, undo/redo, and session undo', () => {
  it('supports commands, transactions/abort, session undo, non-undoable camera, and per-node subscriptions', () => {
    const initial = createDocument({ name: 'Part A', idGenerator: createSeqIdGenerator() });
    const store = createDocumentStore(initial);

    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
    expect(store.undo()).toBe('noop');
    expect(store.redo()).toBe('noop');

    expect(store.dispatch(renameProjectCommand('Part B'))).toBe(true);
    expect(store.dispatch(setDisplayUnitCommand('in'))).toBe(true);
    // No-op command should not enter undo history.
    expect(store.dispatch(createCommand('noop', 'No-op', () => undefined))).toBe(false);

    expect(store.getHistorySnapshot().undoDepth).toBe(2);
    expect(store.getDocument().name).toBe('Part B');
    expect(store.getDocument().units.displayUnit).toBe('in');

    expect(store.undo()).toBe('document');
    expect(store.getDocument().units.displayUnit).toBe('mm');
    expect(store.getDocument().name).toBe('Part B');
    expect(store.canRedo()).toBe(true);

    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(initial);
    expect(store.getHistorySnapshot().redoDepth).toBe(2);

    expect(store.redo()).toBe('document');
    expect(store.getDocument().name).toBe('Part B');

    // A new command clears the redo stack.
    expect(store.dispatch(renameProjectCommand('Part C'))).toBe(true);
    expect(store.canRedo()).toBe(false);
    expect(store.getHistorySnapshot().redoDepth).toBe(0);
    expect(store.redo()).toBe('noop');

    expect(store.undo()).toBe('document');
    expect(store.getDocument().name).toBe('Part B');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(initial);

    // Transactions, single-step undo/redo, and abort
    const txInitial = createDocument({ idGenerator: createSeqIdGenerator() });
    const txStore = createDocumentStore(txInitial);
    const xyPlaneId = getNodeChildren(txInitial, txInitial.activeComponentId)[0]?.id ?? '';
    const sub = vi.fn();
    txStore.subscribe(sub);

    const tx = txStore.beginTransaction('Draw rectangle');
    expect(txStore.isTransactionOpen()).toBe(true);
    expect(() => txStore.dispatch(renameProjectCommand('Blocked'))).toThrow();
    expect(() => txStore.beginTransaction('Nested')).toThrow();

    tx.apply(addNodeCommand(makeSketch('sk-1', txInitial.activeComponentId, xyPlaneId)));
    tx.apply(
      addSketchEntityCommand('sk-1', {
        id: 'p1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
    );
    tx.apply(
      addSketchEntityCommand('sk-1', {
        id: 'p2',
        kind: 'point',
        xMm: 40,
        yMm: 20,
        construction: false,
      }),
    );
    tx.apply(updateSketchPointCommand('sk-1', 'p2', 50, 25));

    expect(txStore.getDocument()).toEqual(txInitial);
    expect(sub).not.toHaveBeenCalled();
    expect(getSketchNode(tx.getScratchDocument(), 'sk-1')?.entities['p2']).toEqual({
      id: 'p2',
      kind: 'point',
      xMm: 50,
      yMm: 25,
      construction: false,
    });

    expect(tx.commit()).toBe(true);
    expect(txStore.isTransactionOpen()).toBe(false);
    expect(sub).toHaveBeenCalledTimes(1);
    expect(txStore.getHistorySnapshot().undoDepth).toBe(1);
    expect(txStore.getHistorySnapshot().nextUndoLabel).toBe('Draw rectangle');

    const committedDoc = txStore.getDocument();
    expect(getSketchNode(committedDoc, 'sk-1')?.entities['p2']).toEqual({
      id: 'p2',
      kind: 'point',
      xMm: 50,
      yMm: 25,
      construction: false,
    });

    expect(txStore.undo()).toBe('document');
    expect(txStore.getDocument()).toEqual(txInitial);
    expect(txStore.redo()).toBe('document');
    expect(txStore.getDocument()).toEqual(committedDoc);

    expect(txStore.undo()).toBe('document');
    const abortedTx = txStore.beginTransaction('Cancelled draw');
    abortedTx.apply(renameProjectCommand('Should Never Land'));
    abortedTx.abort();
    expect(txStore.isTransactionOpen()).toBe(false);
    expect(txStore.getDocument()).toEqual(txInitial);
    expect(txStore.canRedo()).toBe(true);
    expect(txStore.getHistorySnapshot().undoDepth).toBe(0);

    // runTransaction error abort, dispatchBatch, empty transaction
    const errInitial = createDocument({ idGenerator: createSeqIdGenerator() });
    const errStore = createDocumentStore(errInitial);
    expect(() =>
      errStore.runTransaction('Failing tx', (t) => {
        t.apply(renameProjectCommand('Partial'));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(errStore.isTransactionOpen()).toBe(false);
    expect(errStore.getDocument()).toEqual(errInitial);
    expect(errStore.canUndo()).toBe(false);

    const emptyTx = errStore.beginTransaction('Empty');
    expect(emptyTx.commit()).toBe(false);
    expect(errStore.canUndo()).toBe(false);

    expect(
      errStore.dispatchBatch('Batch rename', [
        renameProjectCommand('Batch 1'),
        renameNodeCommand(errInitial.activeComponentId, 'Main Comp'),
      ]),
    ).toBe(true);
    expect(errStore.getHistorySnapshot().undoDepth).toBe(1);
    expect(errStore.getDocument().name).toBe('Batch 1');
    expect(errStore.getDocument().nodes[errInitial.activeComponentId]?.name).toBe('Main Comp');
    expect(errStore.undo()).toBe('document');
    expect(errStore.getDocument()).toEqual(errInitial);

    // Session undo before document undo
    const sessInitial = createDocument({ name: 'Doc 0', idGenerator: createSeqIdGenerator() });
    const sessStore = createDocumentStore(sessInitial);
    sessStore.dispatch(renameProjectCommand('Doc 1'));
    sessStore.dispatch(renameProjectCommand('Doc 2'));

    type LineSessionState = {
      readonly points: readonly { readonly x: number; readonly y: number }[];
    };
    const session = createSessionUndoStack<LineSessionState>({ points: [] });
    session.push('First node', (draft) => {
      draft.points.push({ x: 0, y: 0 });
    });
    session.push('Second node', (draft) => {
      draft.points.push({ x: 40, y: 0 });
    });

    const detach = sessStore.attachSessionUndo(session.asHandler());
    expect(sessStore.getHistorySnapshot().sessionCanUndo).toBe(true);
    expect(sessStore.undo()).toBe('session');
    expect(session.getState().points).toEqual([{ x: 0, y: 0 }]);
    expect(sessStore.getDocument().name).toBe('Doc 2');
    expect(sessStore.redo()).toBe('session');
    expect(session.getState().points).toEqual([
      { x: 0, y: 0 },
      { x: 40, y: 0 },
    ]);
    expect(sessStore.undo()).toBe('session');
    expect(sessStore.undo()).toBe('session');
    expect(session.getState().points).toEqual([]);
    expect(sessStore.undo()).toBe('document');
    expect(sessStore.getDocument().name).toBe('Doc 1');

    const onExhausted = vi.fn();
    const cancelSession = createSessionUndoStack<LineSessionState>({ points: [] }, { onExhausted });
    cancelSession.push('Node 1', (draft) => {
      draft.points.push({ x: 10, y: 10 });
    });
    const detachCancel = sessStore.attachSessionUndo(cancelSession.asHandler());
    expect(sessStore.undo()).toBe('session');
    expect(sessStore.undo()).toBe('session-cancelled');
    expect(onExhausted).toHaveBeenCalledTimes(1);
    expect(sessStore.getDocument().name).toBe('Doc 1');

    detachCancel();
    detach();
    expect(sessStore.undo()).toBe('document');
    expect(sessStore.getDocument().name).toBe('Doc 0');

    // Camera changes never enter undo/redo
    const camStore = createDocumentStore(createDocument({ idGenerator: createSeqIdGenerator() }));
    const changeEvents: DocumentChangeEvent[] = [];
    const cameraListener = vi.fn();
    camStore.on('change', (ev) => changeEvents.push(ev));
    camStore.subscribeCamera(cameraListener);
    camStore.dispatch(renameProjectCommand('Step 1'));
    camStore.dispatch(renameProjectCommand('Step 2'));
    camStore.undo();
    expect(camStore.canRedo()).toBe(true);
    const changesBeforeCamera = changeEvents.length;

    const orbitedCamera: CameraState = {
      position: { x: 120, y: -80, z: 140 },
      target: { x: 10, y: 5, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'perspective',
      zoom: 2.5,
    };
    camStore.setCamera(orbitedCamera);
    expect(camStore.getCamera()).toEqual(orbitedCamera);
    expect(cameraListener).toHaveBeenCalledTimes(1);
    expect(changeEvents.length).toBe(changesBeforeCamera);
    expect(camStore.getHistorySnapshot().undoDepth).toBe(1);
    expect(camStore.canRedo()).toBe(true);
    expect(camStore.redo()).toBe('document');
    expect(camStore.getDocument().name).toBe('Step 2');
    expect(camStore.getCamera()).toEqual(orbitedCamera);

    // Per-node subscriptions and maxUndoDepth
    const subInitial = createDocument({ idGenerator: createSeqIdGenerator() });
    const subStore = createDocumentStore(subInitial, { maxUndoDepth: 2 });
    const subXyPlaneId = getNodeChildren(subInitial, subInitial.activeComponentId)[0]?.id ?? '';
    const subXzPlaneId = getNodeChildren(subInitial, subInitial.activeComponentId)[1]?.id ?? '';
    const xyListener = vi.fn();
    const xzListener = vi.fn();
    const unsubXy = subStore.subscribeNode(subXyPlaneId, xyListener);
    subStore.subscribeNode(subXzPlaneId, xzListener);

    subStore.dispatch(renameNodeCommand(subXyPlaneId, 'Top Plane'));
    expect(xyListener).toHaveBeenCalledTimes(1);
    expect(xzListener).not.toHaveBeenCalled();

    subStore.dispatch(renameProjectCommand('A'));
    subStore.dispatch(renameProjectCommand('B'));
    expect(subStore.getHistorySnapshot().undoDepth).toBe(2);

    unsubXy();
    const replacement = createDocument({ name: 'Replaced', idGenerator: createSeqIdGenerator() });
    subStore.replaceDocument(replacement);
    expect(xzListener).toHaveBeenCalledTimes(1);
    expect(xyListener).toHaveBeenCalledTimes(1);
    expect(subStore.getDocument().name).toBe('Replaced');
    expect(subStore.canUndo()).toBe(false);
  });

  it('supports applyTransient without touching undo/redo stacks and preserves HistoryEntryMeta', () => {
    const initial = createDocument({ name: 'Meta Part', idGenerator: createSeqIdGenerator() });
    const store = createDocumentStore(initial);
    const events: DocumentChangeEvent[] = [];
    store.on('change', (ev) => events.push(ev));

    let activeMode: 'part' | 'sketch' | 'materials' = 'part';
    store.setHistoryMetaProvider(({ nextDocument }) => ({
      modeId: activeMode,
      beforeModeId: activeMode,
      activeSketchId: nextDocument.activeSketchId,
      activeComponentId: nextDocument.activeComponentId,
    }));

    expect(store.dispatch(renameProjectCommand('Step 1'))).toBe(true);
    activeMode = 'materials';
    expect(store.dispatchBatch('Step 2', [renameProjectCommand('Step 2')])).toBe(true);
    expect(store.undo()).toBe('document');
    expect(events[events.length - 1]?.meta?.modeId).toBe('materials');
    expect(store.canRedo()).toBe(true);

    // Transient updates never push to undoStack and never wipe redoStack.
    const depthBefore = store.getHistorySnapshot().undoDepth;
    expect(store.applyTransient(renameProjectCommand('Transient Name'))).toBe(true);
    expect(store.getDocument().name).toBe('Transient Name');
    expect(store.getHistorySnapshot().undoDepth).toBe(depthBefore);
    expect(store.canRedo()).toBe(true);
    expect(events[events.length - 1]?.source).toBe('transient');

    expect(store.redo()).toBe('document');
    expect(events[events.length - 1]?.meta?.modeId).toBe('materials');
  });

  it('coalesces camera notifications to at most once per frame when batchCameraNotify is enabled', () => {
    const pending: Array<() => void> = [];
    const camStore = createDocumentStore(createDocument({ idGenerator: createSeqIdGenerator() }), {
      batchCameraNotify: true,
      requestCameraFrame: (cb) => {
        pending.push(cb);
        return pending.length;
      },
      cancelCameraFrame: () => undefined,
    });

    const initialCam = camStore.getCamera();
    const cameraListener = vi.fn();
    const camEvents: Array<{ zoom: number; prevZoom: number }> = [];
    camStore.subscribeCamera(cameraListener);
    camStore.on('camera', ({ camera, previousCamera }) => {
      camEvents.push({ zoom: camera.zoom, prevZoom: previousCamera.zoom });
    });

    for (let i = 1; i <= 5; i += 1) {
      camStore.setCamera({ ...initialCam, zoom: initialCam.zoom + i });
    }

    // Store camera updates synchronously on every call, while listeners wait for the frame flush.
    expect(camStore.getCamera().zoom).toBe(initialCam.zoom + 5);
    expect(pending).toHaveLength(1);
    expect(cameraListener).not.toHaveBeenCalled();

    pending.shift()?.();
    expect(cameraListener).toHaveBeenCalledTimes(1);
    expect(camEvents).toEqual([{ zoom: initialCam.zoom + 5, prevZoom: initialCam.zoom }]);

    camStore.setCamera({ ...initialCam, zoom: 10 });
    expect(pending).toHaveLength(1);
    camStore.flushCameraNotifications();
    expect(cameraListener).toHaveBeenCalledTimes(2);
    expect(camEvents).toHaveLength(2);
    expect(camEvents[1]).toEqual({ zoom: 10, prevZoom: initialCam.zoom + 5 });

    // Opt-in per-call batching with shouldBatchCameraNotify keeps discrete setCamera synchronous.
    const selectivePending: Array<() => void> = [];
    const selectiveStore = createDocumentStore(
      createDocument({ idGenerator: createSeqIdGenerator() }),
      {
        shouldBatchCameraNotify: () => true,
        requestCameraFrame: (cb) => {
          selectivePending.push(cb);
          return selectivePending.length;
        },
        cancelCameraFrame: () => undefined,
      },
    );
    const selectiveListener = vi.fn();
    selectiveStore.subscribeCamera(selectiveListener);
    const baseCam = selectiveStore.getCamera();
    selectiveStore.setCamera({ ...baseCam, zoom: 2 }, { batch: true });
    selectiveStore.setCamera({ ...baseCam, zoom: 3 }, { batch: true });
    expect(selectivePending).toHaveLength(1);
    expect(selectiveListener).not.toHaveBeenCalled();
    selectiveStore.setCamera({ ...baseCam, projection: 'perspective' });
    expect(selectiveListener).toHaveBeenCalledTimes(1);
  });
});
