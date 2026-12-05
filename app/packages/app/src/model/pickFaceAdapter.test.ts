import { describe, expect, it, vi } from 'vitest';
import type { CameraState, Feature } from '@3da/core';
import type { FeatureRebuildReport } from '@3da/kernel';
import type { WorldSolidMesh } from '@3da/render';
import { pickBodyFeatureIdAt, resolveBodyEditFeatureId } from './pickFaceAdapter';

const CAMERA: CameraState = {
  position: { x: 100, y: -100, z: 100 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'perspective',
  zoom: 1,
};
const VIEWPORT = { width: 800, height: 600 };

function makeSolid(handleId: string, featureId: string | null): WorldSolidMesh {
  return {
    handleId,
    featureId,
    mesh: {
      positionsMm: new Float32Array(9),
      normals: new Float32Array(9),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
    },
  };
}

describe('pickBodyFeatureIdAt (body double-click mapping)', () => {
  it('picks in body-only mode and returns the matching solid featureId', () => {
    const pickWorldSolid = vi.fn(() => ({
      kind: 'body' as const,
      handleId: 'h-cut',
      distance: 42,
    }));
    const solids = [makeSolid('h-ex', 'ex-1'), makeSolid('h-cut', 'cut-1')];
    const featureId = pickBodyFeatureIdAt(
      { pickWorldSolid },
      { camera: CAMERA, viewport: VIEWPORT, point: { x: 120, y: 80 }, solids },
    );
    expect(featureId).toBe('cut-1');
    expect(pickWorldSolid).toHaveBeenCalledWith({
      camera: CAMERA,
      viewport: VIEWPORT,
      pointerPx: { x: 120, y: 80 },
      solids,
      filters: { body: true, face: false, edge: false },
    });
  });

  it('returns null on empty space or when the hit solid has no featureId', () => {
    const miss = pickBodyFeatureIdAt(
      { pickWorldSolid: () => null },
      {
        camera: CAMERA,
        viewport: VIEWPORT,
        point: { x: 10, y: 10 },
        solids: [makeSolid('h-ex', 'ex-1')],
      },
    );
    expect(miss).toBeNull();

    const importedHit = pickBodyFeatureIdAt(
      {
        pickWorldSolid: () => ({ kind: 'body', handleId: 'h-import', distance: 10 }),
      },
      {
        camera: CAMERA,
        viewport: VIEWPORT,
        point: { x: 10, y: 10 },
        solids: [makeSolid('h-import', null)],
      },
    );
    expect(importedHit).toBeNull();
  });

  it('resolves Fillet/Chamfer on a body via featureReports and fallback while skipping suppressed/move rows', () => {
    const extrude: Feature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const fillet: Feature = {
      id: 'fil-1',
      name: 'Fillet 1',
      suppressed: false,
      kind: 'fillet',
      mode: 'fillet',
      edges: [{ featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:l0' }],
      radiusMm: 2,
      tangentChain: true,
    };
    const chamfer: Feature = {
      id: 'chm-1',
      name: 'Chamfer 1',
      suppressed: false,
      kind: 'fillet',
      mode: 'chamfer',
      edges: [{ featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:l1' }],
      radiusMm: 3,
      chamferType: 'equal',
      distanceMm: 3,
      tangentChain: true,
    };
    const move: Feature = {
      id: 'mv-1',
      name: 'Move 1',
      suppressed: false,
      kind: 'move',
      targetKind: 'solid',
      targetIds: ['ex-1'],
      deltaMm: { x: 5, y: 0, z: 0 },
    };
    const report = (
      featureId: string,
      handleId: string | null,
      skipped = false,
    ): FeatureRebuildReport => ({
      featureId,
      status: 'ok',
      skipped,
      cached: false,
      handleId,
      volumeMm3: 1000,
    });

    // Active Fillet on body resolves to fil-1 instead of ex-1.
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-fil', featureId: 'ex-1' },
        [extrude, fillet],
        [report('ex-1', 'h-ex'), report('fil-1', 'h-fil')],
      ),
    ).toBe('fil-1');

    // Fillet followed by Chamfer resolves to chm-1.
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-chm', featureId: 'ex-1' },
        [extrude, fillet, chamfer],
        [report('ex-1', 'h-ex'), report('fil-1', 'h-fil'), report('chm-1', 'h-chm')],
      ),
    ).toBe('chm-1');

    // Suppressed / rolled-back Fillet falls back to ex-1.
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-ex', featureId: 'ex-1' },
        [extrude, { ...fillet, suppressed: true }],
        [report('ex-1', 'h-ex'), report('fil-1', null, true)],
      ),
    ).toBe('ex-1');

    // Move after Fillet changes handleId; non-editable Move is skipped and fallback returns fil-1.
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-moved', featureId: 'ex-1' },
        [extrude, fillet, move],
        [report('ex-1', 'h-ex'), report('fil-1', 'h-fil'), report('mv-1', null)],
      ),
    ).toBe('fil-1');
  });

  it('resolves a Hole on a body via featureReports and the targetBodyId fallback', () => {
    const extrude: Feature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const hole: Feature = {
      id: 'hole-1',
      name: 'Hole 1',
      suppressed: false,
      kind: 'hole',
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      targetBodyId: 'ex-1',
      pointsMm: [{ x: 1, y: 2 }],
      holeType: 'simple',
      diameterMm: 6,
      depth: 'through',
    };
    const move: Feature = {
      id: 'mv-1',
      name: 'Move 1',
      suppressed: false,
      kind: 'move',
      targetKind: 'solid',
      targetIds: ['ex-1'],
      deltaMm: { x: 5, y: 0, z: 0 },
    };
    const report = (featureId: string, handleId: string | null): FeatureRebuildReport => ({
      featureId,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId,
      volumeMm3: 1000,
    });
    // The Hole produced the body handle, so double-click opens Hole 1, not Extrude 1.
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-hole', featureId: 'ex-1' },
        [extrude, hole],
        [report('ex-1', 'h-ex'), report('hole-1', 'h-hole')],
      ),
    ).toBe('hole-1');
    // A Move after the Hole changes the handle; the Hole is still found through targetBodyId.
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-moved', featureId: 'ex-1' },
        [extrude, hole, move],
        [report('ex-1', 'h-ex'), report('hole-1', 'h-hole'), report('mv-1', null)],
      ),
    ).toBe('hole-1');
    // A suppressed Hole falls back to the Extrude.
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-ex', featureId: 'ex-1' },
        [extrude, { ...hole, suppressed: true }],
        [report('ex-1', 'h-ex')],
      ),
    ).toBe('ex-1');
  });

  it('resolves a Split result body (.A or .B) to the Split row, and a suppressed Split to the result id', () => {
    const split: Feature = {
      id: 'sp-1',
      name: 'Split 1',
      suppressed: false,
      kind: 'split',
      bodyId: 'ex-1',
      tool: { kind: 'plane', plane: 'YZ', offsetMm: 10 },
      keep: 'both',
    };
    const report = (featureId: string, handleId: string | null): FeatureRebuildReport => ({
      featureId,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId,
      volumeMm3: 1000,
    });
    expect(
      resolveBodyEditFeatureId(
        { handleId: 'h-a', featureId: 'sp-1.A' },
        [split],
        [report('sp-1', 'h-x')],
      ),
    ).toBe('sp-1');
    expect(resolveBodyEditFeatureId({ handleId: 'h-b', featureId: 'sp-1.B' }, [split])).toBe(
      'sp-1',
    );
    expect(
      resolveBodyEditFeatureId({ handleId: 'h-a', featureId: 'sp-1.A' }, [
        { ...split, suppressed: true },
      ]),
    ).toBe('sp-1.A');
  });

  it('resolves the result body of a Boolean (the target body id) to the Boolean row, not the Extrude', () => {
    const boolean: Feature = {
      id: 'bo-1',
      name: 'Boolean 1',
      suppressed: false,
      kind: 'boolean',
      operation: 'union',
      targetBodyId: 'ex-1',
      toolBodyIds: ['ex-2'],
      keepTools: false,
    };
    expect(resolveBodyEditFeatureId({ handleId: 'h-1', featureId: 'ex-1' }, [boolean])).toBe(
      'bo-1',
    );
    expect(
      resolveBodyEditFeatureId({ handleId: 'h-1', featureId: 'ex-1' }, [
        { ...boolean, suppressed: true },
      ]),
    ).toBe('ex-1');
    expect(resolveBodyEditFeatureId({ handleId: 'h-3', featureId: 'ex-3' }, [boolean])).toBe(
      'ex-3',
    );
  });
});
