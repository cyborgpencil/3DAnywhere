import { describe, expect, it } from 'vitest';
import { addFeatureCommand, createDocument, type ExtrudeFeature } from '@3da/core';
import {
  framesCoplanar,
  resolveAutoSketchPlaneTarget,
  type BuiltFaceResults,
  type ExistingPickablePlane,
  type PickedSolidMesh,
} from './index';

const CAMERA_ABOVE = {
  position: { x: 0, y: -120, z: 120 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
};

const CAMERA_BELOW = {
  position: { x: 0, y: -120, z: -120 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
};

const TOP_FACE_SOLID: PickedSolidMesh = {
  handleId: 'body-1',
  featureId: 'ex-1',
  mesh: {
    positionsMm: new Float32Array([0, 0, 10, 20, 0, 10, 20, 10, 10, 0, 10, 10]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    triangleCount: 2,
    faceGroups: [
      {
        start: 0,
        count: 2,
        faceId: 7,
        role: 'cap:end',
        planar: true,
        plane: {
          originMm: { x: 0, y: 0, z: 10 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
      },
    ],
  },
};

const FREE_MESH_SOLID: PickedSolidMesh = {
  handleId: 'import:mesh-1',
  featureId: null,
  mesh: {
    positionsMm: new Float32Array([0, 0, 5, 10, 0, 5, 0, 10, 5]),
    indices: new Uint32Array([0, 1, 2]),
    triangleCount: 1,
  },
};

describe('resolveAutoSketchPlaneTarget', () => {
  it('tier 1a: prefers linked solid face over planes, ground, and view plane', () => {
    const base = createDocument({ name: 'AutoPlaneLinked' });
    const ex1: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      kind: 'extrude',
      suppressed: false,
      sketchId: base.activeSketchId ?? 'sketch-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const doc = addFeatureCommand(base.activeComponentId, ex1).apply(base).nextDoc;
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: 'ex-1',
          skipped: false,
          taggedFaces: [
            {
              role: 'cap:end',
              plane: {
                originMm: { x: 0, y: 0, z: 10 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
          ],
        },
      ],
    };
    const target = resolveAutoSketchPlaneTarget({
      doc,
      built,
      solids: [TOP_FACE_SOLID],
      faceHit: { kind: 'face', handleId: 'body-1', faceId: 7 },
      existingPlanes: [],
      ray: { origin: { x: 5, y: 5, z: 50 }, dir: { x: 0, y: 0, z: -1 } },
      camera: CAMERA_ABOVE,
    });
    expect(target.kind).toBe('linked-face');
    if (target.kind === 'linked-face') {
      expect(target.evaluation.featureId).toBe('ex-1');
      expect(target.frame.normal).toEqual({ x: 0, y: 0, z: 1 });
    }
  });

  it('tier 1b: falls back to free-face on unlinked / imported / mesh objects', () => {
    const doc = createDocument({ name: 'AutoPlaneFreeMesh' });
    const target = resolveAutoSketchPlaneTarget({
      doc,
      built: null,
      solids: [FREE_MESH_SOLID],
      faceHit: { kind: 'body', handleId: 'import:mesh-1', faceId: 0 },
      existingPlanes: [],
      ray: { origin: { x: 2, y: 2, z: 30 }, dir: { x: 0, y: 0, z: -1 } },
      camera: CAMERA_ABOVE,
    });
    expect(target.kind).toBe('free-face');
    expect(target.frame.origin.z).toBeCloseTo(5, 5);
    expect(target.frame.normal.z).toBeCloseTo(1, 5);
  });

  it('tier 2: picks an existing visible construction plane when no solid face is hit', () => {
    const doc = createDocument({ name: 'AutoPlaneExisting' });
    const plane: ExistingPickablePlane = {
      id: 'plane-c1',
      name: 'Offset Plane 1',
      frame: {
        origin: { x: 0, y: 0, z: 25 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        yAxis: { x: 0, y: 1, z: 0 },
      },
    };
    const target = resolveAutoSketchPlaneTarget({
      doc,
      built: null,
      solids: [],
      faceHit: null,
      existingPlanes: [plane],
      ray: { origin: { x: 5, y: 5, z: 80 }, dir: { x: 0, y: 0, z: -1 } },
      camera: CAMERA_ABOVE,
    });
    expect(target.kind).toBe('existing-plane');
    if (target.kind === 'existing-plane') {
      expect(target.planeId).toBe('plane-c1');
      expect(target.label).toBe('Offset Plane 1');
    }
  });

  it('tier 3: picks Ground (XY or XY-) when ray intersects the ground grid', () => {
    const doc = createDocument({ name: 'AutoPlaneGround' });
    const topHit = resolveAutoSketchPlaneTarget({
      doc,
      built: null,
      solids: [],
      faceHit: null,
      existingPlanes: [],
      ray: { origin: { x: 10, y: 10, z: 100 }, dir: { x: 0, y: 0, z: -1 } },
      camera: CAMERA_ABOVE,
    });
    expect(topHit.kind).toBe('ground');
    if (topHit.kind === 'ground') {
      expect(topHit.baseChoice).toBe('XY');
    }

    const bottomHit = resolveAutoSketchPlaneTarget({
      doc,
      built: null,
      solids: [],
      faceHit: null,
      existingPlanes: [],
      ray: { origin: { x: 10, y: 10, z: -100 }, dir: { x: 0, y: 0, z: 1 } },
      camera: CAMERA_BELOW,
    });
    expect(bottomHit.kind).toBe('ground');
    if (bottomHit.kind === 'ground') {
      expect(bottomHit.baseChoice).toBe('XY-');
    }
  });

  it('tier 4: falls back to camera-facing view plane when looking horizontally past ground', () => {
    const doc = createDocument({ name: 'AutoPlaneView' });
    const target = resolveAutoSketchPlaneTarget({
      doc,
      built: null,
      solids: [],
      faceHit: null,
      existingPlanes: [],
      ray: { origin: { x: 0, y: -100, z: 40 }, dir: { x: 0, y: 1, z: 0 } },
      camera: {
        position: { x: 0, y: -100, z: 40 },
        target: { x: 0, y: 0, z: 40 },
        up: { x: 0, y: 0, z: 1 },
      },
    });
    expect(target.kind).toBe('view-plane');
    expect(target.label).toBe('View plane');
    expect(target.frame.origin).toEqual({ x: 0, y: 0, z: 40 });
    expect(target.frame.normal.y).toBeCloseTo(-1, 5);
  });

  it('framesCoplanar matches shifted origins on the same plane and rejects parallel offsets', () => {
    const a = {
      origin: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 1, z: 0 },
    };
    const samePlaneShifted = { ...a, origin: { x: 42, y: -15, z: 10 } };
    const parallelOffset = { ...a, origin: { x: 0, y: 0, z: 12 } };
    expect(framesCoplanar(a, samePlaneShifted)).toBe(true);
    expect(framesCoplanar(a, parallelOffset)).toBe(false);
  });
});
