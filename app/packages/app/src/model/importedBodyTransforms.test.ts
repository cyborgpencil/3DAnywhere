import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  createDocument,
  createDocumentStore,
  type BodyNode,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { PolygonMesh } from '@3da/mesh';
import { parseStl } from '@3da/io';
import type { WorldSolidMeshData } from '@3da/render';
import { setImportedBodies, type ImportedBodyRecord } from '../files/importRegistry';
import { buildMeshExport } from '../files/fileTransfer';
import { collectImportedStepTransforms, stepExportCacheKey } from '../files/stepExport';
import { getMeshStore } from '../meshMode/meshRegistry';
import type { AppRuntime } from '../runtime';
import {
  applySolidMovesToImportedMesh,
  applySolidMovesToMeshData,
  canonicalSolidTargetId,
  collectActiveSolidMovesForBody,
  computePositionsAabbCenter,
  solidMatchesTargetId,
  solidMovesSignature,
} from './importedBodyTransforms';
import { resolveSolidTargetIds } from './moveAdapter';
import { toWorldSolids } from './partSketchInput';

function boxPositions(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): Float32Array {
  return new Float32Array([
    x0,
    y0,
    z0,
    x1,
    y0,
    z0,
    x1,
    y1,
    z0,
    x0,
    y1,
    z0,
    x0,
    y0,
    z1,
    x1,
    y0,
    z1,
    x1,
    y1,
    z1,
    x0,
    y1,
    z1,
  ]);
}

function boxIndices(): Uint32Array {
  return new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]);
}

function makeImportedBoxRecord(bodyId: NodeId, kernelHandleId?: string): ImportedBodyRecord {
  const positionsMm = boxPositions(0, 0, 0, 10, 20, 30);
  const indices = boxIndices();
  const normals = new Float32Array(positionsMm.length);
  for (let i = 0; i < normals.length; i += 3) normals[i + 2] = 1;
  return {
    bodyId,
    format: kernelHandleId ? 'step' : 'stl',
    fileName: kernelHandleId ? 'part.step' : 'part.stl',
    mesh: { positionsMm, indices, triangleCount: indices.length / 3, unitsAssumed: 'mm' },
    sourceBytes: new Uint8Array([1, 2, 3]),
    ...(kernelHandleId
      ? {
          kernelHandleId,
          kernelMesh: {
            positionsMm,
            normals,
            indices,
            triangleCount: indices.length / 3,
            edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]),
            edgeGroups: [{ edgeId: 1, start: 0, count: 2 }],
            faceCentersMm: new Float32Array([5, 10, 15]),
          },
        }
      : {}),
  };
}

function makePolygonBox(): PolygonMesh {
  const positionsMm = boxPositions(0, 0, 0, 10, 20, 30);
  const faceIndices = boxIndices();
  const faceOffsets = new Uint32Array(13);
  for (let i = 0; i <= 12; i += 1) faceOffsets[i] = i * 3;
  return { positionsMm, faceIndices, faceOffsets };
}

function addBodyNode(
  doc: ProjectDocument,
  bodyId: NodeId,
  name: string,
  extra?: Partial<BodyNode>,
): ProjectDocument {
  const store = createDocumentStore(doc);
  store.dispatch(
    addNodeCommand({
      id: bodyId,
      kind: 'body',
      name,
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: null,
      ...extra,
    }),
  );
  return store.getDocument();
}

function addMoveFeature(
  doc: ProjectDocument,
  id: NodeId,
  targetIds: readonly NodeId[],
  deltaMm: { x: number; y: number; z: number },
  extra?: Partial<MoveFeature>,
): ProjectDocument {
  const store = createDocumentStore(doc);
  store.dispatch(
    addFeatureCommand(doc.activeComponentId, {
      id,
      kind: 'move',
      name: `Move ${id}`,
      suppressed: false,
      targetKind: 'solid',
      targetIds,
      deltaMm,
      ...extra,
    }),
  );
  return store.getDocument();
}

