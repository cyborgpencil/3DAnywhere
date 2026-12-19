import { describe, expect, it } from 'vitest';
import {
  IMPORT_UNIT_TO_MM,
  detectImportKind,
  inspectImport3dHeader,
  parseGltfMesh,
  parseObjMesh,
  parsePlyMesh,
  parseStl,
  parseThreeMf,
  writeBinaryStl,
  writeGlbMesh,
  writeObjMesh,
  writeThreeMf,
} from '../index';

function asciiBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function makeGlb(jsonObj: object, binBytes: Uint8Array): Uint8Array {
  const jsonRaw = new TextEncoder().encode(JSON.stringify(jsonObj));
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const binPad = (4 - (binBytes.byteLength % 4)) % 4;
  const totalLen = 12 + 8 + jsonRaw.byteLength + jsonPad + 8 + binBytes.byteLength + binPad;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  let off = 12;
  view.setUint32(off, jsonRaw.byteLength + jsonPad, true);
  view.setUint32(off + 4, 0x4e4f534a, true);
  off += 8;
  out.set(jsonRaw, off);
  for (let i = 0; i < jsonPad; i += 1) out[off + jsonRaw.byteLength + i] = 0x20;
  off += jsonRaw.byteLength + jsonPad;
  view.setUint32(off, binBytes.byteLength + binPad, true);
  view.setUint32(off + 4, 0x004e4942, true);
  off += 8;
  out.set(binBytes, off);
  return out;
}

