import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createDocument } from '@3da/core';
import {
  createMemoryFileBackend,
  createMemoryIndexBackend,
  createMemoryProjectStorage,
} from '../index';
import {
  THUMBNAIL_FILE_NAME,
  defaultProjectLocation,
  nextIndexEntry,
  projectMetaPath,
  projectThumbnailPath,
  toProjectMeta,
} from './projectMeta';

const FAKE_WEBP = new Uint8Array([82, 73, 70, 70, 4, 0, 0, 0, 87, 69, 66, 80]);

describe('project screen storage: meta.json, index fields and thumbnail', () => {
  it('fills the index entry and meta.json on save and keeps createdAt on later saves', async () => {
    let clock = 1_000;
    const files = createMemoryFileBackend();
    const index = createMemoryIndexBackend();
    const storage = createMemoryProjectStorage({ files, index, now: () => clock });
    const doc = createDocument({ name: 'Bracket' });
    await storage.saveProject(doc);
    clock = 5_000;
    await storage.saveProject({ ...doc, name: 'Bracket v2' });

    const [entry] = await storage.listProjects();
    expect(entry).toMatchObject({
      id: doc.id,
      name: 'Bracket v2',
      createdAt: 1_000,
      updatedAt: 5_000,
      location: defaultProjectLocation(doc.id),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      thumbnailAt: null,
    });

    const meta = JSON.parse((await files.readText(projectMetaPath(doc.id))) ?? 'null') as unknown;
    expect(meta).toEqual({
      id: doc.id,
      name: 'Bracket v2',
      location: 'Browser storage/projects/' + doc.id + '/',
      createdAt: 1_000,
      updatedAt: 5_000,
      lastOpenedAt: 5_000,
      thumbnail: null,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    });
  });

  it('writes and reads back a thumbnail, refreshes meta.json and removes both on delete', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files, index: createMemoryIndexBackend() });
    const doc = createDocument({ name: 'With picture' });
    await storage.saveProject(doc);
    expect(await storage.readThumbnail(doc.id)).toBeNull();

    await storage.writeThumbnail(doc.id, FAKE_WEBP);
    expect(Array.from((await storage.readThumbnail(doc.id)) ?? [])).toEqual(Array.from(FAKE_WEBP));
    const [entry] = await storage.listProjects();
    expect(entry?.thumbnailAt).not.toBeNull();
    const meta = JSON.parse((await files.readText(projectMetaPath(doc.id))) ?? '{}') as {
      thumbnail?: string | null;
    };
    expect(meta.thumbnail).toBe(THUMBNAIL_FILE_NAME);

    await storage.deleteProject(doc.id);
    expect(await files.readText(projectThumbnailPath(doc.id))).toBeNull();
    expect(await files.readText(projectMetaPath(doc.id))).toBeNull();
    expect(await storage.listProjects()).toEqual([]);
  });

  it('ignores a thumbnail for a project that was never stored and refuses oversized ones', async () => {
    const storage = createMemoryProjectStorage();
    const doc = createDocument({ name: 'Never saved' });
    await storage.writeThumbnail(doc.id, FAKE_WEBP);
    expect(await storage.readThumbnail(doc.id)).toBeNull();
    await storage.saveProject(doc);
    await expect(storage.writeThumbnail(doc.id, new Uint8Array(200_001))).rejects.toThrow(
      /Thumbnail/,
    );
    await expect(storage.writeThumbnail(doc.id, new Uint8Array(0))).rejects.toThrow(/Thumbnail/);
  });

  it('markOpened makes a project the launch target and stamps lastOpenedAt without changing updatedAt', async () => {
    let clock = 10;
    const storage = createMemoryProjectStorage({ now: () => clock });
    const a = createDocument({ name: 'A' });
    const b = createDocument({ name: 'B' });
    await storage.saveProject(a);
    clock = 20;
    await storage.saveProject(b);
    expect(await storage.getLastOpenedProjectId()).toBe(b.id);
    clock = 99;
    await storage.markOpened(a.id);
    expect(await storage.getLastOpenedProjectId()).toBe(a.id);
    const entries = await storage.listProjects();
    expect(entries.find((e) => e.id === a.id)).toMatchObject({ lastOpenedAt: 99, updatedAt: 10 });
  });

  it('lists projects stored before the screen existed with sensible defaults', () => {
    const legacy = { id: 'legacy-1', name: 'Old', lastOpenedAt: 42, lastExportedAt: null } as const;
    const meta = toProjectMeta(legacy, CURRENT_SCHEMA_VERSION);
    expect(meta).toMatchObject({
      location: defaultProjectLocation('legacy-1'),
      createdAt: 42,
      updatedAt: 42,
      thumbnail: null,
    });
    const next = nextIndexEntry(legacy, createDocument({ name: 'Old' }), 100, 'open');
    expect(next.updatedAt).toBe(42);
    expect(next.createdAt).toBe(42);
  });
});
