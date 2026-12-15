import type { ParsedRawMeshData } from './objRawParser';

type PlyFormat = 'ascii' | 'binary_little_endian' | 'binary_big_endian';
type PlyProp = { readonly name: string; readonly type: string };
type PlyListProp = { readonly name: string; readonly countType: string; readonly itemType: string };

type PlyHeader = {
  readonly format: PlyFormat;
  readonly vertexCount: number;
  readonly faceCount: number;
  readonly vertexProps: readonly PlyProp[];
  readonly faceListProp: PlyListProp | null;
  readonly bodyOffset: number;
};

type PlyChannels = {
  readonly ix: number;
  readonly iy: number;
  readonly iz: number;
  readonly inx: number;
  readonly iny: number;
  readonly inz: number;
  readonly ir: number;
  readonly ig: number;
  readonly ib: number;
};

function plyTypeSize(type: string): number {
  switch (type) {
    case 'char':
    case 'uchar':
    case 'int8':
    case 'uint8':
      return 1;
    case 'short':
    case 'ushort':
    case 'int16':
    case 'uint16':
      return 2;
    case 'int':
    case 'uint':
    case 'float':
    case 'int32':
    case 'uint32':
    case 'float32':
      return 4;
    case 'double':
    case 'float64':
      return 8;
    default:
      throw new Error(`Unsupported PLY property type "${type}".`);
  }
}

function readPlyScalar(view: DataView, offset: number, type: string, le: boolean): number {
  switch (type) {
    case 'char':
    case 'int8':
      return view.getInt8(offset);
    case 'uchar':
    case 'uint8':
      return view.getUint8(offset);
    case 'short':
    case 'int16':
      return view.getInt16(offset, le);
    case 'ushort':
    case 'uint16':
      return view.getUint16(offset, le);
    case 'int':
    case 'int32':
      return view.getInt32(offset, le);
    case 'uint':
    case 'uint32':
      return view.getUint32(offset, le);
    case 'float':
    case 'float32':
      return view.getFloat32(offset, le);
    case 'double':
    case 'float64':
      return view.getFloat64(offset, le);
    default:
      return 0;
  }
}

function findEndHeaderOffset(bytes: Uint8Array): number {
  const limit = Math.min(bytes.length, 65_536);
  const headText = new TextDecoder().decode(bytes.subarray(0, limit));
  const match = /\bend_header\r?\n/.exec(headText);
  if (!match) {
    throw new Error('Invalid PLY file: missing end_header.');
  }
  return new TextEncoder().encode(headText.slice(0, match.index + match[0].length)).byteLength;
}

function parsePlyHeader(bytes: Uint8Array, maxVertices?: number, limitError?: string): PlyHeader {
  const bodyOffset = findEndHeaderOffset(bytes);
  const lines = new TextDecoder().decode(bytes.subarray(0, bodyOffset)).split(/\r?\n/);
  if (lines[0]?.trim() !== 'ply') throw new Error('Invalid PLY header.');
  let format: PlyFormat | null = null;
  let vertexCount = -1;
  let faceCount = 0;
  let element: 'none' | 'vertex' | 'face' | 'other' = 'none';
  const vertexProps: PlyProp[] = [];
  let faceListProp: PlyListProp | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('comment ') || line.startsWith('obj_info ')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'format') {
      const f = parts[1];
      if (f === 'ascii' || f === 'binary_little_endian' || f === 'binary_big_endian') format = f;
      else throw new Error(`Unsupported PLY format "${String(f)}".`);
    } else if (parts[0] === 'element') {
      if (parts[1] === 'vertex') {
        element = 'vertex';
        vertexCount = Number.parseInt(parts[2] ?? '', 10);
      } else if (parts[1] === 'face') {
        element = 'face';
        faceCount = Math.max(0, Number.parseInt(parts[2] ?? '0', 10) || 0);
      } else {
        element = 'other';
      }
    } else if (parts[0] === 'property' && element === 'vertex') {
      if (parts[1] === 'list') throw new Error('List property on PLY vertex is not supported.');
      vertexProps.push({ type: parts[1] ?? '', name: parts[2] ?? '' });
    } else if (
      parts[0] === 'property' &&
      element === 'face' &&
      parts[1] === 'list' &&
      !faceListProp
    ) {
      faceListProp = {
        countType: parts[2] ?? 'uchar',
        itemType: parts[3] ?? 'int',
        name: parts[4] ?? 'vertex_indices',
      };
    }
  }
  if (!format || !Number.isInteger(vertexCount) || vertexCount < 0) {
    throw new Error('Malformed PLY header metadata.');
  }
  if (maxVertices !== undefined && vertexCount > maxVertices) {
    throw new Error(
      limitError ?? `PLY exceeds ${maxVertices.toLocaleString('en-US')} vertex limit.`,
    );
  }
  return { format, vertexCount, faceCount, vertexProps, faceListProp, bodyOffset };
}

