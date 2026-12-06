import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createRetainedImages, type WorldImageQuad } from './retainedImages';

function makeQuad(overrides: Partial<WorldImageQuad> = {}): WorldImageQuad {
  return {
    id: 'img-1',
    sourceKey: 'img-1:v1',
    bitmap: { width: 100, height: 50 } as unknown as ImageBitmap,
    widthMm: 50,
    heightMm: 25,
    originMm: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    rotationDeg: 0,
    opacity: 0.6,
    locked: false,
    ...overrides,
  };
}

describe('createRetainedImages', () => {
  it('retains textures across pose/opacity updates and disposes GPU textures when removed', () => {
    const group = new Group();
    const layer = createRetainedImages(group);

    const first = layer.update([makeQuad()]);
    expect(first).toEqual({ created: 1, removed: 0, updated: 0 });
    expect(group.children).toHaveLength(1);

    const entryGroup = group.children[0] as Group;
    const mesh = entryGroup.children[0] as unknown as {
      material: { texture?: unknown; map: { dispose: () => void }; opacity: number };
      renderOrder: number;
    };
    expect(mesh.renderOrder).toBe(1);
    const disposeSpy = vi.spyOn(mesh.material.map, 'dispose');

    const second = layer.update([makeQuad({ opacity: 0.35, widthMm: 80 })]);
    expect(second).toEqual({ created: 0, removed: 0, updated: 1 });
    expect(mesh.material.opacity).toBe(0.35);
    expect(disposeSpy).not.toHaveBeenCalled();

    const third = layer.update([]);
    expect(third).toEqual({ created: 0, removed: 1, updated: 0 });
    expect(group.children).toHaveLength(0);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });
});
