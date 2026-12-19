import { beforeEach, describe, expect, it } from 'vitest';
import {
  CARVERA_COMMUNITY_CATEGORIES,
  CARVERA_COMMUNITY_GROUP,
  CARVERA_COMMUNITY_LASERS,
  CARVERA_COMMUNITY_TOOLHOLDERS,
  CARVERA_COMMUNITY_TOOLS,
  DEFAULT_CAM_TOOLS,
  createNewCamTool,
  deletePersistedCamTool,
  duplicateCamTool,
  getCommunityToolCategory,
  mergeCamToolLibrary,
  resetCamToolLibraryMemoryForTests,
  savePersistedCamTool,
} from './index';

describe('carveraCommunityTools and camToolLibraryStore', () => {
  beforeEach(() => {
    resetCamToolLibraryMemoryForTests();
    if (typeof window !== 'undefined') {
      window.localStorage.clear();
    }
  });

  it('ships verified 124 cutters, 2 lasers, and 3 holders with unique IDs and tool numbers', () => {
    expect(CARVERA_COMMUNITY_TOOLS).toHaveLength(124);
    expect(CARVERA_COMMUNITY_LASERS).toHaveLength(2);
    expect(CARVERA_COMMUNITY_TOOLHOLDERS).toHaveLength(3);
    expect(
      CARVERA_COMMUNITY_TOOLS.length +
        CARVERA_COMMUNITY_LASERS.length +
        CARVERA_COMMUNITY_TOOLHOLDERS.length,
    ).toBe(129);

    const ids = new Set<string>();
    const nums = new Set<number>();
    for (const tool of CARVERA_COMMUNITY_TOOLS) {
      expect(tool.group).toBe(CARVERA_COMMUNITY_GROUP);
      expect(ids.has(tool.id)).toBe(false);
      expect(nums.has(tool.toolNumber)).toBe(false);
      ids.add(tool.id);
      nums.add(tool.toolNumber);
      expect(CARVERA_COMMUNITY_CATEGORIES).toContain(getCommunityToolCategory(tool));
    }
  });

  it('keeps default T11/T12/T13 tools alongside Carvera Community tools when merged', () => {
    const merged = mergeCamToolLibrary(DEFAULT_CAM_TOOLS, []);
    const byNum = new Map(merged.map((t) => [t.toolNumber, t] as const));
    expect(byNum.has(11)).toBe(true);
    expect(byNum.has(12)).toBe(true);
    expect(byNum.has(13)).toBe(true);
    expect(merged.length).toBeGreaterThanOrEqual(DEFAULT_CAM_TOOLS.length + 124);
  });

  it('supports create, duplicate, override, and delete with persistence across merges', () => {
    const initial = mergeCamToolLibrary(DEFAULT_CAM_TOOLS, []);
    const created = {
      ...createNewCamTool(initial),
      name: 'My Tapered Ball',
      kind: 'tapered' as const,
      taperAngleDeg: 5.4,
      tipDiameterMm: 0.5,
      diameterMm: 3.175,
    };
    savePersistedCamTool(created);

    const copy = duplicateCamTool(created, [...initial, created]);
    expect(copy.id).not.toBe(created.id);
    expect(copy.toolNumber).not.toBe(created.toolNumber);
    expect(copy.name).toContain('Copy');
    savePersistedCamTool(copy);

    let merged = mergeCamToolLibrary(DEFAULT_CAM_TOOLS, []);
    const reloaded = merged.find((t) => t.id === created.id);
    expect(reloaded?.kind).toBe('tapered');
    expect(reloaded?.taperAngleDeg).toBe(5.4);
    expect(merged.some((t) => t.id === copy.id)).toBe(true);

    deletePersistedCamTool(copy.id);
    merged = mergeCamToolLibrary(DEFAULT_CAM_TOOLS, []);
    expect(merged.some((t) => t.id === copy.id)).toBe(false);
    expect(merged.some((t) => t.id === created.id)).toBe(true);
  });
});
