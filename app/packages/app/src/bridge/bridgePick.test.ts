import { describe, expect, it } from 'vitest';
import {
  createDocument,
  type ComponentNode,
  type PlaneNode,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import { isPointOnOrInsideMesh, type BoundingBoxMm, type RebuildResult } from '@3da/kernel';
import { tessellateBox } from '../../../kernel/src/fake/geometry';
import type { BodyMeshView } from '../model/rebuildController';
import { frameForSketch } from '../model/buildKernelProfiles';
import { resolveBridgePoint } from './bridgeKernelPoints';
import {
  collectAllBridgeNodes,
  collectClosedBridgeSketches,
  collectVisibleBridgeNodes,
} from './bridgePick';
import { resolveBridgeTargetBodyIds } from './bridgeSessionHelpers';
import { isSameBodyBridge } from './bridgeSupportHelpers';

function boxView(handleId: string, featureId: string, bbox: BoundingBoxMm): BodyMeshView {
  const m = tessellateBox(handleId, bbox, 'preview');
  return {
    handleId,
    featureId,
    mesh: {
      handleId,
      triangleCount: m.triangleCount,
      positionsMm: m.positionsMm,
      indices: m.indices,
      normals: m.normals,
      boundingBoxMm: m.boundingBoxMm,
      faceGroups: [],
      edgeGroups: [],
    },
  };
}

function buildLBracketDoc(): {
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly lastRebuild: RebuildResult;
} {
  let seq = 0;
  const doc = createDocument({
    name: 'Bridge Pick Doc',
    idGenerator: () => {
      seq += 1;
      return `id-${String(seq)}`;
    },
  });
  const compId = doc.activeComponentId;
  const comp = doc.nodes[compId] as ComponentNode;

  const offsetPlane: PlaneNode = {
    id: 'pl-offset-30',
    kind: 'plane',
    name: 'Offset Plane',
    parentId: compId,
    visible: true,
    locked: false,
    originMm: { x: 0, y: 0, z: 30 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    source: { kind: 'offset', referencePlaneId: comp.childIds[0], offsetMm: 30 },
  };
  const offsetSketch: SketchNode = {
    id: 'sk-offset',
    kind: 'sketch',
    name: 'Offset Sketch',
    parentId: compId,
    visible: true,
    locked: false,
    planeId: 'pl-offset-30',
    entities: {
      'pt-on-upright': {
        id: 'pt-on-upright',
        kind: 'point',
        xMm: 55,
        yMm: 20,
        construction: false,
      },
      'pt-open-air': { id: 'pt-open-air', kind: 'point', xMm: 15, yMm: 20, construction: false },
    },
    constraints: {},
    dimensions: {},
  };
  const baseSketch: SketchNode = {
    id: 'sk-base-hidden',
    kind: 'sketch',
    name: 'Base Sketch',
    parentId: compId,
    visible: false,
    locked: false,
    planeId: comp.childIds[0] ?? 'id-3',
    entities: {
      'pt-on-base': { id: 'pt-on-base', kind: 'point', xMm: 20, yMm: 20, construction: false },
    },
    constraints: {},
    dimensions: {},
  };
  const sketch3d: SketchNode = {
    id: 'sk-3d',
    kind: 'sketch',
    name: '3D Sketch',
    parentId: compId,
    visible: true,
    locked: false,
    planeId: comp.childIds[0] ?? 'id-3',
    space: '3d',
    entities: {
      'pt-3d': { id: 'pt-3d', kind: 'point', xMm: 55, yMm: 20, zMm: 30, construction: false },
    },
    constraints: {},
    dimensions: {},
  };

  const builtDoc: ProjectDocument = {
    ...doc,
    nodes: {
      ...doc.nodes,
      'pl-offset-30': offsetPlane,
      'sk-offset': offsetSketch,
      'sk-base-hidden': baseSketch,
      'sk-3d': sketch3d,
      [compId]: {
        ...comp,
        childIds: [...comp.childIds, 'pl-offset-30', 'sk-offset', 'sk-base-hidden', 'sk-3d'],
      },
    },
  };

  const meshes: BodyMeshView[] = [
    boxView('h-lbracket', 'ex-lbracket', {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 60, y: 40, z: 5 },
    }),
    boxView('h-lbracket-upright', 'ex-lbracket', {
      min: { x: 55, y: 0, z: 5 },
      max: { x: 60, y: 40, z: 50 },
    }),
  ];
  const lastRebuild: RebuildResult = {
    status: 'ok',
    rolledBackToLastGood: false,
    shapes: [
      {
        handleId: 'h-lbracket',
        featureId: 'ex-lbracket',
        volumeMm3: 21_000,
        boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 60, y: 40, z: 50 } },
        faceCount: 10,
        edgeCount: 24,
      },
    ],
    featureReports: [],
  };
  return { doc: builtDoc, meshes, lastRebuild };
}

