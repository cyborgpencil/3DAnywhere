import { describe, expect, it } from 'vitest';
import { getLoadedSketch3D, loadSketch3D } from './sketch3dLoader';

describe('sketch3dLoader', () => {
  it('loads and caches the lazy features/sketch-3d module', async () => {
    const p1 = loadSketch3D();
    const p2 = loadSketch3D();
    expect(p1).toBe(p2);
    const mod = await p1;
    expect(typeof mod.solveSketch3D).toBe('function');
    expect(typeof mod.build3DSketchLinework).toBe('function');
    expect(getLoadedSketch3D()).toBe(mod);
  });
});
