// Synthetic sphere for the /spike frame-time ledger.
// The perf scripts keep a matching copy in e2e/perf/meshFixture.ts (e2e cannot import this package).

export type FixtureMesh = {
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
};

/** A UV sphere (radius in mm) with about `targetTriangles` triangles, indexed, with smooth normals. */
export function makeSphereMesh(targetTriangles: number, radiusMm = 50): FixtureMesh {
  const rings = Math.max(3, Math.round(Math.sqrt(targetTriangles / 4)));
  const segments = rings * 2;
  const vertexCount = (rings + 1) * (segments + 1);
  const positionsMm = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  let v = 0;
  for (let r = 0; r <= rings; r += 1) {
    const phi = (r / rings) * Math.PI;
    for (let s = 0; s <= segments; s += 1) {
      const theta = (s / segments) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.sin(phi) * Math.sin(theta);
      const nz = Math.cos(phi);
      positionsMm.set([nx * radiusMm, ny * radiusMm, nz * radiusMm], v * 3);
      normals.set([nx, ny, nz], v * 3);
      v += 1;
    }
  }
  const indices = new Uint32Array(rings * segments * 6);
  let i = 0;
  for (let r = 0; r < rings; r += 1) {
    for (let s = 0; s < segments; s += 1) {
      const a = r * (segments + 1) + s;
      const b = a + segments + 1;
      indices.set([a, b, a + 1, b, b + 1, a + 1], i);
      i += 6;
    }
  }
  return { positionsMm, normals, indices, triangleCount: indices.length / 3 };
}
