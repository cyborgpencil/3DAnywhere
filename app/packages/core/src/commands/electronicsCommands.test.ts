import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultElectronicsProjectData,
  createDocument,
  createDocumentStore,
  setElectronicsDataCommand,
} from '@3da/core';

describe('setElectronicsDataCommand', () => {
  it('commits, undoes, and redoes unified electronics data on schema 18 documents', () => {
    const doc = createDocument({ name: 'Elec Test' });
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(CURRENT_SCHEMA_VERSION).toBe(18);
    const store = createDocumentStore(doc);
    const initial = createDefaultElectronicsProjectData();
    const withPart = {
      ...initial,
      sheets: initial.sheets.map((sheet) => ({
        ...sheet,
        parts: [
          {
            id: 'part-r1',
            libraryPartId: 'r-0805',
            refDes: 'R1',
            value: '10k',
            mpn: '',
            xMm: 50.8,
            yMm: 50.8,
            rotationDeg: 0 as const,
            mirrored: false,
          },
        ],
      })),
    };

    store.dispatch(setElectronicsDataCommand(withPart, 'Place R1'));
    expect(store.getDocument().electronics?.sheets[0]?.parts).toHaveLength(1);
    expect(store.undo()).toBe('document');
    expect(store.getDocument().electronics).toBeUndefined();
    expect(store.redo()).toBe('document');
    expect(store.getDocument().electronics?.sheets[0]?.parts[0]?.refDes).toBe('R1');
  });

  it('rejects invalid electronics payloads before mutating the store', () => {
    const bad = {
      ...createDefaultElectronicsProjectData(),
      gridMm: 0,
    };
    expect(() => setElectronicsDataCommand(bad)).toThrow(/positive finite/i);
  });
});
