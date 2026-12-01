import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createDocument } from '@3da/core';
import { zipSync, strToU8 } from 'fflate';
import { ImportSafetyError } from '../safety/caps';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive', () => {
  it('round-trips a schema 1 .3da archive and refuses newer schemas or missing manifests', () => {
    const document = createDocument({ name: 'Bracket.3da' });
    const stl = new Uint8Array([0, 1, 2, 3]);
    const packed = packProjectArchive({
      document,
      appVersion: '0.0.0',
      savedAt: 1,
      attachments: { 'imports/body-1.stl': stl },
    });
    const opened = unpackProjectArchive(packed);
    expect(opened.format).toBe('3da');
    expect(opened.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.appVersion).toBe('0.0.0');
    expect(opened.document.name).toBe('Bracket.3da');
    expect(opened.document.id).toBe(document.id);
    expect(Array.from(opened.attachments['imports/body-1.stl'] ?? [])).toEqual([0, 1, 2, 3]);

    const futureDoc = { ...createDocument({ name: 'Future.3da' }), schemaVersion: 99 };
    const packedFuture = packProjectArchive({ document: futureDoc, savedAt: 1 });
    expect(() => unpackProjectArchive(packedFuture)).toThrow(ImportSafetyError);
    const empty = zipSync({ 'readme.txt': strToU8('nope') });
    expect(() => unpackProjectArchive(empty)).toThrow(ImportSafetyError);
  });
});
