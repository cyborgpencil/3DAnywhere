import {
  SCAN_MAX_DISPLAY_POINTS,
  SCAN_MAX_POINTS,
  parsePlyRaw,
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
    const raw = parsePlyRaw(bytes, scaleMm, {
      maxVertices: SCAN_MAX_POINTS,
      errorMessageLimit: `Scan exceeds ${SCAN_MAX_POINTS.toLocaleString('en-US')} point limit.`,
    });
    const mesh = raw.indices
      ? { positions: raw.positions, indices: raw.indices, normals: raw.normals }
      : undefined;
    cloud = buildPointCloudData(raw.positions, raw.normals, raw.colors, mesh);
  } else {
    cloud = format === 'obj' ? parseObjScan(bytes, scaleMm) : parseXyzScan(bytes, scaleMm);
  }
  if (cloud.pointCount === 0) throw new Error('Scan file contained zero finite points.');
  return { format, sourceUnits, cloud };
}
