import type { ToolPanelAdapter } from './toolPanelState';

export type ToolPanelContributor = () => readonly ToolPanelAdapter[];

/**
 * Allows lazily registered modes to contribute workspace ToolPanelAdapters without
 * editing `toolPanelState.ts` or `workspaceRestore.ts` (Chunk 0 mode framework).
 */
export type ToolPanelRegistry = {
  readonly register: (id: string, contributor: ToolPanelContributor) => () => void;
  readonly collect: () => readonly ToolPanelAdapter[];
};

export function createToolPanelRegistry(): ToolPanelRegistry {
  const contributors = new Map<string, ToolPanelContributor>();
  return {
    register: (id, contributor) => {
      contributors.set(id, contributor);
      return () => {
        contributors.delete(id);
      };
    },
    collect: () => [...contributors.values()].flatMap((fn) => fn()),
  };
}
