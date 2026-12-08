import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three';
import { describe, expect, it } from 'vitest';
import { addCamOverlay } from './camToolpathLayer';
import { createRetainedSolids } from './retainedSolids';

function lights(root: Object3D): Object3D[] {
  const out: Object3D[] = [];
  root.traverse((o) => {
    if (o instanceof DirectionalLight || o instanceof HemisphereLight) out.push(o);
  });
  return out;
}

function litMaterials(root: Object3D): MeshStandardMaterial[] {
  const out: MeshStandardMaterial[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) out.push(o.material);
  });
  return out;
}

describe('world lighting (CAM black frame guard)', () => {
  it('lights a scene with no bodies so the CAM machine shapes are not black', () => {
    const scene = new Group();
    const solidsLayer = new Group();
    scene.add(solidsLayer);
    const solids = createRetainedSolids(solidsLayer);
    solids.update({ solids: [], selected: [], hovered: [] });
    addCamOverlay(scene, {
      stock: {
        min: { x: -50, y: -30, z: 0 },
        max: { x: 50, y: 30, z: 19 },
        wcsOriginMm: { x: 0, y: 0, z: 19 },
      },
      segments: [],
      machine: { toolDiameterMm: 3.175, toolLengthMm: 27, toolTipMm: { x: 0, y: 0, z: 40 } },
    });
    expect(litMaterials(scene).length).toBeGreaterThan(5);
    expect(lights(scene).length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the CAM machine materials mostly diffuse (no environment map, so metal would go dark)', () => {
    const scene = new Group();
    addCamOverlay(scene, {
      stock: {
        min: { x: -50, y: -30, z: 0 },
        max: { x: 50, y: 30, z: 19 },
        wcsOriginMm: { x: 0, y: 0, z: 19 },
      },
      segments: [],
      machine: { toolDiameterMm: 3.175, toolLengthMm: 27, toolTipMm: { x: 0, y: 0, z: 40 } },
    });
    for (const mat of litMaterials(scene)) expect(mat.metalness).toBeLessThanOrEqual(0.25);
  });
});
