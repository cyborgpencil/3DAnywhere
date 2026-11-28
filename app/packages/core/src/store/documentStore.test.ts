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
  it('applies commands, undoes, redoes, and clears redo after a new command', () => {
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
  });

  it('groups multiple commands in a transaction into one undo/redo step and supports abort', () => {
    const initial = createDocument({ idGenerator: createSeqIdGenerator() });
    const store = createDocumentStore(initial);
    const xyPlaneId = getNodeChildren(initial, initial.activeComponentId)[0]?.id ?? '';
    const sub = vi.fn();
    store.subscribe(sub);

    const tx = store.beginTransaction('Draw rectangle');
    expect(store.isTransactionOpen()).toBe(true);
    expect(() => store.dispatch(renameProjectCommand('Blocked'))).toThrow();
    expect(() => store.beginTransaction('Nested')).toThrow();

    tx.apply(addNodeCommand(makeSketch('sk-1', initial.activeComponentId, xyPlaneId)));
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

    // Live document and subscribers remain untouched while transaction is open.
    expect(store.getDocument()).toEqual(initial);
    expect(sub).not.toHaveBeenCalled();
    expect(getSketchNode(tx.getScratchDocument(), 'sk-1')?.entities['p2']).toEqual({
      id: 'p2',
      kind: 'point',
      xMm: 50,
      yMm: 25,
      construction: false,
    });

    expect(tx.commit()).toBe(true);
    expect(store.isTransactionOpen()).toBe(false);
    expect(sub).toHaveBeenCalledTimes(1);
    expect(store.getHistorySnapshot().undoDepth).toBe(1);
    expect(store.getHistorySnapshot().nextUndoLabel).toBe('Draw rectangle');

    const committedDoc = store.getDocument();
    expect(getSketchNode(committedDoc, 'sk-1')?.entities['p2']).toEqual({
      id: 'p2',
      kind: 'point',
      xMm: 50,
      yMm: 25,
      construction: false,
    });

    // One undo reverts the entire transaction.
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(initial);

    // One redo reapplies the entire transaction.
    expect(store.redo()).toBe('document');
    expect(store.getDocument()).toEqual(committedDoc);

    // Aborted transaction leaves document and redo/undo stacks untouched.
    expect(store.undo()).toBe('document');
    const abortedTx = store.beginTransaction('Cancelled draw');
    abortedTx.apply(renameProjectCommand('Should Never Land'));
    abortedTx.abort();
    expect(store.isTransactionOpen()).toBe(false);
    expect(store.getDocument()).toEqual(initial);
    expect(store.canRedo()).toBe(true);
    expect(store.getHistorySnapshot().undoDepth).toBe(0);
  });

  it('aborts runTransaction on error, supports dispatchBatch, and ignores empty transactions', () => {
    const initial = createDocument({ idGenerator: createSeqIdGenerator() });
    const store = createDocumentStore(initial);

    expect(() =>
      store.runTransaction('Failing tx', (tx) => {
        tx.apply(renameProjectCommand('Partial'));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(store.isTransactionOpen()).toBe(false);
    expect(store.getDocument()).toEqual(initial);
    expect(store.canUndo()).toBe(false);

    const emptyTx = store.beginTransaction('Empty');
    expect(emptyTx.commit()).toBe(false);
    expect(store.canUndo()).toBe(false);

    expect(
      store.dispatchBatch('Batch rename', [
        renameProjectCommand('Batch 1'),
        renameNodeCommand(initial.activeComponentId, 'Main Comp'),
      ]),
    ).toBe(true);
    expect(store.getHistorySnapshot().undoDepth).toBe(1);
    expect(store.getDocument().name).toBe('Batch 1');
    expect(store.getDocument().nodes[initial.activeComponentId]?.name).toBe('Main Comp');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(initial);
  });

  it('steps back inside an active tool session before touching document undo', () => {
    const initial = createDocument({ name: 'Doc 0', idGenerator: createSeqIdGenerator() });
    const store = createDocumentStore(initial);

    store.dispatch(renameProjectCommand('Doc 1'));
    store.dispatch(renameProjectCommand('Doc 2'));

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

    const detach = store.attachSessionUndo(session.asHandler());
    expect(store.getHistorySnapshot().sessionCanUndo).toBe(true);

    // Undo steps back inside session first; document remains untouched.
    expect(store.undo()).toBe('session');
    expect(session.getState().points).toEqual([{ x: 0, y: 0 }]);
    expect(store.getDocument().name).toBe('Doc 2');

    // Redo steps forward inside session.
    expect(store.redo()).toBe('session');
    expect(session.getState().points).toEqual([
      { x: 0, y: 0 },
      { x: 40, y: 0 },
    ]);

    // Exhaust session undo -> falls through to document undo when no onExhausted cancel hook is set.
    expect(store.undo()).toBe('session');
    expect(store.undo()).toBe('session');
    expect(session.getState().points).toEqual([]);
    expect(store.undo()).toBe('document');
    expect(store.getDocument().name).toBe('Doc 1');

    // With an onExhausted hook (matching X Cancel at empty session), undo cancels session first.
    const onExhausted = vi.fn();
    const cancelSession = createSessionUndoStack<LineSessionState>({ points: [] }, { onExhausted });
    cancelSession.push('Node 1', (draft) => {
      draft.points.push({ x: 10, y: 10 });
    });
    const detachCancel = store.attachSessionUndo(cancelSession.asHandler());

    expect(store.undo()).toBe('session');
    expect(store.undo()).toBe('session-cancelled');
    expect(onExhausted).toHaveBeenCalledTimes(1);
    expect(store.getDocument().name).toBe('Doc 1');

    detachCancel();
    detach();
    expect(store.undo()).toBe('document');
    expect(store.getDocument().name).toBe('Doc 0');
  });

  it('never records camera/view changes in undo/redo or clears redo history', () => {
    const store = createDocumentStore(createDocument({ idGenerator: createSeqIdGenerator() }));
    const changeEvents: DocumentChangeEvent[] = [];
    const cameraListener = vi.fn();
    store.on('change', (ev) => changeEvents.push(ev));
    store.subscribeCamera(cameraListener);

    store.dispatch(renameProjectCommand('Step 1'));
    store.dispatch(renameProjectCommand('Step 2'));
    store.undo();
    expect(store.canRedo()).toBe(true);
    const changesBeforeCamera = changeEvents.length;

    const orbitedCamera: CameraState = {
      position: { x: 120, y: -80, z: 140 },
      target: { x: 10, y: 5, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'perspective',
      zoom: 2.5,
    };
    store.setCamera(orbitedCamera);

    expect(store.getCamera()).toEqual(orbitedCamera);
    expect(cameraListener).toHaveBeenCalledTimes(1);
    expect(changeEvents.length).toBe(changesBeforeCamera);
    expect(store.getHistorySnapshot().undoDepth).toBe(1);
    expect(store.canRedo()).toBe(true);

    // Document undo/redo preserves camera state.
    expect(store.redo()).toBe('document');
    expect(store.getDocument().name).toBe('Step 2');
    expect(store.getCamera()).toEqual(orbitedCamera);
  });

  it('fires per-node subscriptions only for affected nodes and honors maxUndoDepth', () => {
    const initial = createDocument({ idGenerator: createSeqIdGenerator() });
    const store = createDocumentStore(initial, { maxUndoDepth: 2 });
    const xyPlaneId = getNodeChildren(initial, initial.activeComponentId)[0]?.id ?? '';
    const xzPlaneId = getNodeChildren(initial, initial.activeComponentId)[1]?.id ?? '';

    const xyListener = vi.fn();
    const xzListener = vi.fn();
    const unsubXy = store.subscribeNode(xyPlaneId, xyListener);
    store.subscribeNode(xzPlaneId, xzListener);

    store.dispatch(renameNodeCommand(xyPlaneId, 'Top Plane'));
    expect(xyListener).toHaveBeenCalledTimes(1);
    expect(xzListener).not.toHaveBeenCalled();

    store.dispatch(renameProjectCommand('A'));
    store.dispatch(renameProjectCommand('B'));
    expect(store.getHistorySnapshot().undoDepth).toBe(2);

    unsubXy();
    const replacement = createDocument({ name: 'Replaced', idGenerator: createSeqIdGenerator() });
    store.replaceDocument(replacement);
    expect(xzListener).toHaveBeenCalledTimes(1);
    expect(xyListener).toHaveBeenCalledTimes(1);
    expect(store.getDocument().name).toBe('Replaced');
    expect(store.canUndo()).toBe(false);
  });
});