describe('bridgePick geometric ownership, 3D sketch, and hidden sketch edit', () => {
  it('resolves body ownership on offset planes, rejects open-air corners, supports 3D sketch points, and keeps hidden sketches editable', () => {
    const { doc, meshes, lastRebuild } = buildLBracketDoc();

    const visible = collectVisibleBridgeNodes(
      doc,
      lastRebuild,
      meshes,
      null,
      isPointOnOrInsideMesh,
    );
    const all = collectAllBridgeNodes(doc, lastRebuild, meshes, null, isPointOnOrInsideMesh);

    const onUpright = visible.find(
      (n) => n.sketchId === 'sk-offset' && n.pointId === 'pt-on-upright',
    );
    const openAir = visible.find((n) => n.sketchId === 'sk-offset' && n.pointId === 'pt-open-air');
    const pt3d = visible.find((n) => n.sketchId === 'sk-3d' && n.pointId === 'pt-3d');
    const hiddenBaseVisible = visible.find((n) => n.sketchId === 'sk-base-hidden');
    const hiddenBaseAll = all.find(
      (n) => n.sketchId === 'sk-base-hidden' && n.pointId === 'pt-on-base',
    );

    expect(onUpright?.ownerBodyIds).toEqual(['ex-lbracket']);
    expect(openAir?.ownerBodyIds).toEqual([]);
    expect(openAir?.ownerBodyId).toBeNull();
    expect(pt3d?.worldMm).toEqual({ x: 55, y: 20, z: 30 });
    expect(pt3d?.ownerBodyIds).toEqual(['ex-lbracket']);
    expect(hiddenBaseVisible).toBeUndefined();
    expect(hiddenBaseAll?.ownerBodyIds).toEqual(['ex-lbracket']);

    expect(isSameBodyBridge(onUpright ?? null, hiddenBaseAll ?? null)).toBe(true);
    expect(isSameBodyBridge(openAir ?? null, hiddenBaseAll ?? null)).toBe(false);
    expect(resolveBridgeTargetBodyIds(openAir ?? null, hiddenBaseAll ?? null)).toEqual([
      'ex-lbracket',
    ]);

    // 3D sketch point resolves its exact Z coordinate in kernel input and leaves face ownerBodyId unset.
    const kernelPt3d = resolveBridgePoint(
      doc,
      { sketchId: 'sk-3d', pointId: 'pt-3d' },
      frameForSketch,
      lastRebuild,
    );
    expect(kernelPt3d?.pointMm).toEqual({ x: 55, y: 20, z: 30 });
    expect(kernelPt3d?.ownerBodyId).toBeUndefined();
  });

  it('includes closed sketches inside the 2D folder for custom Bridge profiles', () => {
    const { doc } = buildLBracketDoc();
    const sk2d: SketchNode = {
      id: 'sk-in-2d',
      kind: 'sketch',
      name: 'Fitted 2D Profile',
      parentId: 'folder-2d',
      visible: true,
      locked: false,
      planeId: 'plane-xy',
      entities: {
        p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        c0: { id: 'c0', kind: 'circle', centerPointId: 'p0', diameterMm: 10, construction: false },
      },
      constraints: {},
      dimensions: {},
    };
    const nextDoc: ProjectDocument = {
      ...doc,
      nodes: {
        ...doc.nodes,
        'folder-2d': {
          id: 'folder-2d',
          kind: 'folder',
          name: '2D',
          role: '2d',
          parentId: null,
          visible: true,
          locked: false,
          childIds: ['sk-in-2d'],
        },
        'sk-in-2d': sk2d,
      },
    };
    const profiles = collectClosedBridgeSketches(nextDoc);
    expect(profiles.some((p) => p.id === 'sk-in-2d')).toBe(true);
  });
});
