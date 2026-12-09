import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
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
});
