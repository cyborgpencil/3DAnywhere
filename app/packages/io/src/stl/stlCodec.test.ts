import { describe, expect, it } from 'vitest';
import { meshFromTessellation, parseStl, writeBinaryStl } from './stlCodec';

function triangleMesh() {
  return meshFromTessellation(
    new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    new Uint32Array([0, 1, 2]),
  );
}

describe('stl codec', () => {
  it('round-trips a binary STL in millimetres', () => {
    const source = triangleMesh();
    const bytes = writeBinaryStl([source], 'test');
    const parsed = parseStl(bytes);
    expect(parsed.triangleCount).toBe(1);
    expect(parsed.unitsAssumed).toBe('mm');
    expect(Array.from(parsed.positionsMm)).toEqual(Array.from(source.positionsMm));
  });

  it('parses an ASCII STL and treats coordinates as millimetres', () => {
    const ascii = `solid demo
  facet normal 0 0 1
    outer loop
      vertex 0 0 0
      vertex 10 0 0
      vertex 0 5 0
    endloop
  endfacet
endsolid demo
`;
    const parsed = parseStl(new TextEncoder().encode(ascii));
    expect(parsed.triangleCount).toBe(1);
    expect(Array.from(parsed.positionsMm)).toEqual([0, 0, 0, 10, 0, 0, 0, 5, 0]);
  });
});
