import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { addPrintabilityOverlay } from './printabilityOverlay';
import { planWorldSceneUpdate, type WorldSceneInput } from './worldSceneDiff';

const baseInput: WorldSceneInput = {
  camera: {
    position: { x: 0, y: 0, z: 120 },
    target: { x: 0, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    zoom: 1,
    projection: 'perspective',
  },
  viewport: { width: 1280, height: 720 },
  frame: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    yAxis: { x: 0, y: 1, z: 0 },
  },
  gridSizeMm: 10,
  lines: [],
  polylines: [],
  points: [],
};

describe('printabilityOverlay', () => {
  it('adds highlight meshes per non-empty category and ignores null overlays', () => {
    const group = new Group();
    addPrintabilityOverlay(group, null);
    expect(group.children).toHaveLength(0);

    addPrintabilityOverlay(group, {
      revision: 1,
      overhangPositions: new Float32Array([0, 0, 10, 10, 0, 10, 0, 10, 10]),
      thinWallPositions: new Float32Array([0, 0, 5, 0, 5, 5, 0, 5, 10]),
      bedContactPositions: new Float32Array([0, 0, 0, 20, 0, 0, 0, 20, 0]),
    });
    expect(group.children.map((c) => c.name)).toEqual([
      'printability-bed-contact',
      'printability-thin-walls',
      'printability-overhangs',
    ]);
  });

  it('triggers overlay layer rebuild when printabilityOverlay revision changes', () => {
    const first: WorldSceneInput = {
      ...baseInput,
      printabilityOverlay: {
        revision: 1,
        overhangPositions: new Float32Array(0),
        thinWallPositions: new Float32Array(0),
        bedContactPositions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
      },
    };
    const same = planWorldSceneUpdate(first, first);
    expect(same.rebuild).toEqual([]);

    const updated: WorldSceneInput = {
      ...baseInput,
      printabilityOverlay: {
        revision: 2,
        overhangPositions: new Float32Array([0, 0, 10, 10, 0, 10, 0, 10, 10]),
        thinWallPositions: new Float32Array(0),
        bedContactPositions: new Float32Array(0),
      },
    };
    const diff = planWorldSceneUpdate(first, updated);
    expect(diff.rebuild).toContain('overlay');

    const cleared = planWorldSceneUpdate(updated, baseInput);
    expect(cleared.rebuild).toContain('overlay');
  });
});
