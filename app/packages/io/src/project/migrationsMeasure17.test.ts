import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createDefaultWorkspace } from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

function goldenArchive(version: 16 | 17): Uint8Array {
  const url = new URL(`./golden/schema-${String(version)}.project.json`, import.meta.url);
  return zipSync({ 'project.json': strToU8(readFileSync(url, 'utf8')) });
}

describe('project file schema 16 & 17 (Draw 2D and Measure Mode persistence)', () => {
  it('opens the schema 16 golden file with 2D folder, DrawLayerNode, SvgDocumentNode, and rejects invalid Draw nodes', () => {
    const opened = unpackProjectArchive(goldenArchive(16));
    expect(opened.schemaVersion).toBe(16);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);

    const folder = opened.document.nodes['folder-2d'];
    expect(folder?.kind === 'folder' && folder.role).toBe('2d');
    const layer = opened.document.nodes['layer-cut'];
    expect(layer?.kind).toBe('draw-layer');
    const svgDoc = opened.document.nodes['svg-doc-1'];
    expect(svgDoc?.kind === 'svg-document' && svgDoc.preset).toBe('a4');

    const roundTrip = unpackProjectArchive(
      packProjectArchive({
        document: opened.document,
        workspace: createDefaultWorkspace('draw'),
        savedAt: 1,
      }),
    );
    expect(roundTrip.document.nodes['svg-doc-1']).toEqual(svgDoc);
    expect(roundTrip.workspace?.mode).toBe('draw');

    const badLayer = {
      ...opened.document,
      nodes: {
        ...opened.document.nodes,
        'layer-cut': {
          ...(layer as Record<string, unknown>),
          color: 'red',
        },
      },
    };
    expect(() =>
      unpackProjectArchive(
        zipSync({
          'project.json': strToU8(
            JSON.stringify({ format: '3da', schemaVersion: 16, document: badLayer }),
          ),
        }),
      ),
    ).toThrow(/hex colour/i);

    const badSvgDoc = {
      ...opened.document,
      nodes: {
        ...opened.document.nodes,
        'svg-doc-1': {
          ...(svgDoc as Record<string, unknown>),
          widthMm: 0,
        },
      },
    };
    expect(() =>
      unpackProjectArchive(
        zipSync({
          'project.json': strToU8(
            JSON.stringify({ format: '3da', schemaVersion: 16, document: badSvgDoc }),
          ),
        }),
      ),
    ).toThrow(/dimensions must be finite/i);
  });

  it('opens the schema 17 golden file with parameters and measureSets linked to ImageNode, and rejects invalid entries', () => {
    const opened = unpackProjectArchive(goldenArchive(17));
    expect(opened.schemaVersion).toBe(17);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.document.parameters).toEqual([{ name: 'bracket_width', valueMm: 42.3 }]);
    expect(opened.document.measureSets).toHaveLength(1);
    expect(opened.document.measureSets?.[0]?.imageId).toBe('img-meas-1');
    expect(opened.document.measureSets?.[0]?.entries).toHaveLength(3);

    const roundTrip = unpackProjectArchive(
      packProjectArchive({
        document: opened.document,
        workspace: createDefaultWorkspace('measure'),
        savedAt: 1,
      }),
    );
    expect(roundTrip.document.parameters).toEqual(opened.document.parameters);
    expect(roundTrip.document.measureSets).toEqual(opened.document.measureSets);
    expect(roundTrip.workspace?.mode).toBe('measure');

    const badParam = {
      ...opened.document,
      parameters: [{ name: 'bad name', valueMm: 10 }],
    };
    expect(() =>
      unpackProjectArchive(
        zipSync({
          'project.json': strToU8(
            JSON.stringify({ format: '3da', schemaVersion: 17, document: badParam }),
          ),
        }),
      ),
    ).toThrow(/invalid name/i);
  });
});
