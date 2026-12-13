import { applyStatePatches, type Patch } from '../commands/immer';
import type { Command, HistoryEntry, HistoryEntryMeta } from '../commands/types';
import { createDefaultCamera, createDocument } from '../document/factory';
import type { NodeId } from '../document/ids';
import type { CameraState, ProjectDocument } from '../document/types';
import { createEventEmitter, type EventListener, type Unsubscribe } from '../events/emitter';
import { extractChangedNodeIds } from './changedNodes';
import type { SessionUndoHandler } from './sessionUndo';

export type ChangeSource = 'command' | 'transaction' | 'undo' | 'redo' | 'reset' | 'transient';

export type HistoryMetaProvider = (context: {
  readonly previousDocument: ProjectDocument;
  readonly nextDocument: ProjectDocument;
  readonly entryId: string;
  readonly label: string;
}) => HistoryEntryMeta | undefined;

export type DocumentChangeEvent = {
  readonly document: ProjectDocument;
  readonly previousDocument: ProjectDocument;
  readonly patches: readonly Patch[];
  readonly inversePatches: readonly Patch[];
  readonly source: ChangeSource;
  readonly label: string;
  readonly changedNodeIds: ReadonlySet<NodeId>;
  readonly meta?: HistoryEntryMeta | undefined;
};

export type HistorySnapshot = {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoDepth: number;
  readonly redoDepth: number;
  readonly sessionCanUndo: boolean;
  readonly sessionCanRedo: boolean;
  readonly nextUndoLabel: string | null;
  readonly nextRedoLabel: string | null;
};

export type CameraChangeEvent = {
  readonly camera: CameraState;
  readonly previousCamera: CameraState;
};

export type DocumentStoreEvents = {
  readonly change: DocumentChangeEvent;
  readonly history: HistorySnapshot;
  readonly camera: CameraChangeEvent;
};

export type UndoResult = 'session' | 'session-cancelled' | 'document' | 'noop';
export type RedoResult = 'session' | 'document' | 'noop';

export type Transaction = {
  readonly label: string;
  readonly isOpen: () => boolean;
  readonly getScratchDocument: () => ProjectDocument;
  readonly apply: (command: Command) => readonly Patch[];
  readonly commit: () => boolean;
  readonly abort: () => void;
};

export type DocumentStoreOptions = {
  readonly initialCamera?: CameraState;
  readonly maxUndoDepth?: number;
};

export type DocumentStore = {
  readonly getDocument: () => ProjectDocument;
  readonly getSnapshot: () => ProjectDocument;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly subscribeNode: (nodeId: NodeId, listener: () => void) => Unsubscribe;
  readonly on: <K extends keyof DocumentStoreEvents>(
    event: K,
    listener: EventListener<DocumentStoreEvents[K]>,
  ) => Unsubscribe;
  readonly dispatch: (command: Command) => boolean;
  readonly dispatchBatch: (label: string, commands: readonly Command[]) => boolean;
  readonly applyTransient: (command: Command) => boolean;
  readonly beginTransaction: (label: string) => Transaction;
  readonly runTransaction: <T>(label: string, work: (tx: Transaction) => T) => T;
  readonly isTransactionOpen: () => boolean;
  readonly undo: () => UndoResult;
  readonly redo: () => RedoResult;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  readonly getHistorySnapshot: () => HistorySnapshot;
  readonly setHistoryMetaProvider: (provider: HistoryMetaProvider | null) => void;
  readonly attachSessionUndo: (handler: SessionUndoHandler) => Unsubscribe;
  readonly getCamera: () => CameraState;
  readonly setCamera: (nextCamera: CameraState) => void;
  readonly subscribeCamera: (listener: () => void) => Unsubscribe;
  readonly replaceDocument: (nextDoc: ProjectDocument, label?: string) => void;
};

type StoreRuntime = {
  doc: ProjectDocument;
  camera: CameraState;
  readonly maxUndoDepth: number | undefined;
  readonly undoStack: HistoryEntry[];
  readonly redoStack: HistoryEntry[];
  activeTxOpen: boolean;
  historyMetaProvider: HistoryMetaProvider | null;
  sessionUndo: SessionUndoHandler | null;
  sessionUnsubscribe: Unsubscribe | null;
  readonly emitter: ReturnType<typeof createEventEmitter<DocumentStoreEvents>>;
  readonly docListeners: Set<() => void>;
  readonly cameraListeners: Set<() => void>;
  readonly nodeListeners: Map<NodeId, Set<() => void>>;
};

