import { describe, expect, it } from 'vitest';
import {
  applySelectionOp,
  buildTriangleAdjacency,
  findConnectedComponents,
  growSelection,
  invertSelection,
  selectByBrushSphere,
  selectByScreenLasso,
  selectConnectedComponent,
  selectTapToGrow,
  shrinkSelection,
} from './scanRegionSelect';

function makeQuadStrip() {
  // 2x1 flat strip (4 triangles on Z=0) + 1 separate perpendicular wall triangle (normal = +Y)
  const positions = new Float32Array([
    0,
    0,
    0, // 0
    10,
    0,
    0, // 1
    20,
    0,
    0, // 2
    0,
    10,
    0, // 3
    10,
    10,
    0, // 4
    20,
    10,
    0, // 5
    // disconnected floating triangle far away
    50,
    0,
    0, // 6
    55,
    0,
    0, // 7
    52,
    5,
    0, // 8
    // perpendicular triangle attached along edge 0-1
    5,
    0,
    10, // 9
  ]);
  const indices = new Uint32Array([
    0,
    1,
    4, // 0 (flat +Z)
    0,
    4,
    3, // 1 (flat +Z)
    1,
    2,
    5, // 2 (flat +Z)
    1,
    5,
    4, // 3 (flat +Z)
    6,
    7,
    8, // 4 (disconnected)
    0,
    9,
    1, // 5 (normal -Y)
  ]);
  return { positions, indices };
}

describe('scanRegionSelect', () => {
  it('grows flat region via tap-to-grow without crossing sharp dihedral angle', () => {
    const { positions, indices } = makeQuadStrip();
    const grown = selectTapToGrow(positions, indices, 0, 30);
    expect(grown).toEqual([0, 1, 2, 3]);
    expect(grown).not.toContain(4);
    expect(grown).not.toContain(5);
  });

  it('supports sphere brush (with optional view-direction filter) and screen lasso', () => {
    const { positions, indices } = makeQuadStrip();
    const sphereAll = selectByBrushSphere(positions, indices, { x: 5, y: 5, z: 0 }, 8);
    expect(sphereAll).toContain(0);
    expect(sphereAll).toContain(1);
    expect(sphereAll).not.toContain(4);

    const sphereFront = selectByBrushSphere(positions, indices, { x: 5, y: 3, z: 0 }, 12, {
      x: 0,
      y: 0.5,
      z: -0.866,
    });
    expect(sphereFront).toContain(0);
    expect(sphereFront).not.toContain(5); // triangle 5 normal is +Y; back-facing to angled viewDir

    // Identity-like ortho mapping x in [0,100], y in [0,100], z in [-100,100]
    const viewProj = [2 / 100, 0, 0, 0, 0, 2 / 100, 0, 0, 0, 0, -2 / 200, 0, -1, -1, 0, 1];
    // Triangle 4 centroid (52.3, 1.7, 0) -> sx=0.523, sy=1 - 0.017 = 0.983 (top-down screen coords)
    const lassoHits = selectByScreenLasso(
      positions,
      indices,
      [
        [0.45, 0.9],
        [0.6, 0.9],
        [0.6, 1.0],
        [0.45, 1.0],
      ],
      viewProj,
    );
    expect(lassoHits).toEqual([4]);
  });

  it('finds connected components and supports add/subtract/replace/grow/shrink/invert', () => {
    const { positions, indices } = makeQuadStrip();
    const comps = findConnectedComponents(positions, indices);
    expect(comps).toHaveLength(2);
    expect(comps[0]?.triangleIndices).toHaveLength(5);
    expect(comps[1]?.triangleIndices).toEqual([4]);
    expect(selectConnectedComponent(positions, indices, 4)).toEqual([4]);

    const added = applySelectionOp([0], [1, 2], 'add', 6);
    expect(added).toEqual([0, 1, 2]);
    expect(applySelectionOp(added, [1], 'subtract', 6)).toEqual([0, 2]);
    expect(applySelectionOp(added, [4, 4, 99], 'replace', 6)).toEqual([4]);

    const adj = buildTriangleAdjacency(indices);
    const expanded = growSelection([0], adj);
    expect(expanded).toContain(0);
    expect(expanded).toContain(1);
    expect(expanded).toContain(3);
    expect(expanded).toContain(5);

    const shrunk = shrinkSelection(expanded, adj);
    // Triangles 0, 1, and 5 all have every edge-adjacent neighbor inside expanded [0, 1, 3, 5]
    expect(shrunk).toEqual([0, 1, 5]);

    expect(invertSelection([0, 1, 2, 3], 6)).toEqual([4, 5]);
  });
});