describe('importedBodyTransforms', () => {
  it('resolves canonical target IDs for feature, STEP, and STL mesh solids', () => {
    const stepRec = makeImportedBoxRecord('body-step', 'occt-h-99');
    expect(
      resolveSolidTargetIds(
        [
          { kind: 'body', handleId: 'h-feat' },
          { kind: 'body', handleId: 'occt-h-99' },
          { kind: 'body', handleId: 'mesh:body-stl' },
        ],
        [
          {
            handleId: 'h-feat',
            featureId: 'feat-1',
            mesh: {
              positionsMm: new Float32Array(),
              normals: new Float32Array(),
              indices: new Uint32Array(),
              triangleCount: 0,
            },
          },
          {
            handleId: 'occt-h-99',
            featureId: null,
            bodyId: 'body-step',
            mesh: {
              positionsMm: new Float32Array(),
              normals: new Float32Array(),
              indices: new Uint32Array(),
              triangleCount: 0,
            },
          },
          {
            handleId: 'mesh:body-stl',
            featureId: null,
            bodyId: 'body-stl',
            mesh: {
              positionsMm: new Float32Array(),
              normals: new Float32Array(),
              indices: new Uint32Array(),
              triangleCount: 0,
            },
          },
        ],
        [stepRec],
      ),
    ).toEqual(['feat-1', 'body-step', 'body-stl']);

    expect(canonicalSolidTargetId({ handleId: 'occt-h-99', featureId: null }, [stepRec])).toBe(
      'body-step',
    );
    expect(
      solidMatchesTargetId({ handleId: 'mesh:body-stl', featureId: null, bodyId: 'body-stl' }, [
        'body-stl',
      ]),
    ).toBe(true);
    expect(
      solidMatchesTargetId({ handleId: 'occt-h-99', featureId: null, bodyId: 'body-step' }, [
        'body-step',
      ]),
    ).toBe(true);
  });

  it('applies chained translate/rotate/scale moves in timeline order, respects suppress/rollback, and caches meshVersion', () => {
    const base: WorldSolidMeshData = {
      positionsMm: boxPositions(0, 0, 0, 10, 20, 30),
      normals: new Float32Array([
        0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
      ]),
      indices: boxIndices(),
      triangleCount: 12,
      edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]),
      faceCentersMm: new Float32Array([5, 10, 15]),
    };

    const m1: MoveFeature = {
      id: 'mv-1',
      kind: 'move',
      name: 'Move 1',
      suppressed: false,
      targetKind: 'solid',
      targetIds: ['body-1'],
      deltaMm: { x: -8, y: 0, z: 0 },
    };
    const m2: MoveFeature = {
      id: 'mv-2',
      kind: 'move',
      name: 'Move 2',
      suppressed: false,
      targetKind: 'solid',
      targetIds: ['body-1'],
      deltaMm: { x: 0, y: 0, z: 0 },
      scale: { x: 2, y: 2, z: 2 },
    };
    const m3: MoveFeature = {
      id: 'mv-3',
      kind: 'move',
      name: 'Move 3',
      suppressed: false,
      targetKind: 'solid',
      targetIds: ['body-1'],
      deltaMm: { x: 0, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 90 },
      pivotMm: { x: 0, y: 0, z: 0 },
    };

    const moved1 = applySolidMovesToMeshData(base, [m1], 'b1:1');
    const moved1Again = applySolidMovesToMeshData(base, [m1], 'b1:1');
    expect(moved1Again).toBe(moved1);
    expect(moved1.meshVersion).toContain('@mv:');
    expect(computePositionsAabbCenter(moved1.positionsMm).x).toBeCloseTo(-3, 5);
    expect(moved1.edgePositionsMm?.[0]).toBeCloseTo(-8, 5);
    expect(moved1.faceCentersMm?.[0]).toBeCloseTo(-3, 5);

    const moved12 = applySolidMovesToMeshData(base, [m1, m2], 'b1:1');
    expect(moved12.meshVersion).not.toBe(moved1.meshVersion);
    // Center stays at (-3, 10, 15) when scaled about AABB center, span doubles from 10->20 ([-13..7]).
    expect(computePositionsAabbCenter(moved12.positionsMm).x).toBeCloseTo(-3, 5);
    expect(Math.min(...Array.from(moved12.positionsMm).filter((_, i) => i % 3 === 0))).toBeCloseTo(
      -13,
      5,
    );

    const moved3 = applySolidMovesToMeshData(base, [m3], 'b1:1');
    expect(moved3.positionsMm[3]).toBeCloseTo(0, 4); // (10, 0, 0) rotated +90 Z -> (0, 10, 0)
    expect(moved3.positionsMm[4]).toBeCloseTo(10, 4);

    // Unmoved reverts meshVersion key.
    const reverted = applySolidMovesToMeshData(base, [], 'b1:1');
    expect(reverted.meshVersion).toBe('b1:1');
    expect(solidMovesSignature([])).toBe('');

    // Suppress and rollback filter.
    let doc = addBodyNode(createDocument({ name: 'Imp' }), 'body-1', 'Imported');
    doc = addMoveFeature(doc, 'mv-1', ['body-1'], { x: -8, y: 0, z: 0 });
    doc = addMoveFeature(doc, 'mv-2', ['body-1'], { x: 5, y: 0, z: 0 }, { suppressed: true });
    expect(collectActiveSolidMovesForBody(doc, 'body-1', 'mesh:body-1').map((m) => m.id)).toEqual([
      'mv-1',
    ]);
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('no comp');
    const rolledBack: ProjectDocument = {
      ...doc,
      nodes: { ...doc.nodes, [comp.id]: { ...comp, rollback: { mode: 'start' } } },
    };
    expect(collectActiveSolidMovesForBody(rolledBack, 'body-1', 'mesh:body-1')).toEqual([]);
  });

  it('replays Move rows in toWorldSolids and buildMeshExport for STEP and STL mesh bodies, and invalidates STEP cache', () => {
    const stepRec = makeImportedBoxRecord('body-step', 'occt-step-7');
    setImportedBodies([stepRec]);
    const meshStore = getMeshStore();
    meshStore.clear();
    const poly = makePolygonBox();
    meshStore.put({ id: 'mesh-stl', version: 1 }, poly);

    let doc = createDocument({ name: 'Moved Imports' });
    doc = addBodyNode(doc, 'body-step', 'STEP Part');
    doc = addBodyNode(doc, 'body-stl', 'STL Part', {
      geometry: 'mesh',
      meshRef: { id: 'mesh-stl', version: 1 },
    });
    const baseSolids = toWorldSolids(doc, [], false, [stepRec], 1);
    expect(baseSolids).toHaveLength(2);
    const [baseFirst, baseSecond] = baseSolids;
    if (!baseFirst || !baseSecond) throw new Error('expected 2 base solids');
    expect(computePositionsAabbCenter(baseFirst.mesh.positionsMm).x).toBeCloseTo(5, 5);
    expect(computePositionsAabbCenter(baseSecond.mesh.positionsMm).x).toBeCloseTo(5, 5);

    const mockRuntime = {
      store: { getDocument: () => doc },
      model: { rebuild: { getMeshes: () => [] } },
    } as unknown as AppRuntime;
    const keyBefore = stepExportCacheKey(mockRuntime, ['occt-step-7']);

    doc = addMoveFeature(doc, 'mv-step', ['body-step'], { x: -8, y: 0, z: 0 });
    doc = addMoveFeature(doc, 'mv-stl', ['body-stl'], { x: 12, y: 0, z: 0 });

    const movedSolids = toWorldSolids(doc, [], false, [stepRec], 1);
    const stepSolid = movedSolids.find((s) => s.bodyId === 'body-step');
    const stlSolid = movedSolids.find((s) => s.bodyId === 'body-stl');
    if (!stepSolid || !stlSolid) throw new Error('expected moved STEP and STL solids');
    expect(computePositionsAabbCenter(stepSolid.mesh.positionsMm).x).toBeCloseTo(-3, 5);
    expect(computePositionsAabbCenter(stlSolid.mesh.positionsMm).x).toBeCloseTo(17, 5);

    const movedImported = applySolidMovesToImportedMesh(
      stepRec.mesh,
      collectActiveSolidMovesForBody(doc, 'body-step', 'occt-step-7'),
    );
    expect(computePositionsAabbCenter(movedImported.positionsMm).x).toBeCloseTo(-3, 5);

    // Exported STL must reflect both moved bodies (no layFlat shift).
    const keyAfter = stepExportCacheKey(mockRuntime, ['occt-step-7']);
    expect(keyAfter).not.toBe(keyBefore);
    expect(collectImportedStepTransforms(mockRuntime)).toEqual({
      'occt-step-7': [{ deltaMm: { x: -8, y: 0, z: 0 } }],
    });

    const stlFile = buildMeshExport(mockRuntime, 'stl', { layFlat: false });
    expect(stlFile).not.toBeNull();
    setImportedBodies([]);
    meshStore.clear();
  });

  it('writes moved vertex coordinates into the exported STL buffer', async () => {
    const stepRec = makeImportedBoxRecord('body-step', 'occt-step-9');
    setImportedBodies([stepRec]);
    let doc = createDocument({ name: 'Shift Export' });
    doc = addBodyNode(doc, 'body-step', 'STEP Box');
    doc = addMoveFeature(doc, 'mv-1', ['body-step'], { x: -8, y: 3, z: 0 });
    const mockRuntime = {
      store: { getDocument: () => doc },
      model: { rebuild: { getMeshes: () => [] } },
    } as unknown as AppRuntime;
    const stlFile = buildMeshExport(mockRuntime, 'stl', { layFlat: false });
    if (!stlFile) throw new Error('expected STL export file');
    const bytes = new Uint8Array(await stlFile.arrayBuffer());
    const parsed = parseStl(bytes);
    const center = computePositionsAabbCenter(parsed.positionsMm);
    expect(center.x).toBeCloseTo(-3, 4);
    expect(center.y).toBeCloseTo(13, 4);
    expect(center.z).toBeCloseTo(15, 4);
    setImportedBodies([]);
  });
});