function getHistorySnapshot(rt: StoreRuntime): HistorySnapshot {
  const topUndo = rt.undoStack[rt.undoStack.length - 1];
  const topRedo = rt.redoStack[rt.redoStack.length - 1];
  return {
    canUndo: rt.undoStack.length > 0,
    canRedo: rt.redoStack.length > 0,
    undoDepth: rt.undoStack.length,
    redoDepth: rt.redoStack.length,
    sessionCanUndo: rt.sessionUndo?.canUndo() ?? false,
    sessionCanRedo: rt.sessionUndo?.canRedo() ?? false,
    nextUndoLabel: topUndo?.label ?? null,
    nextRedoLabel: topRedo?.label ?? null,
  };
}

function notifyNodeListeners(rt: StoreRuntime, changedNodeIds: ReadonlySet<NodeId>): void {
  for (const nodeId of changedNodeIds) {
    const listeners = rt.nodeListeners.get(nodeId);
    if (!listeners) {
      continue;
    }
    for (const listener of [...listeners]) {
      listener();
    }
  }
}

function publishDocumentChange(
  rt: StoreRuntime,
  previousDocument: ProjectDocument,
  patches: readonly Patch[],
  inversePatches: readonly Patch[],
  source: ChangeSource,
  label: string,
  changedNodeIds: ReadonlySet<NodeId>,
  meta?: HistoryEntryMeta,
): void {
  const event: DocumentChangeEvent = {
    document: rt.doc,
    previousDocument,
    patches,
    inversePatches,
    source,
    label,
    changedNodeIds,
    ...(meta ? { meta } : {}),
  };
  for (const listener of [...rt.docListeners]) {
    listener();
  }
  notifyNodeListeners(rt, changedNodeIds);
  rt.emitter.emit('change', event);
  rt.emitter.emit('history', getHistorySnapshot(rt));
}

function pushUndoEntry(rt: StoreRuntime, entry: HistoryEntry): void {
  rt.undoStack.push(entry);
  if (rt.maxUndoDepth !== undefined && rt.maxUndoDepth >= 0) {
    while (rt.undoStack.length > rt.maxUndoDepth) {
      rt.undoStack.shift();
    }
  }
  rt.redoStack.length = 0;
}

function commitAppliedChange(
  rt: StoreRuntime,
  nextDoc: ProjectDocument,
  patches: readonly Patch[],
  inversePatches: readonly Patch[],
  source: 'command' | 'transaction',
  label: string,
  entryId: string,
): boolean {
  if (patches.length === 0) {
    return false;
  }
  const previousDocument = rt.doc;
  const meta = rt.historyMetaProvider?.({
    previousDocument,
    nextDocument: nextDoc,
    entryId,
    label,
  });
  rt.doc = nextDoc;
  pushUndoEntry(rt, { id: entryId, label, patches, inversePatches, ...(meta ? { meta } : {}) });
  const changedNodeIds = extractChangedNodeIds(patches, previousDocument, nextDoc);
  publishDocumentChange(
    rt,
    previousDocument,
    patches,
    inversePatches,
    source,
    label,
    changedNodeIds,
    meta,
  );
  return true;
}

function applyTransientCommand(rt: StoreRuntime, command: Command): boolean {
  if (rt.activeTxOpen) {
    throw new Error('Cannot apply transient command while a transaction is open.');
  }
  const previousDocument = rt.doc;
  const { nextDoc, patches, inversePatches } = command.apply(previousDocument);
  if (patches.length === 0) {
    return false;
  }
  rt.doc = nextDoc;
  const changedNodeIds = extractChangedNodeIds(patches, previousDocument, nextDoc);
  publishDocumentChange(
    rt,
    previousDocument,
    patches,
    inversePatches,
    'transient',
    command.label,
    changedNodeIds,
  );
  return true;
}

function dispatchSingleCommand(rt: StoreRuntime, command: Command): boolean {
  if (rt.activeTxOpen) {
    throw new Error('Cannot dispatch directly while a transaction is open.');
  }
  const { nextDoc, patches, inversePatches } = command.apply(rt.doc);
  return commitAppliedChange(
    rt,
    nextDoc,
    patches,
    inversePatches,
    'command',
    command.label,
    command.id,
  );
}

