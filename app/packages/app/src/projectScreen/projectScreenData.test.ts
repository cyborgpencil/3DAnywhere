import { describe, expect, it } from 'vitest';
import { createDocument } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import type { AppRuntime } from '../runtime';
import { collectProjectCards } from './projectScreenData';

const FAKE_WEBP = new Uint8Array([82, 73, 70, 70, 4, 0, 0, 0, 87, 69, 66, 80]);

function runtimeFor(
  storage: ReturnType<typeof createMemoryProjectStorage>,
  current: ReturnType<typeof createDocument>,
): AppRuntime {
  return { storage, store: { getDocument: () => current } } as unknown as AppRuntime;
}

const feature = {
  suggestProjectName: (names: readonly string[]) => `Untitled project ${String(names.length)}`,
};

describe('collectProjectCards', () => {
  it('lists the open project first (even before its first save), then the rest newest edited first', async () => {
    let clock = 100;
    const storage = createMemoryProjectStorage({ now: () => clock });
    const older = createDocument({ name: 'Older' });
    const newer = createDocument({ name: 'Newer' });
    await storage.saveProject(older);
    clock = 200;
    await storage.saveProject(newer);
    await storage.writeThumbnail(newer.id, FAKE_WEBP);
    const open = createDocument({ name: 'Open now' });

    const urls: string[] = [];
    const data = await collectProjectCards(runtimeFor(storage, open), feature, urls);

    expect(data.projects.map((p) => p.name)).toEqual(['Open now', 'Newer', 'Older']);
    expect(data.projects.map((p) => p.isCurrent)).toEqual([true, false, false]);
    expect(data.projects[1]?.thumbnailUrl).toMatch(/^blob:/);
    expect(data.projects[0]?.thumbnailUrl).toBeNull();
    expect(data.projects[2]?.thumbnailUrl).toBeNull();
    expect(urls).toHaveLength(1);
    expect(data.projects[1]?.location).toBe(`Browser storage/projects/${newer.id}/`);
    expect(data.projects[2]?.updatedAt).toBe(100);
    expect(data.defaultNewName).toBe('Untitled project 3');
    expect(data.loading).toBe(false);
    for (const url of urls) URL.revokeObjectURL(url);
  });

  it('uses the live document name for the open project and does not list it twice', async () => {
    const storage = createMemoryProjectStorage();
    const doc = createDocument({ name: 'Stored name' });
    await storage.saveProject(doc);
    const data = await collectProjectCards(
      runtimeFor(storage, { ...doc, name: 'Renamed live' }),
      feature,
      [],
    );
    expect(data.projects).toHaveLength(1);
    expect(data.projects[0]).toMatchObject({
      name: 'Renamed live',
      isCurrent: true,
      isSample: false,
    });
  });

  it('returns an empty list after the last saved project is deleted when includeUnsavedCurrent is false', async () => {
    const storage = createMemoryProjectStorage();
    const unsavedBlank = createDocument({ name: 'Untitled' });
    const data = await collectProjectCards(runtimeFor(storage, unsavedBlank), feature, [], {
      includeUnsavedCurrent: false,
    });
    expect(data.projects).toEqual([]);
    expect(data.defaultNewName).toBe('Untitled project 0');
    expect(data.loading).toBe(false);
  });
});
