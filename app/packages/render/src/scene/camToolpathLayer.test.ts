import { Group, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { addCamOverlay } from './camToolpathLayer';

const STOCK = {
  min: { x: -40, y: -25, z: 0 },
  max: { x: 40, y: 25, z: 20 },
  wcsOriginMm: { x: 0, y: 0, z: 20 },
};

describe('camToolpathLayer basic 3D machine shapes', () => {
  it('renders bed, vise, stock block, spindle head, and end mill at toolTipMm', () => {
    const root = new Group();
    addCamOverlay(root, {
      stock: STOCK,
      segments: [],
      machine: {
        toolDiameterMm: 6,
        toolLengthMm: 28,
        toolTipMm: { x: 5, y: -3, z: 24 },
      },
    });

    const overlay = root.getObjectByName('cam-overlay');
    expect(overlay).toBeDefined();
    expect(overlay?.getObjectByName('cam-machine-bed')).toBeInstanceOf(Mesh);
    expect(overlay?.getObjectByName('cam-machine-vise')).toBeInstanceOf(Group);
    expect(overlay?.getObjectByName('cam-machine-stock')).toBeInstanceOf(Mesh);
    expect(overlay?.getObjectByName('cam-machine-spindle')).toBeInstanceOf(Group);

    const endmill = overlay?.getObjectByName('cam-machine-endmill') as Mesh;
    expect(endmill).toBeInstanceOf(Mesh);
    expect(endmill.position.x).toBe(5);
    expect(endmill.position.y).toBe(-3);
    // Center Z = toolTipMm.z (24) + toolLengthMm / 2 (14) = 38.
    expect(endmill.position.z).toBe(38);
  });

  it('suppresses translucent stock box when Z-map simulated stockMesh is active', () => {
    const root = new Group();
    addCamOverlay(root, {
      stock: STOCK,
      segments: [],
      stockMesh: {
        positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
        indices: new Uint32Array([0, 1, 2]),
      },
      machine: {
        toolDiameterMm: 3,
        toolLengthMm: 26,
        toolTipMm: { x: 0, y: 0, z: 38 },
      },
    });
    const overlay = root.getObjectByName('cam-overlay');
    expect(overlay?.getObjectByName('cam-sim-stock')).toBeInstanceOf(Mesh);
    expect(overlay?.getObjectByName('cam-machine-stock')).toBeUndefined();
    expect(overlay?.getObjectByName('cam-machine-bed')).toBeInstanceOf(Mesh);
  });
});
