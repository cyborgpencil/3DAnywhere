import { describe, expect, it } from 'vitest';
import { computeMeshVertexNormals, looksLikeStlBytes, parseStlScanMesh } from './scanStlParser';

function makeBinaryBoxStl(size = 10): Uint8Array {
  const s = size;
  const verts = [
    [0, 0, 0],
    [s, 0, 0],
    [s, s, 0],
    [0, s, 0],
    [0, 0, s],
    [s, 0, s],
    [s, s, s],
    [0, s, s],
  ] as const;
  const tris = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ] as const;
  const buf = new Uint8Array(84 + tris.length * 50);
  const dv = new DataView(buf.buffer);
  dv.setUint32(80, tris.length, true);
  let off = 84;
  for (const [ia, ib, ic] of tris) {
    off += 12; // normal placeholder
    for (const idx of [ia, ib, ic]) {
      const p = verts[idx];
      dv.setFloat32(off, p[0], true);
      dv.setFloat32(off + 4, p[1], true);
      dv.setFloat32(off + 8, p[2], true);
      off += 12;
    }
    off += 2;
  }
  return buf;
}

describe('scanStlParser', () => {
  it('parses binary STL, welds shared vertices, and applies unit/scale factor', () => {
    const bytes = makeBinaryBoxStl(1);
    expect(looksLikeStlBytes(bytes)).toBe(true);
    const mesh = parseStlScanMesh(bytes, 25.4);
    expect(mesh.positions.length / 3).toBe(8);
    expect(mesh.indices.length / 3).toBe(12);
    expect(mesh.normals?.length).toBe(mesh.positions.length);
    let maxX = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      maxX = Math.max(maxX, mesh.positions[i] ?? 0);
    }
    expect(maxX).toBeCloseTo(25.4, 3);
  });

  it('parses ASCII STL with vertex welding and valid computed normals', () => {
    const ascii = [
      'solid tri',
      '  facet normal 0 0 1',
      '    outer loop',
      '      vertex 0 0 0',
      '      vertex 10 0 0',
      '      vertex 10 10 0',
      '    endloop',
      '  endfacet',
      '  facet normal 0 0 1',
      '    outer loop',
      '      vertex 0 0 0',
      '      vertex 10 10 0',
      '      vertex 0 10 0',
      '    endloop',
      '  endfacet',
      'endsolid tri',
    ].join('\n');
    const bytes = new TextEncoder().encode(ascii);
    expect(looksLikeStlBytes(bytes)).toBe(true);
    const mesh = parseStlScanMesh(bytes, 2);
    expect(mesh.positions.length / 3).toBe(4);
    expect(mesh.indices.length / 3).toBe(2);
    const normals = computeMeshVertexNormals(mesh.positions, mesh.indices);
    expect(normals[2]).toBeCloseTo(1, 5);
  });
});