function resolvePlyChannels(props: readonly PlyProp[]): PlyChannels {
  const idx = (names: readonly string[]) => props.findIndex((p) => names.includes(p.name));
  const ix = idx(['x']);
  const iy = idx(['y']);
  const iz = idx(['z']);
  if (ix < 0 || iy < 0 || iz < 0) {
    throw new Error('PLY vertex element must contain x, y, and z coordinates.');
  }
  return {
    ix,
    iy,
    iz,
    inx: idx(['nx']),
    iny: idx(['ny']),
    inz: idx(['nz']),
    ir: idx(['red', 'r']),
    ig: idx(['green', 'g']),
    ib: idx(['blue', 'b']),
  };
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function fanTriangulate(verts: readonly number[], vertexCount: number, out: number[]): void {
  if (verts.length < 3) return;
  for (const v of verts) {
    if (!Number.isInteger(v) || v < 0 || v >= vertexCount) {
      throw new Error('PLY face references an out-of-range vertex.');
    }
  }
  const v0 = verts[0];
  if (v0 === undefined) return;
  for (let i = 1; i + 1 < verts.length; i += 1) {
    const va = verts[i];
    const vb = verts[i + 1];
    if (va !== undefined && vb !== undefined) out.push(v0, va, vb);
  }
}

function parsePlyAscii(
  bytes: Uint8Array,
  header: PlyHeader,
  ch: PlyChannels,
  scaleMm: number,
): ParsedRawMeshData {
  const hasNormals = ch.inx >= 0 && ch.iny >= 0 && ch.inz >= 0;
  const hasColors = ch.ir >= 0 && ch.ig >= 0 && ch.ib >= 0;
  const pos = new Float32Array(header.vertexCount * 3);
  const nrm = hasNormals ? new Float32Array(header.vertexCount * 3) : undefined;
  const col = hasColors ? new Uint8Array(header.vertexCount * 3) : undefined;
  const lines = new TextDecoder().decode(bytes.subarray(header.bodyOffset)).split(/\r?\n/);
  let lineIdx = 0;
  let kept = 0;
  for (; lineIdx < lines.length && kept < header.vertexCount; lineIdx += 1) {
    const trimmed = lines[lineIdx]?.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const x = Number.parseFloat(parts[ch.ix] ?? '');
    const y = Number.parseFloat(parts[ch.iy] ?? '');
    const z = Number.parseFloat(parts[ch.iz] ?? '');
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const d = kept * 3;
    pos[d] = x * scaleMm;
    pos[d + 1] = y * scaleMm;
    pos[d + 2] = z * scaleMm;
    if (nrm) {
      nrm[d] = Number.parseFloat(parts[ch.inx] ?? '0') || 0;
      nrm[d + 1] = Number.parseFloat(parts[ch.iny] ?? '0') || 0;
      nrm[d + 2] = Number.parseFloat(parts[ch.inz] ?? '1') || 0;
    }
    if (col) {
      col[d] = clampByte(Number.parseFloat(parts[ch.ir] ?? '200'));
      col[d + 1] = clampByte(Number.parseFloat(parts[ch.ig] ?? '200'));
      col[d + 2] = clampByte(Number.parseFloat(parts[ch.ib] ?? '200'));
    }
    kept += 1;
  }
  const idxList: number[] = [];
  for (let f = 0; f < header.faceCount && lineIdx < lines.length; lineIdx += 1) {
    const trimmed = lines[lineIdx]?.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const count = Number.parseInt(parts[0] ?? '0', 10);
    if (Number.isInteger(count) && count >= 3) {
      const verts: number[] = [];
      for (let k = 0; k < count; k += 1) verts.push(Number.parseInt(parts[k + 1] ?? '-1', 10));
      fanTriangulate(verts, kept, idxList);
    }
    f += 1;
  }
  return {
    positions: pos.subarray(0, kept * 3),
    normals: nrm?.subarray(0, kept * 3),
    colors: col?.subarray(0, kept * 3),
    indices: idxList.length >= 3 ? new Uint32Array(idxList) : undefined,
  };
}

function parseBinaryFaces(
  view: DataView,
  byteOffset: number,
  byteLength: number,
  header: PlyHeader,
  keptVerts: number,
  le: boolean,
): Uint32Array | undefined {
  if (header.faceCount <= 0 || !header.faceListProp) return undefined;
  const countSize = plyTypeSize(header.faceListProp.countType);
  const itemSize = plyTypeSize(header.faceListProp.itemType);
  let cursor = byteOffset;
  const idxList: number[] = [];
  for (let f = 0; f < header.faceCount; f += 1) {
    if (cursor + countSize > byteLength) throw new Error('Truncated binary PLY face payload.');
    const count = Math.trunc(readPlyScalar(view, cursor, header.faceListProp.countType, le));
    cursor += countSize;
    if (count < 0 || cursor + count * itemSize > byteLength) {
      throw new Error('Truncated binary PLY face indices.');
    }
    const verts: number[] = [];
    for (let k = 0; k < count; k += 1) {
      verts.push(Math.trunc(readPlyScalar(view, cursor, header.faceListProp.itemType, le)));
      cursor += itemSize;
    }
    fanTriangulate(verts, keptVerts, idxList);
  }
  return idxList.length >= 3 ? new Uint32Array(idxList) : undefined;
}

function parsePlyBinary(
  bytes: Uint8Array,
  header: PlyHeader,
  ch: PlyChannels,
  scaleMm: number,
): ParsedRawMeshData {
  const le = header.format === 'binary_little_endian';
  const sizes = header.vertexProps.map((p) => plyTypeSize(p.type));
  const stride = sizes.reduce((a, b) => a + b, 0);
  const faceStartOffset = header.bodyOffset + stride * header.vertexCount;
  if (faceStartOffset > bytes.byteLength) throw new Error('Truncated binary PLY payload.');
  const offsets: number[] = [];
  let acc = 0;
  for (const s of sizes) {
    offsets.push(acc);
    acc += s;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const readChan = (base: number, idx: number): number =>
    readPlyScalar(view, base + (offsets[idx] ?? 0), header.vertexProps[idx]?.type ?? 'float', le);
  const hasNormals = ch.inx >= 0 && ch.iny >= 0 && ch.inz >= 0;
  const hasColors = ch.ir >= 0 && ch.ig >= 0 && ch.ib >= 0;
  const pos = new Float32Array(header.vertexCount * 3);
  const nrm = hasNormals ? new Float32Array(header.vertexCount * 3) : undefined;
  const col = hasColors ? new Uint8Array(header.vertexCount * 3) : undefined;
  let kept = 0;
  for (let i = 0; i < header.vertexCount; i += 1) {
    const base = header.bodyOffset + i * stride;
    const x = readChan(base, ch.ix);
    const y = readChan(base, ch.iy);
    const z = readChan(base, ch.iz);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const d = kept * 3;
    pos[d] = x * scaleMm;
    pos[d + 1] = y * scaleMm;
    pos[d + 2] = z * scaleMm;
    if (nrm) {
      nrm[d] = readChan(base, ch.inx);
      nrm[d + 1] = readChan(base, ch.iny);
      nrm[d + 2] = readChan(base, ch.inz);
    }
    if (col) {
      col[d] = clampByte(readChan(base, ch.ir));
      col[d + 1] = clampByte(readChan(base, ch.ig));
      col[d + 2] = clampByte(readChan(base, ch.ib));
    }
    kept += 1;
  }
  const indices = parseBinaryFaces(view, faceStartOffset, bytes.byteLength, header, kept, le);
  return {
    positions: pos.subarray(0, kept * 3),
    normals: nrm?.subarray(0, kept * 3),
    colors: col?.subarray(0, kept * 3),
    indices,
  };
}

/** Parses ASCII or binary (LE/BE) PLY vertices and optional triangle/quad faces. */
export function parsePlyRaw(
  bytes: Uint8Array,
  scaleMm: number,
  options?: {
    readonly maxVertices?: number | undefined;
    readonly errorMessageLimit?: string | undefined;
  },
): ParsedRawMeshData {
  const header = parsePlyHeader(bytes, options?.maxVertices, options?.errorMessageLimit);
  const ch = resolvePlyChannels(header.vertexProps);
  return header.format === 'ascii'
    ? parsePlyAscii(bytes, header, ch, scaleMm)
    : parsePlyBinary(bytes, header, ch, scaleMm);
}
