import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultElectronicsProjectData,
  createDocument,
  createDocumentStore,
  setElectronicsDataCommand,
} from '@3da/core';

describe('setElectronicsDataCommand', () => {
  it('commits, undoes, and redoes unified electronics data on current schema documents', () => {
    const doc = createDocument({ name: 'Elec Test' });
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(18);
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

  it('validates optional Phase 2 titleBlock, buses, multi-gate, attributeSets, and variants', () => {
    const initial = createDefaultElectronicsProjectData();
    const withPhase2 = {
      ...initial,
      sheets: initial.sheets.map((s) => ({
        ...s,
        titleBlock: {
          title: 'Sensor Board',
          revision: 'B',
          author: 'Workshop',
          date: '2026-12-22',
          frameVisible: true,
          paperSize: 'A4' as const,
        },
        buses: [{ id: 'bus-1', name: 'DATA[0..3]', x1Mm: 10, y1Mm: 10, x2Mm: 60, y2Mm: 10 }],
        parts: [
          {
            id: 'part-u1a',
            libraryPartId: 'ic-lm358-dual',
            refDes: 'U1',
            value: 'LM358',
            mpn: 'LM358DR',
            xMm: 50.8,
            yMm: 50.8,
            rotationDeg: 0 as const,
            mirrored: false,
            gateId: 'A',
            deviceGroupId: 'dev-u1',
            pinSwaps: { '2': '3', '3': '2' },
            packageVariant: 'DIP-8',
            dnp: true,
            attributes: { Tolerance: '1%' },
          },
        ],
      })),
      attributeSets: [{ id: 'aset-1', name: 'SMD Std', attributes: { Rating: '0.1W' } }],
      variants: [
        { id: 'var-default', name: 'Default', overrides: {} },
        { id: 'var-nodebug', name: 'No-Debug', overrides: { 'dev-u1': { dnp: true } } },
      ],
      activeVariantId: 'var-nodebug',
    };
    const cmd = setElectronicsDataCommand(withPhase2, 'Phase 2 update');
    expect(cmd.label).toBe('Phase 2 update');

    const badPaper = {
      ...withPhase2,
      sheets: withPhase2.sheets.map((s) => ({
        ...s,
        titleBlock: { ...s.titleBlock, paperSize: 'Tabloid' as 'A4' },
      })),
    };
    expect(() => setElectronicsDataCommand(badPaper)).toThrow(/paperSize/i);
  });
});
