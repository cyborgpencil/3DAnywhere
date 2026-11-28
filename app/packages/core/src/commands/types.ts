import type { ProjectDocument } from '../document/types';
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

export type HistoryEntry = {
  readonly id: string;
  readonly label: string;
  readonly patches: readonly Patch[];
  readonly inversePatches: readonly Patch[];
};
