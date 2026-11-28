import type { AppMode, RailGroup, Tool } from './types';

export type ToolRegistry = {
  readonly register: (tool: Tool) => void;
  readonly unregister: (toolId: string) => boolean;
  readonly get: (toolId: string) => Tool | undefined;
  readonly list: () => readonly Tool[];
  readonly listForMode: (mode: AppMode) => readonly Tool[];
  readonly listByRailGroup: (mode: AppMode, group: RailGroup) => readonly Tool[];
};

function compareTools(a: Tool, b: Tool): number {
  if (a.rail.order !== b.rail.order) {
    return a.rail.order - b.rail.order;
  }
  return a.id.localeCompare(b.id);
}

/** Creates an isolated registry for tool plugins, ordered by rail metadata. */
export function createToolRegistry(initialTools: readonly Tool[] = []): ToolRegistry {
  const tools = new Map<string, Tool>();

  const register = (tool: Tool): void => {
    if (tools.has(tool.id)) {
      throw new Error(`Tool "${tool.id}" is already registered.`);
    }
    tools.set(tool.id, tool);
  };

  for (const tool of initialTools) {
    register(tool);
  }

  return {
    register,
    unregister: (toolId) => tools.delete(toolId),
    get: (toolId) => tools.get(toolId),
    list: () => Array.from(tools.values()).sort(compareTools),
    listForMode: (mode) =>
      Array.from(tools.values())
        .filter((tool) => tool.modes.includes(mode))
        .sort(compareTools),
    listByRailGroup: (mode, group) =>
      Array.from(tools.values())
        .filter((tool) => tool.modes.includes(mode) && tool.rail.group === group)
        .sort(compareTools),
  };
}
