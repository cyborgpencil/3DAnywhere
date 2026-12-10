import { SCAN_MAX_POINTS } from '@3da/core';
import { buildPointCloudData } from './scanParsers';
import type { ScanPointCloudData } from './scanTypes';

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Parses ASCII Wavefront OBJ vertices, normals, vertex colors, and triangle/quad faces. */
export function parseObjScan(bytes: Uint8Array, scaleMm: number): ScanPointCloudData {
  const posList: number[] = [];
  const colList: number[] = [];
  const normList: number[] = [];
  const idxList: number[] = [];
  let hasColors = false;
  for (const raw of new TextDecoder().decode(bytes).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'v' && parts.length >= 4) {
      const x = Number.parseFloat(parts[1] ?? '');
      const y = Number.parseFloat(parts[2] ?? '');
      const z = Number.parseFloat(parts[3] ?? '');
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (posList.length / 3 >= SCAN_MAX_POINTS) {
        throw new Error(`Scan exceeds ${SCAN_MAX_POINTS.toLocaleString('en-US')} point limit.`);
      }
      posList.push(x * scaleMm, y * scaleMm, z * scaleMm);
      if (parts.length >= 7) {
        hasColors = true;
        const r = Number.parseFloat(parts[4] ?? '0.8');
        const g = Number.parseFloat(parts[5] ?? '0.8');
        const b = Number.parseFloat(parts[6] ?? '0.8');
        const mul = r <= 1 && g <= 1 && b <= 1 ? 255 : 1;
        colList.push(clampByte(r * mul), clampByte(g * mul), clampByte(b * mul));
      }
    } else if (parts[0] === 'vn' && parts.length >= 4) {
      const nx = Number.parseFloat(parts[1] ?? '0');
      const ny = Number.parseFloat(parts[2] ?? '0');
      const nz = Number.parseFloat(parts[3] ?? '1');
      if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
        normList.push(nx, ny, nz);
      }
    } else if (parts[0] === 'f' && parts.length >= 4) {
      const vIdx: number[] = [];
      for (let i = 1; i < parts.length; i += 1) {
        const rawIdx = Number.parseInt(parts[i]?.split('/')[0] ?? '', 10);
        if (Number.isInteger(rawIdx) && rawIdx !== 0) {
          vIdx.push(rawIdx > 0 ? rawIdx - 1 : posList.length / 3 + rawIdx);
        }
      }
      const v0 = vIdx[0];
      if (v0 === undefined) continue;
      for (let i = 1; i + 1 < vIdx.length; i += 1) {
        const va = vIdx[i];
        const vb = vIdx[i + 1];
        if (va !== undefined && vb !== undefined) idxList.push(v0, va, vb);
      }
    }
  }
  if (posList.length < 3) throw new Error('OBJ file contains no valid vertices.');
  const positions = new Float32Array(posList);
  const colors =
    hasColors && colList.length === posList.length ? new Uint8Array(colList) : undefined;
  const normals = normList.length === posList.length ? new Float32Array(normList) : undefined;
  const mesh =
    idxList.length >= 3 ? { positions, indices: new Uint32Array(idxList), normals } : undefined;
  return buildPointCloudData(positions, normals, colors, mesh);
}

/** Parses whitespace-, comma-, or semicolon-separated XYZ / XYZRGB ASCII point clouds. */
export function parseXyzScan(bytes: Uint8Array, scaleMm: number): ScanPointCloudData {
  const posList: number[] = [];
  const colList: number[] = [];
  let hasColors = false;
  for (const raw of new TextDecoder().decode(bytes).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const parts = line.split(/[\s,;]+/);
    if (parts.length < 3) continue;
    const x = Number.parseFloat(parts[0] ?? '');
    const y = Number.parseFloat(parts[1] ?? '');
    const z = Number.parseFloat(parts[2] ?? '');
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (posList.length / 3 >= SCAN_MAX_POINTS) {
      throw new Error(`Scan exceeds ${SCAN_MAX_POINTS.toLocaleString('en-US')} point limit.`);
    }
    posList.push(x * scaleMm, y * scaleMm, z * scaleMm);
    if (parts.length >= 6) {
      const r = Number.parseFloat(parts[3] ?? '');
      const g = Number.parseFloat(parts[4] ?? '');
      const b = Number.parseFloat(parts[5] ?? '');
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        hasColors = true;
        const mul = r <= 1 && g <= 1 && b <= 1 ? 255 : 1;
        colList.push(clampByte(r * mul), clampByte(g * mul), clampByte(b * mul));
      }
    }
  }
  if (posList.length < 3) throw new Error('XYZ file contains no valid 3D points.');
  return buildPointCloudData(
    new Float32Array(posList),
    undefined,
    hasColors && colList.length === posList.length ? new Uint8Array(colList) : undefined,
  );
}

/** Generates a deterministic synthetic ASCII PLY point cloud (48x48x30 mm cylinder + 4 outliers). */
export function buildSampleScanPly(): Uint8Array {
  const rows: string[] = [];
  const pushPt = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    r: number,
    g: number,
    b: number,
  ) => {
    rows.push(
      `${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} ${nx.toFixed(3)} ${ny.toFixed(3)} ${nz.toFixed(3)} ${String(r)} ${String(g)} ${String(b)}`,
    );
  };
  for (let zi = 0; zi <= 6; zi += 1) {
    const z = zi * 5;
    for (let ai = 0; ai < 24; ai += 1) {
      const a = (ai / 24) * Math.PI * 2;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      pushPt(nx * 24, ny * 24, z, nx, ny, 0, 46, 196, 198);
    }
  }
  for (let ri = 1; ri <= 4; ri += 1) {
    const rad = ri * 5;
    for (let ai = 0; ai < 16; ai += 1) {
      const a = (ai / 16) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      pushPt(x, y, 0, 0, 0, -1, 199, 208, 217);
      pushPt(x, y, 30, 0, 0, 1, 199, 208, 217);
    }
  }
  pushPt(110, 95, 65, 0, 0, 1, 255, 138, 61);
  pushPt(-105, -90, 60, 0, 0, 1, 255, 138, 61);
  pushPt(115, -88, -35, 0, 0, 1, 255, 138, 61);
  pushPt(-112, 92, -32, 0, 0, 1, 255, 138, 61);
  const header = [
    'ply',
    'format ascii 1.0',
    `element vertex ${String(rows.length)}`,
    'property float x',
    'property float y',
    'property float z',
    'property float nx',
    'property float ny',
    'property float nz',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    'end_header',
    ...rows,
    '',
  ].join('\n');
  return new TextEncoder().encode(header);
}