describe('import3dCodecs (STL, 3MF, OBJ, PLY, glTF/GLB & detection)', () => {
  it('parses ASCII STL with multi-digit exponents and binary STL with unit scaling', () => {
    const asciiStl = [
      'solid tri',
      '  facet normal 0 0 1',
      '    outer loop',
      '      vertex 1.0e+01 0 0',
      '      vertex 0 2.0e+01 0',
      '      vertex 0 0 1.5e-10',
      '    endloop',
      '  endfacet',
      'endsolid tri',
    ].join('\n');
    const parsedAscii = parseStl(asciiBytes(asciiStl), IMPORT_UNIT_TO_MM.cm);
    expect(parsedAscii.triangleCount).toBe(1);
    expect(parsedAscii.positionsMm[0]).toBeCloseTo(100, 4);
    expect(parsedAscii.positionsMm[4]).toBeCloseTo(200, 4);

    const bin = writeBinaryStl([
      {
        positionsMm: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
        indices: new Uint32Array([0, 1, 2]),
        triangleCount: 1,
        unitsAssumed: 'mm',
      },
    ]);
    const parsedBin = parseStl(bin, IMPORT_UNIT_TO_MM.in);
    expect(parsedBin.positionsMm[3]).toBeCloseTo(25.4, 4);
  });

  it('parses multi-object 3MF archives and supports unitScaleOverride', () => {
    const triA = {
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
      unitsAssumed: 'mm' as const,
    };
    const triB = {
      positionsMm: new Float32Array([20, 0, 0, 30, 0, 0, 20, 10, 0]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
      unitsAssumed: 'mm' as const,
    };
    const bytes = writeThreeMf([triA, triB], 'Multi');
    const parsed = parseThreeMf(bytes);
    expect(parsed.triangleCount).toBe(2);
    expect(parsed.indices).toEqual(new Uint32Array([0, 1, 2, 3, 4, 5]));
    const scaled = parseThreeMf(bytes, 10);
    expect(scaled.positionsMm[3]).toBeCloseTo(100, 4);
  });

  it('parses OBJ triangle/quad faces and rejects point-only OBJ', () => {
    const obj = asciiBytes(
      ['v 0 0 0', 'v 10 0 0', 'v 10 10 0', 'v 0 10 0', 'f 1 2 3 4'].join('\n'),
    );
    const mesh = parseObjMesh(obj, 2);
    expect(mesh.triangleCount).toBe(2);
    expect(mesh.indices).toEqual(new Uint32Array([0, 1, 2, 0, 2, 3]));
    expect(mesh.positionsMm[3]).toBeCloseTo(20, 4);

    expect(() => parseObjMesh(asciiBytes('v 0 0 0\nv 1 0 0\n'))).toThrow(/no triangle faces/i);
  });

  it('parses ASCII and binary little-endian PLY meshes and rejects point clouds', () => {
    const asciiPly = asciiBytes(
      [
        'ply',
        'format ascii 1.0',
        'element vertex 4',
        'property float x',
        'property float y',
        'property float z',
        'element face 1',
        'property list uchar int vertex_indices',
        'end_header',
        '0 0 0',
        '10 0 0',
        '10 10 0',
        '0 10 0',
        '4 0 1 2 3',
      ].join('\n'),
    );
    const mesh = parsePlyMesh(asciiPly, 1);
    expect(mesh.triangleCount).toBe(2);

    const header = asciiBytes(
      'ply\nformat binary_little_endian 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n',
    );
    const body = new Uint8Array(3 * 12 + 1 + 12);
    const bv = new DataView(body.buffer);
    bv.setFloat32(0, 0, true);
    bv.setFloat32(4, 0, true);
    bv.setFloat32(8, 0, true);
    bv.setFloat32(12, 5, true);
    bv.setFloat32(16, 0, true);
    bv.setFloat32(20, 0, true);
    bv.setFloat32(24, 0, true);
    bv.setFloat32(28, 5, true);
    bv.setFloat32(32, 0, true);
    bv.setUint8(36, 3);
    bv.setInt32(37, 0, true);
    bv.setInt32(41, 1, true);
    bv.setInt32(45, 2, true);
    const binPly = new Uint8Array(header.byteLength + body.byteLength);
    binPly.set(header, 0);
    binPly.set(body, header.byteLength);
    expect(parsePlyMesh(binPly, 10).positionsMm[3]).toBeCloseTo(50, 4);

    const ptCloud = asciiBytes(
      'ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nend_header\n1 2 3\n',
    );
    expect(() => parsePlyMesh(ptCloud)).toThrow(/Scan mode/i);
  });

  it('parses GLB binary and embedded data-URI glTF with Y-up to Z-up conversion', () => {
    const bin = new Uint8Array(3 * 12 + 6);
    const view = new DataView(bin.buffer);
    // Vertex 0: (0,0,0), Vertex 1: (10,0,0), Vertex 2: (0,5,0) in glTF Y-up
    view.setFloat32(0, 0, true);
    view.setFloat32(4, 0, true);
    view.setFloat32(8, 0, true);
    view.setFloat32(12, 10, true);
    view.setFloat32(16, 0, true);
    view.setFloat32(20, 0, true);
    view.setFloat32(24, 0, true);
    view.setFloat32(28, 5, true);
    view.setFloat32(32, 0, true);
    view.setUint16(36, 0, true);
    view.setUint16(38, 1, true);
    view.setUint16(40, 2, true);

    const doc = {
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, translation: [0, 2, 0] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
        { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 36 },
        { buffer: 0, byteOffset: 36, byteLength: 6 },
      ],
      buffers: [{ byteLength: bin.byteLength }],
    };

    const glb = makeGlb(doc, bin);
    const parsedGlb = parseGltfMesh(glb, 1);
    expect(parsedGlb.triangleCount).toBe(1);
    // glTF Y (5 + translation 2 = 7) becomes Z-up Z = 7
    expect(parsedGlb.positionsMm[8]).toBeCloseTo(7, 4);

    const base64 = Buffer.from(bin).toString('base64');
    const embeddedDoc = {
      ...doc,
      buffers: [
        { uri: `data:application/octet-stream;base64,${base64}`, byteLength: bin.byteLength },
      ],
    };
    const parsedGltf = parseGltfMesh(asciiBytes(JSON.stringify(embeddedDoc)), 10);
    expect(parsedGltf.positionsMm[8]).toBeCloseTo(70, 4);

    const externalDoc = { ...doc, buffers: [{ uri: 'external.bin', byteLength: 42 }] };
    expect(() => parseGltfMesh(asciiBytes(JSON.stringify(externalDoc)))).toThrow(/External \.bin/i);
  });

  it('detects formats and rejects unsupported extensions and non-3D files', () => {
    expect(detectImportKind('part.igs', asciiBytes('   S1\n'))).toBe('iges');
    expect(
      inspectImport3dHeader('model.glb', makeGlb({ asset: { version: '2.0' } }, new Uint8Array(4)))
        .kind,
    ).toBe('glb');
    expect(() => inspectImport3dHeader('notes.txt', asciiBytes('hello'))).toThrow(/Unsupported/i);
  });

  it('round-trips writeObjMesh and writeGlbMesh cleanly', () => {
    const triA = {
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 12, 5]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
      unitsAssumed: 'mm' as const,
    };
    const triB = {
      positionsMm: new Float32Array([20, 0, 0, 30, 0, 0, 20, 8, 4]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
      unitsAssumed: 'mm' as const,
    };

    const objBytes = writeObjMesh([triA, triB], ['Body A', 'Body B']);
    const objText = new TextDecoder().decode(objBytes);
    expect(objText).toContain('o Body_A');
    expect(objText).toContain('o Body_B');
    const parsedObj = parseObjMesh(objBytes);
    expect(parsedObj.triangleCount).toBe(2);
    expect(parsedObj.positionsMm[8]).toBeCloseTo(5, 3);
    expect(parsedObj.positionsMm[17]).toBeCloseTo(4, 3);

    const glbBytes = writeGlbMesh([triA, triB], ['#ff9f1c', '#2ec4c6']);
    expect(new DataView(glbBytes.buffer).getUint32(0, true)).toBe(0x46546c67);
    const parsedGlb = parseGltfMesh(glbBytes);
    expect(parsedGlb.triangleCount).toBe(2);
    expect(parsedGlb.positionsMm[3]).toBeCloseTo(10, 4);
    expect(parsedGlb.positionsMm[7]).toBeCloseTo(12, 4);
    expect(parsedGlb.positionsMm[8]).toBeCloseTo(5, 4);
  });
});
