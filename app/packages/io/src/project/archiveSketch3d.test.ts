import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createDocument, type SketchNode } from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('Schema 14 3D sketch archive round-trip', () => {
  it('round-trips a Schema 14 3D sketch (zMm, space: 3d, along-z, distance-z)', () => {
    const doc = createDocument({ name: 'Sketch3D.3da' });
    const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
    const sk3d: SketchNode = {
      id: 'sk-3d-1',
      kind: 'sketch',
      name: '3D Sketch 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      planeId,
      space: '3d',
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, zMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 0, yMm: 0, zMm: 35, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      },
      dimensions: {
        d1: {
          id: 'd1',
          kind: 'distance-z',
          entityIds: ['p1', 'p2'],
          value: 35,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 0 },
        },
      },
      constraints: {
        c1: { id: 'c1', kind: 'along-z', entityIds: ['l1'] },
      },
    };
    const packed = packProjectArchive({
      document: { ...doc, nodes: { ...doc.nodes, 'sk-3d-1': sk3d } },
      savedAt: 1,
    });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const out = reopened.document.nodes['sk-3d-1'];
    expect(out?.kind === 'sketch' ? out.space : undefined).toBe('3d');
    expect(out?.kind === 'sketch' ? out.entities['p2'] : undefined).toEqual(sk3d.entities['p2']);
    expect(out?.kind === 'sketch' ? out.constraints['c1']?.kind : undefined).toBe('along-z');
    expect(out?.kind === 'sketch' ? out.dimensions['d1']?.kind : undefined).toBe('distance-z');
  });
});
