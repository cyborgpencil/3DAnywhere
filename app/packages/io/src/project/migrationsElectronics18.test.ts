import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createDefaultWorkspace } from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

function goldenArchive(version: 17 | 18): Uint8Array {
  const url = new URL(`./golden/schema-${String(version)}.project.json`, import.meta.url);
  return zipSync({ 'project.json': strToU8(readFileSync(url, 'utf8')) });
}

describe('project file schema 18 (Electronics Mode unified model)', () => {
  it('migrates schema 17 golden file to current schema cleanly without adding unexpected data', () => {
    const opened = unpackProjectArchive(goldenArchive(17));
    expect(opened.schemaVersion).toBe(17);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(18);
    expect(opened.document.electronics).toBeUndefined();
  });

  it('opens schema 18 golden file, round-trips schematic/netlist/pcb2d/pcb3d, and rejects corrupt payloads', () => {
    const opened = unpackProjectArchive(goldenArchive(18));
    expect(opened.schemaVersion).toBe(18);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const elec = opened.document.electronics;
    expect(elec).toBeDefined();
    expect(elec?.sheets[0]?.parts).toHaveLength(5);
    expect(elec?.sheets[0]?.junctions[0]?.auto).toBe(true);
    expect(elec?.sheets[0]?.noConnects).toHaveLength(1);
    expect(elec?.nets.map((n) => n.name)).toEqual(['+3V3', 'GND']);
    expect(elec?.pcb2d.footprints.map((fp) => fp.partId)).toEqual([
      'part-u1',
      'part-r1',
      'part-c1',
    ]);

    const roundTrip = unpackProjectArchive(
      packProjectArchive({
        document: opened.document,
        workspace: createDefaultWorkspace('electronics'),
        savedAt: 2,
      }),
    );
    expect(roundTrip.document.electronics).toEqual(elec);
    expect(roundTrip.workspace?.mode).toBe('electronics');

    const badElec = {
      ...opened.document,
      electronics: {
        ...elec,
        activeSheetId: 'missing-sheet',
      },
    };
    expect(() =>
      unpackProjectArchive(
        zipSync({
          'project.json': strToU8(
            JSON.stringify({ format: '3da', schemaVersion: 18, document: badElec }),
          ),
        }),
      ),
    ).toThrow(/activeSheetId/i);

    const badColor = {
      ...opened.document,
      electronics: {
        ...elec,
        pcb3d: {
          ...elec?.pcb3d,
          solderMaskColor: 'green',
        },
      },
    };
    expect(() =>
      unpackProjectArchive(
        zipSync({
          'project.json': strToU8(
            JSON.stringify({ format: '3da', schemaVersion: 18, document: badColor }),
          ),
        }),
      ),
    ).toThrow(/hex colour/i);
  });
});
