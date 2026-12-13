import type { NodeId } from '../document/ids';
import type { ProjectDocument } from '../document/types';
import type { ModeId } from '../tools/modes';
import type { Patch } from './immer';

export type CommandPatchResult = {
  readonly nextDoc: ProjectDocument;
  readonly patches: readonly Patch[];
  readonly inversePatches: readonly Patch[];
};

export type Command = {
  readonly id: string;
  readonly label: string;
  apply(doc: ProjectDocument): CommandPatchResult;
};

export type HistoryEntryMeta = {
  readonly modeId?: ModeId | undefined;
  readonly beforeModeId?: ModeId | undefined;
  readonly activeSketchId?: NodeId | null | undefined;
  readonly activeComponentId?: NodeId | undefined;
};

export type HistoryEntry = {
  readonly id: string;
  readonly label: string;
  readonly patches: readonly Patch[];
  readonly inversePatches: readonly Patch[];
  readonly meta?: HistoryEntryMeta | undefined;
};