function createTransactionHandle(rt: StoreRuntime, label: string): Transaction {
  if (rt.activeTxOpen) {
    throw new Error('Another transaction is already open.');
  }
  rt.activeTxOpen = true;
  let closed = false;
  let scratchDoc = rt.doc;
  const forwardPatches: Patch[] = [];
  const inversePatchGroups: (readonly Patch[])[] = [];

  const ensureOpen = (): void => {
    if (closed) {
      throw new Error('Transaction is already closed.');
    }
  };

  return {
    label,
    isOpen: () => !closed,
    getScratchDocument: () => scratchDoc,
    apply: (command) => {
      ensureOpen();
      const result = command.apply(scratchDoc);
      if (result.patches.length > 0) {
        scratchDoc = result.nextDoc;
        forwardPatches.push(...result.patches);
        inversePatchGroups.push(result.inversePatches);
      }
      return result.patches;
    },
    commit: () => {
      ensureOpen();
      closed = true;
      rt.activeTxOpen = false;
      const combinedInverse: Patch[] = [];
      for (let i = inversePatchGroups.length - 1; i >= 0; i -= 1) {
        const group = inversePatchGroups[i];
        if (group) {
          combinedInverse.push(...group);
        }
      }
      return commitAppliedChange(
        rt,
        scratchDoc,
        forwardPatches,
        combinedInverse,
        'transaction',
        label,
        'transaction',
      );
    },
    abort: () => {
      if (closed) {
        return;
      }
      closed = true;
      rt.activeTxOpen = false;
    },
  };
}

function performUndo(rt: StoreRuntime): UndoResult {
  if (rt.sessionUndo !== null) {
    const outcome = rt.sessionUndo.undo();
    if (outcome === 'undone') {
      rt.emitter.emit('history', getHistorySnapshot(rt));
      return 'session';
    }
    if (outcome === 'cancelled') {
      rt.emitter.emit('history', getHistorySnapshot(rt));
      return 'session-cancelled';
    }
  }
  if (rt.activeTxOpen) {
    throw new Error('Cannot undo while a transaction is open.');
  }
  const entry = rt.undoStack.pop();
  if (!entry) {
    return 'noop';
  }
  const previousDocument = rt.doc;
  const nextDoc = applyStatePatches(previousDocument, entry.inversePatches);
  rt.doc = nextDoc;
  rt.redoStack.push(entry);
  const changedNodeIds = extractChangedNodeIds(entry.inversePatches, previousDocument, nextDoc);
  publishDocumentChange(
    rt,
    previousDocument,
    entry.inversePatches,
    entry.patches,
    'undo',
    entry.label,
    changedNodeIds,
    entry.meta,
  );
  return 'document';
}

function performRedo(rt: StoreRuntime): RedoResult {
  if (rt.sessionUndo !== null && rt.sessionUndo.canRedo() && rt.sessionUndo.redo()) {
    rt.emitter.emit('history', getHistorySnapshot(rt));
    return 'session';
  }
  if (rt.activeTxOpen) {
    throw new Error('Cannot redo while a transaction is open.');
  }
  const entry = rt.redoStack.pop();
  if (!entry) {
    return 'noop';
  }
  const previousDocument = rt.doc;
  const nextDoc = applyStatePatches(previousDocument, entry.patches);
  rt.doc = nextDoc;
  rt.undoStack.push(entry);
  const changedNodeIds = extractChangedNodeIds(entry.patches, previousDocument, nextDoc);
  publishDocumentChange(
    rt,
    previousDocument,
    entry.patches,
    entry.inversePatches,
    'redo',
    entry.label,
    changedNodeIds,
    entry.meta,
  );
  return 'document';
}

function attachSessionUndoHandler(rt: StoreRuntime, handler: SessionUndoHandler): Unsubscribe {
  rt.sessionUnsubscribe?.();
  rt.sessionUndo = handler;
  rt.sessionUnsubscribe =
    handler.subscribe?.(() => {
      rt.emitter.emit('history', getHistorySnapshot(rt));
    }) ?? null;
  rt.emitter.emit('history', getHistorySnapshot(rt));

  return () => {
    if (rt.sessionUndo !== handler) {
      return;
    }
    rt.sessionUnsubscribe?.();
    rt.sessionUnsubscribe = null;
    rt.sessionUndo = null;
    rt.emitter.emit('history', getHistorySnapshot(rt));
  };
}

