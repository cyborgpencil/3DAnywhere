import {
  SCAN_MAX_DISPLAY_POINTS,
  SCAN_MAX_POINTS,
  type ScanBoundsMm,
  type ScanSourceFormat,
  type ScanUnit,
} from '@3da/core';
import { buildSampleScanPly, parseObjScan, parseXyzScan } from './scanTextParsers';
import type { ScanMeshData, ScanParseResult, ScanPointCloudData } from './scanTypes';

export { buildSampleScanPly };

const UNIT_TO_MM: Readonly<Record<ScanUnit, number>> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
};

/** Computes exact axis-aligned bounds from XYZ float triplets. */
export function computeScanBounds(positions: Float32Array): ScanBoundsMm {
  if (positions.length < 3) {
    return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const z = positions[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

/** Wraps raw typed arrays with bounds and <= 500k display LOD stride sampling. */
export function buildPointCloudData(
  positions: Float32Array,
  normals?: Float32Array,
  colors?: Uint8Array,
  mesh?: ScanMeshData,
): ScanPointCloudData {
  const pointCount = Math.floor(positions.length / 3);
  const boundsMm = computeScanBounds(positions);
  if (pointCount <= SCAN_MAX_DISPLAY_POINTS) {
    return {
      positions,
      normals,
      colors,
      boundsMm,
      pointCount,
      displayedPositions: positions,
      displayedColors: colors,
      mesh,
    };
  }
  const stride = Math.ceil(pointCount / SCAN_MAX_DISPLAY_POINTS);
  const kept = Math.ceil(pointCount / stride);
  const displayedPositions = new Float32Array(kept * 3);
  const displayedColors = colors ? new Uint8Array(kept * 3) : undefined;
  let dst = 0;
  for (let i = 0; i < pointCount; i += stride) {
    const s = i * 3;
    const d = dst * 3;
    displayedPositions[d] = positions[s] ?? 0;
    displayedPositions[d + 1] = positions[s + 1] ?? 0;
    displayedPositions[d + 2] = positions[s + 2] ?? 0;
    if (displayedColors && colors) {
      displayedColors[d] = colors[s] ?? 200;
      displayedColors[d + 1] = colors[s + 1] ?? 200;
      displayedColors[d + 2] = colors[s + 2] ?? 200;
    }
    dst += 1;
  }
  return {
    positions,
    normals,
    colors,
    boundsMm,
    pointCount,
    displayedPositions: displayedPositions.subarray(0, dst * 3),
    displayedColors: displayedColors?.subarray(0, dst * 3),
    mesh,
  };
}

type PlyProp = { readonly name: string; readonly type: string };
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

type PlyHeader = {
  readonly format: 'ascii' | 'binary_little_endian' | 'binary_big_endian';
  readonly vertexCount: number;
  readonly properties: readonly PlyProp[];
  readonly bodyOffset: number;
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

function readPlyScalar(
  view: DataView,
  offset: number,
  type: string,
  littleEndian: boolean,
): number {
  switch (type) {
    case 'char':
    case 'int8':
      return view.getInt8(offset);
    case 'uchar':
    case 'uint8':
      return view.getUint8(offset);
    case 'short':
    case 'int16':
      return view.getInt16(offset, littleEndian);
    case 'ushort':
    case 'uint16':
      return view.getUint16(offset, littleEndian);
    case 'int':
    case 'int32':
      return view.getInt32(offset, littleEndian);
    case 'uint':
    case 'uint32':
      return view.getUint32(offset, littleEndian);
    case 'float':
    case 'float32':
      return view.getFloat32(offset, littleEndian);
    case 'double':
    case 'float64':
      return view.getFloat64(offset, littleEndian);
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

function parsePlyHeader(bytes: Uint8Array): PlyHeader {
  const bodyOffset = findEndHeaderOffset(bytes);
  const headerText = new TextDecoder().decode(bytes.subarray(0, bodyOffset));
  const lines = headerText.split(/\r?\n/);
  if (lines[0]?.trim() !== 'ply') throw new Error('Invalid PLY header.');
  let format: PlyHeader['format'] | null = null;
  let vertexCount = -1;
  let inVertex = false;
  const properties: PlyProp[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('comment ') || line.startsWith('obj_info ')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'format') {
      const f = parts[1];
      if (f === 'ascii' || f === 'binary_little_endian' || f === 'binary_big_endian') format = f;
      else throw new Error(`Unsupported PLY format "${String(f)}".`);
    } else if (parts[0] === 'element') {
      inVertex = parts[1] === 'vertex';
      if (inVertex) vertexCount = Number.parseInt(parts[2] ?? '', 10);
    } else if (parts[0] === 'property' && inVertex) {
      if (parts[1] === 'list') throw new Error('List property on PLY vertex is not supported.');
      properties.push({ type: parts[1] ?? '', name: parts[2] ?? '' });
    }
  }
  if (!format || !Number.isInteger(vertexCount) || vertexCount < 0) {
    throw new Error('Malformed PLY header metadata.');
  }
  if (vertexCount > SCAN_MAX_POINTS) {
    throw new Error(`Scan exceeds ${SCAN_MAX_POINTS.toLocaleString('en-US')} point limit.`);
  }
  return { format, vertexCount, properties, bodyOffset };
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

function parsePlyAscii(
  bytes: Uint8Array,
  header: PlyHeader,
  ch: PlyChannels,
  scaleMm: number,
): ScanPointCloudData {
  const hasNormals = ch.inx >= 0 && ch.iny >= 0 && ch.inz >= 0;
  const hasColors = ch.ir >= 0 && ch.ig >= 0 && ch.ib >= 0;
  const pos = new Float32Array(header.vertexCount * 3);
  const nrm = hasNormals ? new Float32Array(header.vertexCount * 3) : undefined;
  const col = hasColors ? new Uint8Array(header.vertexCount * 3) : undefined;
  const lines = new TextDecoder().decode(bytes.subarray(header.bodyOffset)).split(/\r?\n/);
  let kept = 0;
  for (let i = 0; i < lines.length && kept < header.vertexCount; i += 1) {
    const trimmed = lines[i]?.trim();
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
  return buildPointCloudData(
    pos.subarray(0, kept * 3),
    nrm?.subarray(0, kept * 3),
    col?.subarray(0, kept * 3),
  );
}

function parsePlyBinary(
  bytes: Uint8Array,
  header: PlyHeader,
  ch: PlyChannels,
  scaleMm: number,
): ScanPointCloudData {
  const le = header.format === 'binary_little_endian';
  const sizes = header.properties.map((p) => plyTypeSize(p.type));
  const stride = sizes.reduce((a, b) => a + b, 0);
  if (header.bodyOffset + stride * header.vertexCount > bytes.byteLength) {
    throw new Error('Truncated binary PLY payload.');
  }
  const offsets: number[] = [];
  let acc = 0;
  for (const s of sizes) {
    offsets.push(acc);
    acc += s;
  }
  const readChan = (view: DataView, base: number, idx: number): number =>
    readPlyScalar(view, base + (offsets[idx] ?? 0), header.properties[idx]?.type ?? 'float', le);
  const hasNormals = ch.inx >= 0 && ch.iny >= 0 && ch.inz >= 0;
  const hasColors = ch.ir >= 0 && ch.ig >= 0 && ch.ib >= 0;
  const pos = new Float32Array(header.vertexCount * 3);
  const nrm = hasNormals ? new Float32Array(header.vertexCount * 3) : undefined;
  const col = hasColors ? new Uint8Array(header.vertexCount * 3) : undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset + header.bodyOffset);
  let kept = 0;
  for (let i = 0; i < header.vertexCount; i += 1) {
    const base = i * stride;
    const x = readChan(view, base, ch.ix);
    const y = readChan(view, base, ch.iy);
    const z = readChan(view, base, ch.iz);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const d = kept * 3;
    pos[d] = x * scaleMm;
    pos[d + 1] = y * scaleMm;
    pos[d + 2] = z * scaleMm;
    if (nrm) {
      nrm[d] = readChan(view, base, ch.inx);
      nrm[d + 1] = readChan(view, base, ch.iny);
      nrm[d + 2] = readChan(view, base, ch.inz);
    }
    if (col) {
      col[d] = clampByte(readChan(view, base, ch.ir));
      col[d + 1] = clampByte(readChan(view, base, ch.ig));
      col[d + 2] = clampByte(readChan(view, base, ch.ib));
    }
    kept += 1;
  }
  return buildPointCloudData(
    pos.subarray(0, kept * 3),
    nrm?.subarray(0, kept * 3),
    col?.subarray(0, kept * 3),
  );
}

/** Detects format from filename or header and parses PLY, OBJ, or XYZ point clouds into mm. */
export function parseScanBytes(
  fileName: string,
  bytes: Uint8Array,
  sourceUnits: ScanUnit = 'mm',
): ScanParseResult {
  const scaleMm = UNIT_TO_MM[sourceUnits];
  const lower = fileName.toLowerCase();
  let format: ScanSourceFormat;
  if (lower.endsWith('.ply')) format = 'ply';
  else if (lower.endsWith('.obj')) format = 'obj';
  else if (lower.endsWith('.xyz') || lower.endsWith('.csv') || lower.endsWith('.txt'))
    format = 'xyz';
  else {
    const head = new TextDecoder().decode(bytes.subarray(0, 16));
    if (head.startsWith('ply')) format = 'ply';
    else throw new Error(`Unsupported scan file "${fileName}". Use PLY, OBJ, or XYZ.`);
  }
  let cloud: ScanPointCloudData;
  if (format === 'ply') {
    const header = parsePlyHeader(bytes);
    const ch = resolvePlyChannels(header.properties);
    cloud =
      header.format === 'ascii'
        ? parsePlyAscii(bytes, header, ch, scaleMm)
        : parsePlyBinary(bytes, header, ch, scaleMm);
  } else {
    cloud = format === 'obj' ? parseObjScan(bytes, scaleMm) : parseXyzScan(bytes, scaleMm);
  }
  if (cloud.pointCount === 0) throw new Error('Scan file contained zero finite points.');
  return { format, sourceUnits, cloud };
}
