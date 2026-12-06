import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createDocument, createDefaultWorkspace } from '@3da/core';
import {
  migrateDocument,
  needsMigration,
  packProjectArchive,
  unpackProjectArchive,
} from './archive';

/** One golden `.3da` per schema version (`ARCHITECTURE.md` §14, `TESTING.md`). */
function goldenArchive(version: 1 | 2): Uint8Array {
  const url = new URL(`./golden/schema-${String(version)}.project.json`, import.meta.url);
  return zipSync({ 'project.json': strToU8(readFileSync(url, 'utf8')) });
}

describe('project file schema versions (golden per version)', () => {
  it('opens the schema 1 golden file, migrates it to the current schema, with no workspace', () => {
    const opened = unpackProjectArchive(goldenArchive(1));
    expect(opened.schemaVersion).toBe(1);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.document.name).toBe('Golden');
    expect(opened.document.activeSketchId).toBe('sk1');
    expect(opened.workspace).toBeNull();
  });

  it('opens the schema 2 golden file with its workspace section', () => {
    const opened = unpackProjectArchive(goldenArchive(2));
    expect(opened.document.schemaVersion).toBe(2);
    expect(opened.workspace?.mode).toBe('sketch');
    expect(opened.workspace?.sketchTool).toEqual({
      id: 'sketch.rect',
      lockedParams: { width: 30 },
    });
    expect(opened.workspace?.panels).toEqual({
      outliner: true,
      outlinerDocked: false,
      features: true,
    });
    expect(opened.workspace?.camera?.projection).toBe('perspective');
    expect(opened.workspace?.viewLock).toBe('top');
    expect(opened.workspace?.selection.sketchEntityIds).toEqual(['p1']);
    expect(opened.workspace?.selection.xray).toBe(true);
  });

  it('refuses a file from a newer schema and an invalid one', () => {
    const newer = {
      ...createDocument({ name: 'Newer' }),
      schemaVersion: CURRENT_SCHEMA_VERSION + 1,
    };
    expect(() => migrateDocument(newer)).toThrow(/needs a newer app/);
    const broken = { ...createDocument({ name: 'Broken' }), schemaVersion: 0 };
    expect(() => migrateDocument(broken)).toThrow(/invalid schema version/);
    expect(needsMigration({ ...newer, schemaVersion: 1 })).toBe(true);
    expect(needsMigration(createDocument({ name: 'Now' }))).toBe(false);
  });

  it('round-trips the workspace section through pack and unpack (schema 2)', () => {
    const document = createDocument({ name: 'Round trip' });
    const workspace = {
      ...createDefaultWorkspace('part'),
      toolPanel: {
        tool: 'extrude',
        draft: { distanceMm: 12.5, direction: 'positive' },
        editingFeatureId: null,
      },
      ghostedIds: ['a', 'b'],
    };
    const bytes = packProjectArchive({ document, workspace, savedAt: 1 });
    const manifest = JSON.parse(
      strFromU8(unzipSync(bytes)['project.json'] ?? new Uint8Array()),
    ) as {
      readonly schemaVersion: number;
      readonly workspace: unknown;
    };
    expect(manifest.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(manifest.workspace).toEqual(workspace);
    expect(unpackProjectArchive(bytes).workspace).toEqual(workspace);
  });

  it('drops damaged workspace fields instead of refusing the project', () => {
    const document = createDocument({ name: 'Damaged' });
    const manifest = {
      format: '3da',
      schemaVersion: 2,
      document,
      workspace: { mode: 'part', camera: { zoom: 'x' }, panels: 'bad', ghostedIds: [1, 'k'] },
    };
    const opened = unpackProjectArchive(
      zipSync({ 'project.json': strToU8(JSON.stringify(manifest)) }),
    );
    expect(opened.workspace?.mode).toBe('part');
    expect(opened.workspace?.camera).toBeNull();
    expect(opened.workspace?.panels.outliner).toBe(false);
    expect(opened.workspace?.ghostedIds).toEqual(['k']);
  });
});