function subscribeNodeListener(
  rt: StoreRuntime,
  nodeId: NodeId,
  listener: () => void,
): Unsubscribe {
  let set = rt.nodeListeners.get(nodeId);
  if (!set) {
    set = new Set<() => void>();
    rt.nodeListeners.set(nodeId, set);
  }
  set.add(listener);
  return () => {
    const existing = rt.nodeListeners.get(nodeId);
    if (!existing) {
      return;
    }
    existing.delete(listener);
    if (existing.size === 0) {
      rt.nodeListeners.delete(nodeId);
    }
  };
}

function replaceStoredDocument(rt: StoreRuntime, nextDoc: ProjectDocument, label: string): void {
  if (rt.activeTxOpen) {
    throw new Error('Cannot replace document while a transaction is open.');
  }
  const previousDocument = rt.doc;
  rt.doc = nextDoc;
  rt.undoStack.length = 0;
  rt.redoStack.length = 0;
  const changedNodeIds = new Set<NodeId>([
    ...Object.keys(previousDocument.nodes),
    ...Object.keys(nextDoc.nodes),
    ...rt.nodeListeners.keys(),
  ]);
  publishDocumentChange(rt, previousDocument, [], [], 'reset', label, changedNodeIds);
}

function subscribeListener(set: Set<() => void>, listener: () => void): Unsubscribe {
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

function updateCameraState(rt: StoreRuntime, nextCamera: CameraState): void {
  if (nextCamera === rt.camera) {
    return;
  }
  const previousCamera = rt.camera;
  rt.camera = nextCamera;
  for (const listener of [...rt.cameraListeners]) {
    listener();
  }
  rt.emitter.emit('camera', { camera: nextCamera, previousCamera });
}

function runInTransaction<T>(rt: StoreRuntime, label: string, work: (tx: Transaction) => T): T {
  const tx = createTransactionHandle(rt, label);
  try {
    const output = work(tx);
    if (tx.isOpen()) {
      tx.commit();
    }
    return output;
  } catch (error) {
    tx.abort();
    throw error;
  }
}

/** Creates the central Immer-backed document store with transactions, undo/redo, and events. */
export function createDocumentStore(
  initialDoc?: ProjectDocument,
  options?: DocumentStoreOptions,
): DocumentStore {
  const rt: StoreRuntime = {
    doc: initialDoc ?? createDocument(),
    camera: options?.initialCamera ?? createDefaultCamera(),
    maxUndoDepth: options?.maxUndoDepth,
    undoStack: [],
    redoStack: [],
    activeTxOpen: false,
    historyMetaProvider: null,
    sessionUndo: null,
    sessionUnsubscribe: null,
    emitter: createEventEmitter<DocumentStoreEvents>(),
    docListeners: new Set<() => void>(),
    cameraListeners: new Set<() => void>(),
    nodeListeners: new Map<NodeId, Set<() => void>>(),
  };

  return {
    getDocument: () => rt.doc,
    getSnapshot: () => rt.doc,
    subscribe: (listener) => subscribeListener(rt.docListeners, listener),
    subscribeNode: (nodeId, listener) => subscribeNodeListener(rt, nodeId, listener),
    on: (event, listener) => rt.emitter.on(event, listener),
    dispatch: (command) => dispatchSingleCommand(rt, command),
    dispatchBatch: (label, commands) =>
      runInTransaction(rt, label, (tx) => {
        for (const cmd of commands) {
          tx.apply(cmd);
        }
        return tx.commit();
      }),
    applyTransient: (command) => applyTransientCommand(rt, command),
    beginTransaction: (label) => createTransactionHandle(rt, label),
    runTransaction: (label, work) => runInTransaction(rt, label, work),
    isTransactionOpen: () => rt.activeTxOpen,
    undo: () => performUndo(rt),
    redo: () => performRedo(rt),
    canUndo: () => (rt.sessionUndo?.canUndo() ?? false) || rt.undoStack.length > 0,
    canRedo: () => (rt.sessionUndo?.canRedo() ?? false) || rt.redoStack.length > 0,
    getHistorySnapshot: () => getHistorySnapshot(rt),
    setHistoryMetaProvider: (provider) => {
      rt.historyMetaProvider = provider;
    },
    attachSessionUndo: (handler) => attachSessionUndoHandler(rt, handler),
    getCamera: () => rt.camera,
    setCamera: (nextCamera) => {
      updateCameraState(rt, nextCamera);
    },
    subscribeCamera: (listener) => subscribeListener(rt.cameraListeners, listener),
    replaceDocument: (nextDoc, label = 'Reset document') => {
      replaceStoredDocument(rt, nextDoc, label);
    },
  };
}
