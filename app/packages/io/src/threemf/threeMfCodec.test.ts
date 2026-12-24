import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { parseObjMesh, writeObjMesh } from '../mesh/objCodec';
import { parseThreeMf, writeThreeMf } from './threeMfCodec';

const TRI = {
  positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
  indices: new Uint32Array([0, 1, 2]),
  triangleCount: 1,
  unitsAssumed: 'mm' as const,
};

describe('threeMfCodec (Item 16 colour export)', () => {
  it('writes <basematerials> and pid/pindex when per-body hex colors are provided', () => {
    const bytes = writeThreeMf([TRI, TRI], 'Body', ['#2ec4c6', '#D94B4B']);
    const modelXml = strFromU8(unzipSync(bytes)['3D/3dmodel.model'] ?? new Uint8Array());
    expect(modelXml).toContain('<basematerials id="1">');
    expect(modelXml).toContain('displaycolor="#2EC4C6"');
    expect(modelXml).toContain('displaycolor="#D94B4B"');
    expect(modelXml).toContain('pid="1" pindex="0"');
    expect(modelXml).toContain('pid="1" pindex="1"');
    expect(parseThreeMf(bytes).triangleCount).toBe(2);
  });

  it('omits <basematerials> when no colors are given', () => {
    const bytes = writeThreeMf([TRI], 'Body');
    const modelXml = strFromU8(unzipSync(bytes)['3D/3dmodel.model'] ?? new Uint8Array());
    expect(modelXml).not.toContain('<basematerials');
    expect(modelXml).not.toContain('pid=');
  });

  it('welds duplicate seam vertices and drops degenerate triangles in 3MF and OBJ exports', () => {
    // Closed tetrahedron with 4 un-welded per-face copies (12 vertices) + 1 degenerate triangle
    const unweldedTet = {
      positionsMm: new Float32Array([
        0,
        0,
        0,
        10,
        0,
        0,
        0,
        10,
        0, // f0
        0,
        0,
        0,
        0,
        0,
        10,
        10,
        0,
        0, // f1
        0,
        0,
        0,
        0,
        10,
        0,
        0,
        0,
        10, // f2
        10,
        0,
        0,
        0,
        0,
        10,
        0,
        10,
        0, // f3
        -0,
        0,
        0,
        0,
        0,
        0,
        10,
        0,
        0, // degenerate with -0 duplicate
      ]),
      indices: new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]),
      triangleCount: 5,
      unitsAssumed: 'mm' as const,
    };

    const countRawBadEdges = (indices: Uint32Array): number => {
      const edges = new Map<string, number>();
      for (let t = 0; t + 2 < indices.length; t += 3) {
        const a = indices[t] ?? 0;
        const b = indices[t + 1] ?? 0;
        const c = indices[t + 2] ?? 0;
        for (const [u, v] of [
          [a, b],
          [b, c],
          [c, a],
        ] as const) {
          const k = u < v ? `${String(u)}|${String(v)}` : `${String(v)}|${String(u)}`;
          edges.set(k, (edges.get(k) ?? 0) + 1);
        }
      }
      let bad = 0;
      for (const count of edges.values()) {
        if (count !== 2) bad += 1;
      }
      return bad;
    };

    const mfBytes = writeThreeMf([unweldedTet], 'Tet');
    const mfParsed = parseThreeMf(mfBytes);
    expect(mfParsed.positionsMm.length / 3).toBe(4);
    expect(mfParsed.triangleCount).toBe(4);
    expect(countRawBadEdges(mfParsed.indices)).toBe(0);

    const objBytes = writeObjMesh([unweldedTet], ['Tet']);
    const objParsed = parseObjMesh(objBytes);
    expect(objParsed.positionsMm.length / 3).toBe(4);
    expect(objParsed.triangleCount).toBe(4);
    expect(countRawBadEdges(objParsed.indices)).toBe(0);
  });
});
