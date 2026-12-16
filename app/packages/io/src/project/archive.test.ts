import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  addFeatureCommand,
  createDefaultMachineExportSettings,
  createDocument,
  createDocumentStore,
  getSketchLayers,
  resolveEntityLayerId,
  type BooleanFeature,
  type HoleFeature,
  type PlaneNode,
  type RevolveFeature,
  type SketchNode,
} from '@3da/core';
import { zipSync, strToU8 } from 'fflate';
import { ImportSafetyError } from '../safety/caps';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive', () => {
  it('round-trips a schema 1 .3da archive and refuses newer schemas or missing manifests', () => {
    const store = createDocumentStore(createDocument({ name: 'Bracket.3da' }));
    const boolFeature: BooleanFeature = {
      id: 'bool-1',
      name: 'Boolean 1',
      suppressed: false,
      kind: 'boolean',
      operation: 'subtract',
      targetBodyId: 'ex-1',
      toolBodyIds: ['ex-2'],
      keepTools: true,
    };
    store.dispatch(addFeatureCommand(store.getDocument().activeComponentId, boolFeature));
    const document = store.getDocument();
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
    const comp = opened.document.nodes[opened.document.activeComponentId];
    expect(comp?.kind).toBe('component');
    expect(comp?.kind === 'component' ? comp.features[0] : null).toEqual(boolFeature);
    expect(Array.from(opened.attachments['imports/body-1.stl'] ?? [])).toEqual([0, 1, 2, 3]);

    const badOpZip = zipSync({
      'project.json': strToU8(
        JSON.stringify({
          format: '3da',
          schemaVersion: CURRENT_SCHEMA_VERSION,
          document: {
            ...document,
            nodes: {
              ...document.nodes,
              [document.activeComponentId]: {
                ...comp,
                features: [{ ...boolFeature, operation: 'xor' }],
              },
            },
          },
        }),
      ),
    });
    expect(() => unpackProjectArchive(badOpZip)).toThrow(ImportSafetyError);

    const emptyToolsZip = zipSync({
      'project.json': strToU8(
        JSON.stringify({
          format: '3da',
          schemaVersion: CURRENT_SCHEMA_VERSION,
          document: {
            ...document,
            nodes: {
              ...document.nodes,
              [document.activeComponentId]: {
                ...comp,
                features: [{ ...boolFeature, toolBodyIds: [] }],
              },
            },
          },
        }),
      ),
    });
    expect(() => unpackProjectArchive(emptyToolsZip)).toThrow(ImportSafetyError);

    const futureDoc = { ...createDocument({ name: 'Future.3da' }), schemaVersion: 99 };
    const packedFuture = packProjectArchive({ document: futureDoc, savedAt: 1 });
    expect(() => unpackProjectArchive(packedFuture)).toThrow(ImportSafetyError);
    const empty = zipSync({ 'readme.txt': strToU8('nope') });
    expect(() => unpackProjectArchive(empty)).toThrow(ImportSafetyError);
  });

  it('round-trips a face-based sketch plane source in .3da archive', () => {
    const doc = createDocument({ name: 'FaceSketch.3da' });
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const planeNode: PlaneNode = {
      id: 'plane-face-1',
      kind: 'plane',
      name: 'Extrude 1 · top face',
      parentId: comp.id,
      visible: false,
      locked: false,
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
    };
    const sketchNode: SketchNode = {
      id: 'sk-face-1',
      kind: 'sketch',
      name: 'Sketch 2',
      parentId: comp.id,
      visible: true,
      locked: false,
      planeId: planeNode.id,
      entities: {},
      dimensions: {},
      constraints: {},
    };
    const next = {
      ...doc,
      activeSketchId: sketchNode.id,
      nodes: {
        ...doc.nodes,
        [comp.id]: { ...comp, childIds: [...comp.childIds, sketchNode.id] },
        [planeNode.id]: planeNode,
        [sketchNode.id]: sketchNode,
      },
    };

    const packed = packProjectArchive({ document: next, appVersion: '0.0.0', savedAt: 1 });
    const reopened = unpackProjectArchive(packed).document;
    const plane = reopened.nodes['plane-face-1'];
    expect(plane?.kind).toBe('plane');
    if (plane?.kind === 'plane') {
      expect(plane.visible).toBe(false);
      expect(plane.originMm).toEqual({ x: 0, y: 0, z: 10 });
      expect(plane.normal).toEqual({ x: 0, y: 0, z: 1 });
      expect(plane.xAxis).toEqual({ x: 1, y: 0, z: 0 });
      expect(plane.source).toEqual({ kind: 'face', featureId: 'ex-1', role: 'cap:end' });
    }
    const sketch = reopened.nodes['sk-face-1'];
    expect(sketch?.kind).toBe('sketch');
    if (sketch?.kind === 'sketch') {
      expect(sketch.planeId).toBe('plane-face-1');
    }
  });

  it('round-trips HoleFeature and rejects invalid HoleFeature definitions on open', () => {
    const doc = createDocument({ name: 'Holes.3da' });
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const holes: HoleFeature[] = [
      {
        id: 'hole-1',
        name: 'Hole 1',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        pointsMm: [
          { x: 10, y: 15 },
          { x: 25, y: 15 },
        ],
        holeType: 'simple',
        diameterMm: 6.4,
        depth: 'through',
      },
      {
        id: 'hole-2',
        name: 'Hole 2',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        pointsMm: [{ x: 15, y: 8 }],
        holeType: 'counterbore',
        diameterMm: 6.4,
        depth: 8,
        counterboreDiameterMm: 11,
        counterboreDepthMm: 4,
      },
      {
        id: 'hole-3',
        name: 'Hole 3',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        pointsMm: [{ x: 5, y: 5 }],
        holeType: 'countersink',
        diameterMm: 6.4,
        depth: 'through',
        countersinkDiameterMm: 12,
        countersinkAngleDeg: 90,
      },
      {
        id: 'hole-4',
        name: 'Hole 4',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        pointsMm: [{ x: 15, y: 5 }],
        holeType: 'counterdrill',
        diameterMm: 6.4,
        depth: 'through',
        counterboreDiameterMm: 11,
        counterboreDepthMm: 3,
        countersinkAngleDeg: 82,
      },
    ];
    const withHoles = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: { ...comp, features: holes },
      },
    };
    const packed = packProjectArchive({ document: withHoles, appVersion: '0.0.0', savedAt: 1 });
    const reopened = unpackProjectArchive(packed).document;
    const reopenedComp = reopened.nodes[reopened.activeComponentId];
    expect(reopenedComp?.kind).toBe('component');
    if (reopenedComp?.kind === 'component') {
      expect(reopenedComp.features).toEqual(holes);
    }

    const badDoc = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: {
          ...comp,
          features: [{ ...holes[0], diameterMm: -2 } as unknown as HoleFeature],
        },
      },
    };
    const badPacked = packProjectArchive({ document: badDoc, appVersion: '0.0.0', savedAt: 1 });
    expect(() => unpackProjectArchive(badPacked)).toThrow(ImportSafetyError);
  });

  it('round-trips FilletFeature fillet & chamfer variants and rejects corrupt edge refs', () => {
    const doc = createDocument({ name: 'FilletPart.3da' });
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const next = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: {
          ...comp,
          features: [
            {
              id: 'fil-1',
              name: 'Fillet 1',
              suppressed: false,
              kind: 'fillet' as const,
              mode: 'fillet' as const,
              edges: [{ featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e1' }],
              radiusMm: 3,
              tangentChain: true,
            },
            {
              id: 'chm-1',
              name: 'Chamfer 1',
              suppressed: false,
              kind: 'fillet' as const,
              mode: 'chamfer' as const,
              edges: [{ featureId: 'ex-1', roleA: 'cap:start', roleB: 'side:e2' }],
              radiusMm: 2,
              chamferType: 'distance-angle' as const,
              distanceMm: 2,
              angleDeg: 35,
              tangentChain: false,
            },
          ],
        },
      },
    };
    const packed = packProjectArchive({ document: next, appVersion: '0.0.0', savedAt: 1 });
    const reopened = unpackProjectArchive(packed).document;
    const reopenedComp = reopened.nodes[reopened.activeComponentId];
    expect(reopenedComp?.kind).toBe('component');
    if (reopenedComp?.kind === 'component') {
      expect(reopenedComp.features).toHaveLength(2);
      expect(reopenedComp.features[0]).toMatchObject({ id: 'fil-1', mode: 'fillet', radiusMm: 3 });
      expect(reopenedComp.features[1]).toMatchObject({
        id: 'chm-1',
        mode: 'chamfer',
        chamferType: 'distance-angle',
        angleDeg: 35,
      });
    }

    const corruptDoc = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: {
          ...comp,
          features: [
            {
              id: 'fil-bad',
              name: 'Fillet 1',
              suppressed: false,
              kind: 'fillet',
              mode: 'fillet',
              edges: [{ featureId: 'ex-1', roleA: '' }],
              radiusMm: 3,
              tangentChain: true,
            },
          ],
        },
      },
    };
    const corruptZip = zipSync({
      'manifest.json': strToU8(
        JSON.stringify({
          format: '3da',
          schemaVersion: CURRENT_SCHEMA_VERSION,
          appVersion: '0.0.0',
          savedAt: 1,
          document: corruptDoc,
        }),
      ),
    });
    expect(() => unpackProjectArchive(corruptZip)).toThrow(ImportSafetyError);
  });

  it('round-trips Revolve features in .3da archives and rejects malformed Revolve data', () => {
    const doc = createDocument({ name: 'Revolve.3da' });
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const revBase: RevolveFeature = {
      id: 'rev-1',
      name: 'Revolve 1',
      suppressed: false,
      kind: 'revolve',
      sketchId: 'sk-1',
      profileId: null,
      axis: { kind: 'base', axis: 'y' },
      angleMode: 'two-sides',
      angleDeg: 120,
      angle2Deg: 45,
      flip: true,
      operation: 'new-body',
    };
    const revLine: RevolveFeature = {
      id: 'rev-2',
      name: 'Revolve 2',
      suppressed: false,
      kind: 'revolve',
      sketchId: 'sk-1',
      profileId: null,
      axis: { kind: 'line', entityId: 'line-1' },
      angleMode: 'one-side',
      angleDeg: 180,
      flip: false,
      operation: 'cut',
      targetBodyIds: ['rev-1'],
    };
    const next = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: { ...comp, features: [revBase, revLine] },
      },
    };
    const packed = packProjectArchive({ document: next, appVersion: '0.0.0', savedAt: 1 });
    const reopened = unpackProjectArchive(packed).document;
    const reopenedComp = reopened.nodes[reopened.activeComponentId];
    expect(reopenedComp?.kind).toBe('component');
    if (reopenedComp?.kind === 'component') {
      expect(reopenedComp.features).toEqual([revBase, revLine]);
    }

    const malformedDoc = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: {
          ...comp,
          features: [{ ...revBase, angleDeg: 999 }],
        },
      },
    };
    const packedBad = packProjectArchive({ document: malformedDoc, savedAt: 1 });
    expect(() => unpackProjectArchive(packedBad)).toThrow(ImportSafetyError);
  });

  it('round-trips reference sketch entities in .3da and rejects invalid reference flags', () => {
    const doc = createDocument({ name: 'RefSketch.3da' });
    const comp = doc.nodes[doc.activeComponentId];
    const xyId = Object.values(doc.nodes).find((n) => n.kind === 'plane')?.id ?? '';
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const sketchNode: SketchNode = {
      id: 'sk-ref',
      kind: 'sketch',
      name: 'Sketch 2',
      parentId: comp.id,
      visible: true,
      locked: false,
      planeId: xyId,
      entities: {
        rp0: { id: 'rp0', kind: 'point', xMm: 0, yMm: 0, construction: false, reference: true },
        rp1: { id: 'rp1', kind: 'point', xMm: 60, yMm: 0, construction: false, reference: true },
        rl0: {
          id: 'rl0',
          kind: 'line',
          startPointId: 'rp0',
          endPointId: 'rp1',
          construction: false,
          reference: true,
        },
      },
      dimensions: {},
      constraints: {},
    };
    const next = {
      ...doc,
      nodes: { ...doc.nodes, [sketchNode.id]: sketchNode },
    };
    const packed = packProjectArchive({ document: next, savedAt: 1 });
    const reopened = unpackProjectArchive(packed).document;
    const reopenedSketch = reopened.nodes['sk-ref'];
    expect(reopenedSketch?.kind).toBe('sketch');
    if (reopenedSketch?.kind === 'sketch') {
      expect(reopenedSketch.entities['rl0']).toMatchObject({ reference: true });
      expect(reopenedSketch.entities['rp0']).toMatchObject({ reference: true });
    }

    const badDoc = {
      ...next,
      nodes: {
        ...next.nodes,
        'sk-ref': {
          ...sketchNode,
          entities: {
            ...sketchNode.entities,
            rl0: { ...sketchNode.entities.rl0, reference: 'yes' },
          },
        },
      },
    };
    const packedBad = packProjectArchive({
      document: badDoc as unknown as typeof next,
      savedAt: 1,
    });
    expect(() => unpackProjectArchive(packedBad)).toThrow(ImportSafetyError);
  });

  it('round-trips linked projections (projectedFrom) in .3da and rejects a malformed link', () => {
    const doc = createDocument({ name: 'Projected.3da' });
    const comp = doc.nodes[doc.activeComponentId];
    const xyId = Object.values(doc.nodes).find((n) => n.kind === 'plane')?.id ?? '';
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const projectedFrom = { ref: { featureId: 'f-1', roleA: 'top', roleB: 'front' }, stale: true };
    const sketchNode: SketchNode = {
      id: 'sk-proj',
      kind: 'sketch',
      name: 'Sketch 2',
      parentId: comp.id,
      visible: true,
      locked: false,
      planeId: xyId,
      entities: {
        pp0: {
          id: 'pp0',
          kind: 'point',
          xMm: 0,
          yMm: 0,
          construction: false,
          reference: true,
          projectedFrom,
        },
        pp1: {
          id: 'pp1',
          kind: 'point',
          xMm: 60,
          yMm: 0,
          construction: false,
          reference: true,
          projectedFrom,
        },
        pl0: {
          id: 'pl0',
          kind: 'line',
          startPointId: 'pp0',
          endPointId: 'pp1',
          construction: false,
          reference: true,
          projectedFrom,
        },
      },
      dimensions: {},
      constraints: {},
    };
    const next = { ...doc, nodes: { ...doc.nodes, [sketchNode.id]: sketchNode } };
    const reopened = unpackProjectArchive(
      packProjectArchive({ document: next, savedAt: 1 }),
    ).document;
    const back = reopened.nodes['sk-proj'];
    expect(back?.kind === 'sketch' && back.entities['pl0']).toMatchObject({ projectedFrom });

    const bad = {
      ...next,
      nodes: {
        ...next.nodes,
        'sk-proj': {
          ...sketchNode,
          entities: {
            ...sketchNode.entities,
            pl0: { ...sketchNode.entities.pl0, projectedFrom: { ref: { featureId: '' } } },
          },
        },
      },
    };
    const packedBad = packProjectArchive({ document: bad as unknown as typeof next, savedAt: 1 });
    expect(() => unpackProjectArchive(packedBad)).toThrow(ImportSafetyError);
  });

  it('round-trips driving and reference dimensions targeting face reference lines and points in .3da archives', () => {
    const doc = createDocument({ name: 'RefDimArchive' });
    const comp = doc.nodes[doc.activeComponentId];
    const xyId = Object.values(doc.nodes).find((n) => n.kind === 'plane')?.id ?? '';
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const sketchNode: SketchNode = {
      id: 'sk-ref-dim',
      kind: 'sketch',
      name: 'Sketch 2',
      parentId: comp.id,
      visible: true,
      locked: false,
      planeId: xyId,
      entities: {
        rp0: { id: 'rp0', kind: 'point', xMm: 0, yMm: 0, construction: false, reference: true },
        rp1: { id: 'rp1', kind: 'point', xMm: 0, yMm: 40, construction: false, reference: true },
        rl0: {
          id: 'rl0',
          kind: 'line',
          startPointId: 'rp0',
          endPointId: 'rp1',
          construction: false,
          reference: true,
        },
        up0: { id: 'up0', kind: 'point', xMm: 8, yMm: 5, construction: false },
        up1: { id: 'up1', kind: 'point', xMm: 8, yMm: 35, construction: false },
        ul0: {
          id: 'ul0',
          kind: 'line',
          startPointId: 'up0',
          endPointId: 'up1',
          construction: false,
        },
      },
      dimensions: {
        dLine: {
          id: 'dLine',
          kind: 'distance',
          entityIds: ['ul0', 'rl0'],
          value: 8,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 4, y: 20 },
        },
        dPoint: {
          id: 'dPoint',
          kind: 'distance',
          entityIds: ['rp0', 'ul0'],
          value: 8,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 4, y: 2 },
        },
        dRefOnly: {
          id: 'dRefOnly',
          kind: 'distance',
          entityIds: ['ul0', 'rl0'],
          value: 8,
          locked: false,
          reference: true,
          labelOffsetMm: { x: 4, y: 25 },
        },
      },
      constraints: {},
    };
    const next = { ...doc, nodes: { ...doc.nodes, [sketchNode.id]: sketchNode } };
    const packed = packProjectArchive({ document: next, savedAt: 1 });
    const reopened = unpackProjectArchive(packed).document;
    const reopenedSketch = reopened.nodes['sk-ref-dim'];
    expect(reopenedSketch?.kind).toBe('sketch');
    if (reopenedSketch?.kind === 'sketch') {
      expect(reopenedSketch.dimensions.dLine).toEqual(sketchNode.dimensions.dLine);
      expect(reopenedSketch.dimensions.dPoint).toEqual(sketchNode.dimensions.dPoint);
      expect(reopenedSketch.dimensions.dRefOnly).toEqual(sketchNode.dimensions.dRefOnly);
      // Old sketches without layers/layerId/machineExport load unchanged and default to Cut
      expect(getSketchLayers(reopenedSketch)[0]?.name).toBe('Cut');
      const ul0 = reopenedSketch.entities.ul0;
      expect(ul0).toBeDefined();
      if (ul0) expect(resolveEntityLayerId(reopenedSketch, ul0)).toBe('layer-cut');
    }
    expect(reopened.machineExport).toBeUndefined();
  });

  it('round-trips sketch layers, entity layerId, activeLayerId, and machineExport in .3da archives', () => {
    const doc = createDocument({ name: 'LaserPlate' });
    const comp = doc.nodes[doc.activeComponentId];
    const xyId = Object.values(doc.nodes).find((n) => n.kind === 'plane')?.id ?? '';
    if (comp?.kind !== 'component') throw new Error('expected active component');
    const layers = [
      { id: 'layer-cut', name: 'Cut', color: '#e5534b', intent: 'cut' as const },
      { id: 'layer-eng', name: 'Engrave', color: '#ff8a3d', intent: 'engrave' as const },
    ];
    const sketchNode: SketchNode = {
      id: 'sk-layers',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: comp.id,
      visible: true,
      locked: false,
      planeId: xyId,
      layers,
      activeLayerId: 'layer-eng',
      entities: {
        c0: {
          id: 'c0',
          kind: 'point',
          xMm: 10,
          yMm: 10,
          construction: false,
          layerId: 'layer-eng',
        },
        cir: {
          id: 'cir',
          kind: 'circle',
          centerPointId: 'c0',
          diameterMm: 8,
          construction: false,
          layerId: 'layer-eng',
        },
      },
      dimensions: {},
      constraints: {},
    };
    const machineExport = {
      ...createDefaultMachineExportSettings(layers, 'laser', 'LaserPlate'),
      kerfMm: 0.1,
    };
    const next = {
      ...doc,
      activeSketchId: sketchNode.id,
      machineExport,
      nodes: {
        ...doc.nodes,
        [comp.id]: { ...comp, childIds: [...comp.childIds, sketchNode.id] },
        [sketchNode.id]: sketchNode,
      },
    };
    const packed = packProjectArchive({ document: next, savedAt: 1 });
    const reopened = unpackProjectArchive(packed).document;
    expect(reopened.machineExport).toEqual(machineExport);
    const reopenedSketch = reopened.nodes['sk-layers'];
    expect(reopenedSketch?.kind).toBe('sketch');
    if (reopenedSketch?.kind === 'sketch') {
      expect(reopenedSketch.layers).toEqual(layers);
      expect(reopenedSketch.activeLayerId).toBe('layer-eng');
      expect(reopenedSketch.entities.cir?.layerId).toBe('layer-eng');
    }

    const knifeExport = {
      ...createDefaultMachineExportSettings(layers, 'drag-knife', 'KnifePlate'),
      knifeFormat: 'hpgl' as const,
      knifeOffsetMm: 0.35,
      knifeSwivelDeg: 25,
      knifeDownZMm: -0.8,
      knifeUpZMm: 3,
      fileName: 'knifeplate.plt',
    };
    const knifePacked = packProjectArchive({
      document: { ...next, machineExport: knifeExport },
      savedAt: 1,
    });
    expect(unpackProjectArchive(knifePacked).document.machineExport).toEqual(knifeExport);

    // Old archive without kerfMm or knife* fields still loads cleanly
    const legacyMachineExport = {
      machine: 'laser' as const,
      controller: 'grbl' as const,
      powerMode: 'm4' as const,
      penLiftMode: 'z' as const,
      penUpZMm: 5,
      penDownZMm: 0,
      penUpServo: 90,
      penDownServo: 30,
      order: 'inside-first' as const,
      fileName: 'legacy.gcode',
      layers: machineExport.layers,
    };
    const legacyPacked = packProjectArchive({
      document: { ...next, machineExport: legacyMachineExport },
      savedAt: 1,
    });
    expect(unpackProjectArchive(legacyPacked).document.machineExport).toEqual(legacyMachineExport);

    // Invalid kerf / knife fields are rejected
    const badKerfPacked = packProjectArchive({
      document: { ...next, machineExport: { ...machineExport, kerfMm: 3 } },
      savedAt: 1,
    });
    expect(() => unpackProjectArchive(badKerfPacked)).toThrow(ImportSafetyError);
    const badKnifePacked = packProjectArchive({
      document: { ...next, machineExport: { ...knifeExport, knifeOffsetMm: 0.01 } },
      savedAt: 1,
    });
    expect(() => unpackProjectArchive(badKnifePacked)).toThrow(ImportSafetyError);

    // DXF formats round-trip and unknown format strings fall back to 'gcode' on load
    const dxfLaserExport = { ...machineExport, laserFormat: 'dxf' as const, fileName: 'plate.dxf' };
    const dxfLaserPacked = packProjectArchive({
      document: { ...next, machineExport: dxfLaserExport },
      savedAt: 1,
    });
    expect(unpackProjectArchive(dxfLaserPacked).document.machineExport).toEqual(dxfLaserExport);

    const dxfKnifeExport = { ...knifeExport, knifeFormat: 'dxf' as const, fileName: 'knife.dxf' };
    const dxfKnifePacked = packProjectArchive({
      document: { ...next, machineExport: dxfKnifeExport },
      savedAt: 1,
    });
    expect(unpackProjectArchive(dxfKnifePacked).document.machineExport).toEqual(dxfKnifeExport);

    const unknownFormatsPacked = packProjectArchive({
      document: {
        ...next,
        machineExport: {
          ...machineExport,
          laserFormat: 'svg' as unknown as 'gcode',
          knifeFormat: 'plt' as unknown as 'gcode',
        },
      },
      savedAt: 1,
    });
    const reopenedUnknown = unpackProjectArchive(unknownFormatsPacked).document.machineExport;
    expect(reopenedUnknown?.laserFormat).toBe('gcode');
    expect(reopenedUnknown?.knifeFormat).toBe('gcode');

    // CNC router settings round-trip and invalid CNC settings are rejected
    const cncExport = {
      ...createDefaultMachineExportSettings(layers, 'cnc-router', 'CncPlate'),
      fileName: 'cncplate.nc',
    };
    const cncPacked = packProjectArchive({
      document: { ...next, machineExport: cncExport },
      savedAt: 1,
    });
    expect(unpackProjectArchive(cncPacked).document.machineExport).toEqual(cncExport);

    const baseCnc = cncExport.cnc;
    if (!baseCnc) throw new Error('expected cnc defaults');
    const badCncPacked = packProjectArchive({
      document: {
        ...next,
        machineExport: {
          ...cncExport,
          cnc: { ...baseCnc, spindleRpm: 25000 },
        },
      },
      savedAt: 1,
    });
    expect(() => unpackProjectArchive(badCncPacked)).toThrow(ImportSafetyError);
  });

  it('round-trips SketchEllipseEntity in .3da archives and rejects invalid ellipse data', () => {
    const doc = createDocument({ name: 'Ellipse.3da' });
    const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
    const withEllipse = (majorRadiusMm: number) => {
      const skNode: SketchNode = {
        id: 'sk-1',
        kind: 'sketch',
        name: 'Sketch 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        planeId,
        entities: {
          c1: { id: 'c1', kind: 'point', xMm: 30, yMm: 10, construction: false },
          e1: {
            id: 'e1',
            kind: 'ellipse',
            centerPointId: 'c1',
            majorRadiusMm,
            minorRadiusMm: 16,
            angleDeg: 20,
            construction: false,
          },
        },
        dimensions: {},
        constraints: {},
      };
      return packProjectArchive({
        document: { ...doc, nodes: { ...doc.nodes, 'sk-1': skNode } },
        savedAt: 1,
      });
    };
    const reopened = unpackProjectArchive(withEllipse(30));
    const sk = reopened.document.nodes['sk-1'];
    expect(sk?.kind === 'sketch' ? sk.entities.e1 : undefined).toEqual({
      id: 'e1',
      kind: 'ellipse',
      centerPointId: 'c1',
      majorRadiusMm: 30,
      minorRadiusMm: 16,
      angleDeg: 20,
      construction: false,
    });
    expect(() => unpackProjectArchive(withEllipse(-5))).toThrow(ImportSafetyError);
  });
});
