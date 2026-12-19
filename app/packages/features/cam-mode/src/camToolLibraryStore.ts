import type { CamTool } from '@3da/core';
import { CARVERA_COMMUNITY_TOOLS } from './carveraCommunityTools';

export const CAM_TOOL_LIBRARY_STORAGE_KEY = '3da.cam.toolLibrary.v1';

export type PersistedCamToolLibrary = {
  readonly tools: readonly CamTool[];
  readonly deletedIds: readonly string[];
};

let memoryLibrary: PersistedCamToolLibrary = { tools: [], deletedIds: [] };

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function resetCamToolLibraryMemoryForTests(): void {
  memoryLibrary = { tools: [], deletedIds: [] };
}

export function readPersistedCamToolLibrary(): PersistedCamToolLibrary {
  if (!hasStorage()) return memoryLibrary;
  try {
    const raw = window.localStorage.getItem(CAM_TOOL_LIBRARY_STORAGE_KEY);
    if (!raw) return memoryLibrary;
    const parsed = JSON.parse(raw) as Partial<PersistedCamToolLibrary>;
    const tools = Array.isArray(parsed.tools)
      ? parsed.tools.filter((t: unknown): t is CamTool =>
          Boolean(t && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string'),
        )
      : [];
    const deletedIds = Array.isArray(parsed.deletedIds)
      ? parsed.deletedIds.filter((id): id is string => typeof id === 'string')
      : [];
    memoryLibrary = { tools, deletedIds };
    return memoryLibrary;
  } catch {
    return memoryLibrary;
  }
}

function writePersistedCamToolLibrary(next: PersistedCamToolLibrary): void {
  memoryLibrary = next;
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(CAM_TOOL_LIBRARY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

export function savePersistedCamTool(tool: CamTool): void {
  const cur = readPersistedCamToolLibrary();
  const nextTools = [...cur.tools.filter((t) => t.id !== tool.id), tool];
  const nextDeleted = cur.deletedIds.filter((id) => id !== tool.id);
  writePersistedCamToolLibrary({ tools: nextTools, deletedIds: nextDeleted });
}

export function savePersistedCamToolsBatch(tools: readonly CamTool[]): void {
  const cur = readPersistedCamToolLibrary();
  const byId = new Map(cur.tools.map((t) => [t.id, t] as const));
  const restored = new Set<string>();
  for (const t of tools) {
    byId.set(t.id, t);
    restored.add(t.id);
  }
  const nextDeleted = cur.deletedIds.filter((id) => !restored.has(id));
  writePersistedCamToolLibrary({ tools: [...byId.values()], deletedIds: nextDeleted });
}

export function deletePersistedCamTool(toolId: string): void {
  const cur = readPersistedCamToolLibrary();
  const nextTools = cur.tools.filter((t) => t.id !== toolId);
  const nextDeleted = cur.deletedIds.includes(toolId)
    ? cur.deletedIds
    : [...cur.deletedIds, toolId];
  writePersistedCamToolLibrary({ tools: nextTools, deletedIds: nextDeleted });
}

/** Merges built-in defaults, Carvera Community tools, offline overrides, and doc tools. */
export function mergeCamToolLibrary(
  defaultTools: readonly CamTool[],
  docTools: readonly CamTool[],
): readonly CamTool[] {
  const persisted = readPersistedCamToolLibrary();
  const deleted = new Set(persisted.deletedIds);
  const byId = new Map<string, CamTool>();
  const order: string[] = [];
  const put = (tool: CamTool): void => {
    if (!byId.has(tool.id)) order.push(tool.id);
    byId.set(tool.id, tool);
  };
  for (const t of defaultTools) put(t);
  for (const t of CARVERA_COMMUNITY_TOOLS) put(t);
  for (const t of persisted.tools) put(t);
  for (const t of docTools) {
    deleted.delete(t.id);
    put(t);
  }
  const out = order
    .filter((id) => !deleted.has(id))
    .map((id) => byId.get(id))
    .filter((t): t is CamTool => Boolean(t));
  return out.length > 0 ? out : [...defaultTools];
}

function nextUniqueToolNumber(existing: readonly CamTool[]): number {
  const used = new Set(existing.map((t) => t.toolNumber));
  let n = 1;
  while (used.has(n)) n += 1;
  return n;
}

function nextUniqueToolId(prefix: string, existing: readonly CamTool[]): string {
  const used = new Set(existing.map((t) => t.id));
  let idx = 1;
  while (used.has(`${prefix}-${String(idx)}`)) idx += 1;
  return `${prefix}-${String(idx)}`;
}

export function createNewCamTool(existing: readonly CamTool[]): CamTool {
  const num = nextUniqueToolNumber(existing);
  return {
    id: nextUniqueToolId('tool-custom', existing),
    name: `Custom Tool T${String(num)}`,
    kind: 'flat',
    toolNumber: num,
    diameterMm: 3.175,
    shankDiameterMm: 3.175,
    fluteLengthMm: 12,
    flutes: 2,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 3.175 },
    group: 'Roughing',
    enabled: true,
    spindleRpm: 12000,
    feedMmMin: 600,
    plungeMmMin: 200,
    source: 'custom',
  };
}

export function duplicateCamTool(source: CamTool, existing: readonly CamTool[]): CamTool {
  const num = nextUniqueToolNumber(existing);
  return {
    ...source,
    id: nextUniqueToolId(`${source.id}-copy`, existing),
    name: `${source.name} Copy`,
    toolNumber: num,
    source: source.source ?? 'custom',
  };
}
