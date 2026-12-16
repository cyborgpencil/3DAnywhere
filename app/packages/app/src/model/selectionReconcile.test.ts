import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  type ProjectDocument,
} from '@3da/core';
import type { KernelMeshData } from '@3da/kernel';
import type { ModelSelectionRef, MoveGizmoRenderState, WorldSolidMesh } from '@3da/render';
import type { BodyMeshView } from './rebuildController';
import {
  collectSuppressedEditingHandles,
  filterRenderedSelectionRefs,
  reconcileSelectionRefsOnRebuild,
} from './selectionReconcile';

function makeMesh(
  handleId: string,
  version: string,
  options?: { faceRole?: string; edgeId?: number },
): KernelMeshData {
  return {
    handleId,
    positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    indices: new Uint32Array([0, 1, 2]),
    triangleCount: 1,
    boundingBoxMm: {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 10, y: 10, z: 0 },
    },
    faceGroups: [
      {
        faceId: 4,
        start: 0,
        count: 1,
        ...(options?.faceRole ? { role: options.faceRole } : {}),
      },
    ],
    edgeGroups:
      options?.edgeId !== undefined ? [{ edgeId: options.edgeId, start: 0, count: 1 }] : [],
    meshVersion: version,
  };
}

describe('selectionReconcile', () => {
  it('remaps body selection across parametric object regeneration and clears stale edge/vertex refs', () => {
    const store = createDocumentStore(createDocument({ name: 'Test' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Seed extrude', [
      addFeatureCommand(compId, {
        id: 'f-old-base',
        kind: 'extrude',
        name: 'L-Bracket',
        suppressed: false,
        sketchId: 'sk-1',
        profileId: null,
        distanceMm: 6,
        direction: 'positive',
      }),
    ]);
    const seeded = store.getDocument();
    const prevDoc: ProjectDocument = {
      ...seeded,
      parametricObjects: [
        {
          id: 'param-lb-1',
          definitionId: 'l-bracket',
          name: 'Parametric L-Bracket',
          values: {},
          componentId: compId,
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: ['f-old-base', 'f-old-leg-b-holes'],
          updatedAt: 1000,
        },
      ],
    };

    const nextDoc: ProjectDocument = {
      ...prevDoc,
      parametricObjects: [
        {
          id: 'param-lb-1',
          definitionId: 'l-bracket',
          name: 'Parametric L-Bracket',
          values: {},
          componentId: compId,
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: ['f-new-base', 'f-new-leg-b-holes'],
          updatedAt: 2000,
        },
      ],
    };

    const prevMeshes: readonly BodyMeshView[] = [
      {
        handleId: 'solid-1',
        featureId: 'f-old-base',
        mesh: makeMesh('solid-1', 'v1', { edgeId: 7, faceRole: 'cap:end' }),
      },
    ];
    const nextMeshes: readonly BodyMeshView[] = [
      {
        handleId: 'solid-9',
        featureId: 'f-new-base',
        mesh: makeMesh('solid-9', 'v2', { edgeId: 7, faceRole: 'cap:end' }),
      },
    ];

    const refs: readonly ModelSelectionRef[] = [
      { kind: 'body', handleId: 'solid-1' },
      { kind: 'edge', handleId: 'solid-1', edgeId: 7 },
      { kind: 'vertex', handleId: 'solid-1', vertexId: 0 },
      { kind: 'face', handleId: 'solid-1', faceId: 4 },
    ];

    const next = reconcileSelectionRefsOnRebuild({
      prevDoc,
      nextDoc,
      prevMeshes,
      nextMeshes,
      refs,
    });

    expect(next).toEqual([
      { kind: 'body', handleId: 'solid-9' },
      { kind: 'face', handleId: 'solid-9', faceId: 4 },
    ]);
  });

  it('keeps edge/vertex refs when meshVersion is unchanged and drops face refs when role disappears', () => {
    const base = createDocument({ name: 'Test' });
    const prevMeshes: readonly BodyMeshView[] = [
      {
        handleId: 'solid-1',
        featureId: 'f-1',
        mesh: makeMesh('solid-1', 'v1', { edgeId: 3, faceRole: 'cap:top' }),
      },
    ];
    const sameMeshes: readonly BodyMeshView[] = [
      {
        handleId: 'solid-1',
        featureId: 'f-1',
        mesh: makeMesh('solid-1', 'v1', { edgeId: 3, faceRole: 'cap:top' }),
      },
    ];
    const refs: readonly ModelSelectionRef[] = [
      { kind: 'edge', handleId: 'solid-1', edgeId: 3 },
      { kind: 'vertex', handleId: 'solid-1', vertexId: 1 },
      { kind: 'face', handleId: 'solid-1', faceId: 4 },
    ];
    expect(
      reconcileSelectionRefsOnRebuild({
        prevDoc: base,
        nextDoc: base,
        prevMeshes,
        nextMeshes: sameMeshes,
        refs,
      }),
    ).toEqual(refs);

    const changedNoRole: readonly BodyMeshView[] = [
      { handleId: 'solid-2', featureId: 'f-1', mesh: makeMesh('solid-2', 'v2', { edgeId: 3 }) },
    ];
    expect(
      reconcileSelectionRefsOnRebuild({
        prevDoc: base,
        nextDoc: base,
        prevMeshes,
        nextMeshes: changedNoRole,
        refs,
      }),
    ).toEqual([]);
  });

  it('suppresses stale outlines during live parametric edit and non-zero Move/Rotate/Scale', () => {
    const base = createDocument({ name: 'Test' });
    const doc: ProjectDocument = {
      ...base,
      parametricObjects: [
        {
          id: 'param-1',
          definitionId: 'l-bracket',
          name: 'L-Bracket',
          values: {},
          componentId: base.activeComponentId,
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: ['f-lb-1'],
          updatedAt: 1000,
        },
      ],
    };
    const solids: readonly WorldSolidMesh[] = [
      { handleId: 'solid-1', featureId: 'f-lb-1', mesh: makeMesh('solid-1', 'v1') },
      { handleId: 'solid-2', featureId: 'f-other', mesh: makeMesh('solid-2', 'v1') },
    ];
    const zeroGizmo: MoveGizmoRenderState = {
      mode: 'move',
      pivotMm: { x: 0, y: 0, z: 0 },
      deltaMm: { x: 0, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      movingHandleIds: ['solid-2'],
      hoveredHandle: null,
      activeHandle: null,
      snapStepMm: 1,
    };

    const suppressedParam = collectSuppressedEditingHandles({
      doc,
      solids,
      editingParamInstanceId: 'param-1',
      moveGizmo: zeroGizmo,
    });
    expect([...suppressedParam]).toEqual(['solid-1']);

    const displacedGizmo: MoveGizmoRenderState = {
      ...zeroGizmo,
      mode: 'rotate',
      rotationDeg: { x: 0, y: 0, z: 15 },
    };
    const suppressedBoth = collectSuppressedEditingHandles({
      doc,
      solids,
      editingParamInstanceId: 'param-1',
      moveGizmo: displacedGizmo,
    });
    const refs: readonly ModelSelectionRef[] = [
      { kind: 'body', handleId: 'solid-1' },
      { kind: 'edge', handleId: 'solid-2', edgeId: 1 },
    ];
    expect(filterRenderedSelectionRefs(refs, suppressedBoth)).toEqual([]);
    expect(filterRenderedSelectionRefs(refs, new Set())).toEqual(refs);
  });
});
