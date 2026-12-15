import type { Patch } from '../commands/immer';
import type { Command, HistoryEntryMeta } from '../commands/types';
import type { NodeId } from '../document/ids';
import type { CameraState, ProjectDocument } from '../document/types';
import type { EventListener, Unsubscribe } from '../events/emitter';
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
  readonly undoBytes: number;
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
  readonly maxUndoDepth?: number | undefined;
  readonly maxUndoBytes?: number | undefined;
  readonly batchCameraNotify?: boolean | undefined;
  readonly shouldBatchCameraNotify?: (() => boolean) | undefined;
  readonly requestCameraFrame?: ((callback: () => void) => number) | undefined;
  readonly cancelCameraFrame?: ((handle: number) => void) | undefined;
};

export type SetCameraOptions = {
  readonly batch?: boolean | undefined;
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
  readonly setCamera: (nextCamera: CameraState, options?: SetCameraOptions) => void;
  readonly flushCameraNotifications: () => void;
  readonly subscribeCamera: (listener: () => void) => Unsubscribe;
  readonly replaceDocument: (nextDoc: ProjectDocument, label?: string) => void;
};
