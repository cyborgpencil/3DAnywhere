import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { ImportSafetyError } from '../safety/caps';
import { meshFromTessellation } from '../stl/stlCodec';
import { parseThreeMf, writeThreeMf } from './threeMfCodec';

function triangleMesh() {
  return meshFromTessellation(
    new Float32Array([0, 0, 0, 2, 0, 0, 0, 3, 0]),
    new Uint32Array([0, 1, 2]),
  );
}

describe('3MF codec', () => {
  it('round-trips a millimetre mesh', () => {
    const source = triangleMesh();
    const parsed = parseThreeMf(writeThreeMf([source], 'Triangle'));
    expect(parsed.triangleCount).toBe(1);
    expect(parsed.unitsAssumed).toBe('mm');
    expect(Array.from(parsed.positionsMm)).toEqual(Array.from(source.positionsMm));
  });

  it('converts inch units to millimetres', () => {
    const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="inch" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>
          <vertex x="0" y="0" z="0"/>
          <vertex x="1" y="0" z="0"/>
          <vertex x="0" y="1" z="0"/>
        </vertices>
        <triangles>
          <triangle v1="0" v2="1" v3="2"/>
        </triangles>
      </mesh>
    </object>
  </resources>
  <build><item objectid="1"/></build>
</model>
`;
    const bytes = zipSync({ '3D/3dmodel.model': strToU8(model) });
    const parsed = parseThreeMf(bytes);
    expect(parsed.positionsMm[3]).toBeCloseTo(25.4);
  });

  it('rejects XML entities', () => {
    const model = `<?xml version="1.0"?><!DOCTYPE model [<!ENTITY x "y">]><model unit="millimeter"/>`;
    const bytes = zipSync({ '3D/3dmodel.model': strToU8(model) });
    expect(() => parseThreeMf(bytes)).toThrow(ImportSafetyError);
  });
});
