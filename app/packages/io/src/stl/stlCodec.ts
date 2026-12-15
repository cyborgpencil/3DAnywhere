import { ImportSafetyError, assertInputSize, assertTriangleCount } from '../safety/caps';

export type ImportedMesh = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
  readonly unitsAssumed: 'mm';
};

const ASCII_HEADER = 'solid';

function readF32(view: DataView, offset: number): number {
  return view.getFloat32(offset, true);
}

/** Parses a binary or ASCII STL, treating unitless coordinates as millimetres. */
export function parseStl(bytes: Uint8Array, scale = 1): ImportedMesh {
  assertInputSize(bytes, 'STL');
  if (bytes.byteLength >= 6) {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 80));
    if (head.trimStart().toLowerCase().startsWith(ASCII_HEADER) && !looksBinary(bytes, head)) {
      return parseAsciiStl(new TextDecoder('utf-8', { fatal: false }).decode(bytes), scale);
    }
  }
  return parseBinaryStl(bytes, scale);
}

function looksBinary(bytes: Uint8Array, header: string): boolean {
  if (bytes.byteLength < 84) {
    return false;
  }
  if (header.includes('\0')) {
    return true;
  }
  const count = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
  return 84 + count * 50 === bytes.byteLength;
}

function parseBinaryStl(bytes: Uint8Array, scale: number): ImportedMesh {
  if (bytes.byteLength < 84) {
    throw new ImportSafetyError('corrupt', 'The STL file is truncated.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triangleCount = view.getUint32(80, true);
  assertTriangleCount(triangleCount);
  const expected = 84 + triangleCount * 50;
  if (bytes.byteLength < expected) {
    throw new ImportSafetyError('corrupt', 'The binary STL is shorter than its triangle count.');
  }
  const positions = new Float32Array(triangleCount * 9);
  const indices = new Uint32Array(triangleCount * 3);
  let offset = 84;
  let cursor = 0;
  for (let t = 0; t < triangleCount; t += 1) {
    offset += 12;
    for (let i = 0; i < 9; i += 1) {
      positions[cursor * 3 + i] = readF32(view, offset) * scale;
      offset += 4;
    }
    indices[t * 3] = cursor;
    indices[t * 3 + 1] = cursor + 1;
    indices[t * 3 + 2] = cursor + 2;
    cursor += 3;
    offset += 2;
  }
  return { positionsMm: positions, indices, triangleCount, unitsAssumed: 'mm' };
}

function parseAsciiStl(text: string, scale: number): ImportedMesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const vertexPattern =
    /vertex\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/gi;
  let match = vertexPattern.exec(text);
  while (match) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    const z = Number(match[3]);
    if (![x, y, z].every(Number.isFinite)) {
      throw new ImportSafetyError('corrupt', 'The ASCII STL has a non-numeric vertex.');
    }
    const index = vertices.length / 3;
    vertices.push(x * scale, y * scale, z * scale);
    if (vertices.length % 9 === 0) {
      indices.push(index - 2, index - 1, index);
    }
    match = vertexPattern.exec(text);
  }
  const triangleCount = indices.length / 3;
  if (triangleCount === 0 || indices.length % 3 !== 0) {
    throw new ImportSafetyError('corrupt', 'The ASCII STL does not contain a complete mesh.');
  }
  assertTriangleCount(triangleCount);
  return {
    positionsMm: new Float32Array(vertices),
    indices: new Uint32Array(indices),
    triangleCount,
    unitsAssumed: 'mm',
  };
}

/** Encodes a mesh as a binary STL in millimetres. */
export function writeBinaryStl(meshes: readonly ImportedMesh[], name = '3danywhere'): Uint8Array {
  let triangleCount = 0;
  for (const mesh of meshes) {
    triangleCount += mesh.triangleCount;
  }
  assertTriangleCount(triangleCount);
  const bytes = new Uint8Array(84 + triangleCount * 50);
  const view = new DataView(bytes.buffer);
  const header = name.slice(0, 80);
  for (let i = 0; i < header.length; i += 1) {
    bytes[i] = header.charCodeAt(i);
  }
  view.setUint32(80, triangleCount, true);
  let offset = 84;
  for (const mesh of meshes) {
    const p = mesh.positionsMm;
    const idx = mesh.indices;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const ia = idx[t] ?? 0;
      const ib = idx[t + 1] ?? 0;
      const ic = idx[t + 2] ?? 0;
      const ax = p[ia * 3] ?? 0;
      const ay = p[ia * 3 + 1] ?? 0;
      const az = p[ia * 3 + 2] ?? 0;
      const bx = p[ib * 3] ?? 0;
      const by = p[ib * 3 + 1] ?? 0;
      const bz = p[ib * 3 + 2] ?? 0;
      const cx = p[ic * 3] ?? 0;
      const cy = p[ic * 3 + 1] ?? 0;
      const cz = p[ic * 3 + 2] ?? 0;
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const coords = [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz];
      for (const value of coords) {
        view.setFloat32(offset, value, true);
        offset += 4;
      }
      offset += 2;
    }
  }
  return bytes;
}

/** Builds an imported-mesh view from raw tessellation buffers already in millimetres. */
export function meshFromTessellation(
  positionsMm: Float32Array,
  indices: Uint32Array,
): ImportedMesh {
  const triangleCount = Math.floor(indices.length / 3);
  assertTriangleCount(triangleCount);
  return { positionsMm, indices, triangleCount, unitsAssumed: 'mm' };
}
