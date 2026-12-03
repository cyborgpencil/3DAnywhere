// Synthetic meshes for the perf harness (ARCHITECTURE.md section 19, step 1).
// One generator feeds both the Vitest scene-cost fixtures and the Playwright frame-time probe.

/** Triangle counts the harness runs at (section 16 names 50k, 100k and 200k for its targets). */
export const PERF_TRIANGLE_COUNTS = [10_000, 100_000, 500_000] as const;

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

/** Binary STL bytes for a mesh (80-byte header, triangle count, 50 bytes per triangle). */
export function toBinaryStl(mesh: FixtureMesh): Uint8Array {
  const out = new Uint8Array(84 + mesh.triangleCount * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, mesh.triangleCount, true);
  let offset = 84;
  const p = mesh.positionsMm;
  for (let t = 0; t < mesh.triangleCount; t += 1) {
    offset += 12; // normal left as zero; readers recompute it
    for (let k = 0; k < 3; k += 1) {
      const vi = mesh.indices[t * 3 + k] ?? 0;
      for (let c = 0; c < 3; c += 1) {
        view.setFloat32(offset, p[vi * 3 + c] ?? 0, true);
        offset += 4;
      }
    }
    offset += 2;
  }
  return out;
}
