import { describe, expect, it, vi } from 'vitest';
import { createDefaultCamera, type EdgeRef } from '@3da/core';
import { defaultFilletDraft } from '../../../features/fillet/src/applyFillet';
import { pickFilletEdgeAt, UNPICKABLE_EDGE_REASON } from '../model/pickEdgeAdapter';
import type { BodyMeshView } from '../model/rebuildController';
import { createFilletFeatureLoader, type FilletFeatureModule } from './filletLoader';
import {
  createFilletNumberPadBridge,
  FILLET_ANGLE_KEY,
  FILLET_RADIUS_KEY,
} from './filletNumberPad';

function makeBodyMesh(ref?: EdgeRef): BodyMeshView {
  return {
    handleId: 'body-1',
    featureId: 'ex-1',
    mesh: {
      handleId: 'body-1',
      positionsMm: new Float32Array(0),
      normals: new Float32Array(0),
      indices: new Uint32Array(0),
      edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]),
      edgeGroups: [
        {
          edgeId: 7,
          start: 0,
          count: 2,
          ...(ref ? { ref, tangentChainRefs: [ref] } : {}),
        },
      ],
      boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 10, z: 10 } },
      triangleCount: 0,
    },
  };
}

describe('filletLoader, edge-pick adapter, and number pad bridge', () => {
  it('caches the lazy chunk promise and clears it on failure for retry', async () => {
    const mod = { applyFilletDraft: vi.fn() } as unknown as FilletFeatureModule;
    let rejectFirst!: (err: Error) => void;
    const importer = vi
      .fn<() => Promise<FilletFeatureModule>>()
      .mockImplementationOnce(
        () =>
          new Promise((_res, rej) => {
            rejectFirst = rej;
          }),
      )
      .mockResolvedValueOnce(mod);

    const loader = createFilletFeatureLoader(importer);
    const p1 = loader.load();
    const p2 = loader.load();
    expect(p1).toBe(p2);
    rejectFirst(new Error('network down'));
    await expect(p1).rejects.toThrow('network down');
    expect(loader.getLoaded()).toBeNull();

    const loaded = await loader.load();
    expect(loaded).toBe(mod);
    expect(loader.getLoaded()).toBe(mod);
  });

  it('picks tagged edges via primary picker or screen fallback and flags untagged edges', () => {
    const ref: EdgeRef = { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e1' };
    const camera = createDefaultCamera();
    const viewport = { width: 1280, height: 720 };

    const tagged = makeBodyMesh(ref);
    const primaryHit = pickFilletEdgeAt(
      {
        pickWorldSolid: vi.fn(() => ({
          kind: 'edge' as const,
          handleId: 'body-1',
          edgeId: 7,
          distance: 10,
        })),
        projectWorldToScreen: vi.fn(() => ({ x: 0, y: 0, visible: true, ndcZ: 0 })),
      },
      { camera, viewport, point: { x: 100, y: 100 }, solids: [], meshes: [tagged] },
    );
    expect(primaryHit).toMatchObject({ kind: 'pickable', edgeId: 7, ref });

    const fallbackHit = pickFilletEdgeAt(
      {
        pickWorldSolid: vi.fn(() => null),
        projectWorldToScreen: vi.fn((p: { readonly x: number }) => ({
          x: p.x * 10,
          y: 0,
          visible: true,
          ndcZ: 0,
        })),
      },
      { camera, viewport, point: { x: 50, y: 4 }, solids: [], meshes: [tagged] },
    );
    expect(fallbackHit).toMatchObject({ kind: 'pickable', edgeId: 7, ref });

    const untagged = makeBodyMesh(undefined);
    const unpickable = pickFilletEdgeAt(
      {
        pickWorldSolid: vi.fn(() => ({
          kind: 'edge' as const,
          handleId: 'body-1',
          edgeId: 7,
          distance: 10,
        })),
        projectWorldToScreen: vi.fn(() => ({ x: 0, y: 0, visible: true, ndcZ: 0 })),
      },
      { camera, viewport, point: { x: 0, y: 0 }, solids: [], meshes: [untagged] },
    );
    expect(unpickable).toMatchObject({ kind: 'unpickable', reason: UNPICKABLE_EDGE_REASON });
  });

  it('maps radius and angle fields through the number pad bridge', () => {
    let draft = defaultFilletDraft('chamfer');
    draft = { ...draft, chamferType: 'distance-angle', distanceMm: 25.4, angleDeg: 35 };
    const updateDraft = vi.fn((patch: Partial<typeof draft>) => {
      draft = { ...draft, ...patch };
    });
    const bridge = createFilletNumberPadBridge({
      isOpen: () => true,
      getDraft: () => draft,
      getUnits: () => ({ displayUnit: 'in', precision: 0.01 }),
      updateDraft,
    });
    expect(bridge.getSpec(FILLET_RADIUS_KEY)?.unit).toBe('in');
    expect(bridge.getSpec(FILLET_ANGLE_KEY)).toMatchObject({ unit: '°', initialValue: 35 });
    bridge.applyValue(FILLET_RADIUS_KEY, 1);
    bridge.applyValue(FILLET_ANGLE_KEY, 40);
    expect(updateDraft).toHaveBeenCalledWith({ radiusMm: 25.4 });
    expect(updateDraft).toHaveBeenCalledWith({ angleDeg: 40 });
  });
});
