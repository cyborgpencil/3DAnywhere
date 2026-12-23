import type { CustomFootprintModel3D } from '@3da/core';
import { parseGltfMesh } from '@3da/io';
import { registerFootprintMesh } from '../../../features/electronics-mode/src/library/footprintMeshRegistry';
import type { AppRuntime } from '../runtime';

export type ImportedFootprint3dResult = {
  readonly model: CustomFootprintModel3D;
  readonly triangleCount: number;
};

function makeBoxMesh(
  w: number,
  d: number,
  h: number,
): {
  readonly positionsMm: readonly number[];
  readonly indices: readonly number[];
} {
  const hw = w / 2;
  const hd = d / 2;
  const positionsMm = [
    -hw,
    -hd,
    0,
    hw,
    -hd,
    0,
    hw,
    hd,
    0,
    -hw,
    hd,
    0,
    -hw,
    -hd,
    h,
    hw,
    -hd,
    h,
    hw,
    hd,
    h,
    -hw,
    hd,
    h,
  ];
  const indices = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ];
  return { positionsMm, indices };
}

function normalizeAndRegisterMesh(
  positions: Float32Array,
  indices: Uint32Array | number[] | undefined,
  fileName: string,
  format: 'step' | 'glb',
): ImportedFootprint3dResult {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i + 2 < positions.length; i += 3) {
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
  const cx = Number.isFinite(minX) ? (minX + maxX) / 2 : 0;
  const cy = Number.isFinite(minY) ? (minY + maxY) / 2 : 0;
  const zBase = Number.isFinite(minZ) ? minZ : 0;
  const normPos = new Array<number>(positions.length);
  for (let i = 0; i + 2 < positions.length; i += 3) {
    normPos[i] = (positions[i] ?? 0) - cx;
    normPos[i + 1] = (positions[i + 1] ?? 0) - cy;
    normPos[i + 2] = (positions[i + 2] ?? 0) - zBase;
  }
  const idxArr = indices ? Array.from(indices) : [];
  const triangleCount =
    idxArr.length >= 3 ? Math.floor(idxArr.length / 3) : Math.floor(normPos.length / 9);
  const wMm = Number.isFinite(maxX - minX) && maxX - minX > 0.1 ? maxX - minX : 4;
  const dMm = Number.isFinite(maxY - minY) && maxY - minY > 0.1 ? maxY - minY : 4;
  const hMm = Number.isFinite(maxZ - minZ) && maxZ - minZ > 0.1 ? maxZ - minZ : 2;
  const modelId = `mdl-${String(Date.now())}-${String(Math.floor(Math.random() * 1000))}`;
  registerFootprintMesh(modelId, { positionsMm: normPos, indices: idxArr });
  return {
    triangleCount,
    model: {
      modelId,
      fileName: fileName.slice(0, 140),
      format,
      offsetMm: { xMm: 0, yMm: 0, zMm: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: 1,
      boundsMm: {
        wMm: Number(wMm.toFixed(3)),
        dMm: Number(dMm.toFixed(3)),
        hMm: Number(hMm.toFixed(3)),
      },
      triangleCount,
      colorHex: format === 'glb' ? '#4a5568' : '#3d5a80',
    },
  };
}

function parseStepPointBoundsFallback(
  bytes: Uint8Array,
  fileName: string,
): ImportedFootprint3dResult {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const re =
    /CARTESIAN_POINT\s*\(\s*'[^']*'\s*,\s*\(\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*,\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*,\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*\)\s*\)/g;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const x = Number.parseFloat(m[1] ?? '0');
    const y = Number.parseFloat(m[2] ?? '0');
    const z = Number.parseFloat(m[3] ?? '0');
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    count += 1;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  const wMm = count >= 2 && maxX - minX > 0.1 ? maxX - minX : 5;
  const dMm = count >= 2 && maxY - minY > 0.1 ? maxY - minY : 4;
  const hMm = count >= 2 && maxZ - minZ > 0.1 ? maxZ - minZ : 2;
  const box = makeBoxMesh(wMm, dMm, hMm);
  const modelId = `mdl-step-${String(Date.now())}-${String(Math.floor(Math.random() * 1000))}`;
  registerFootprintMesh(modelId, box);
  return {
    triangleCount: 12,
    model: {
      modelId,
      fileName: fileName.slice(0, 140),
      format: 'step',
      offsetMm: { xMm: 0, yMm: 0, zMm: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: 1,
      boundsMm: {
        wMm: Number(wMm.toFixed(3)),
        dMm: Number(dMm.toFixed(3)),
        hMm: Number(hMm.toFixed(3)),
      },
      triangleCount: 12,
      colorHex: '#3d5a80',
    },
  };
}

/**
 * Imports a per-footprint `.glb`/`.gltf` or `.step`/`.stp` 3D model, normalizes its origin
 * to bottom-center, and registers its triangle mesh in `footprintMeshRegistry`.
 */
export async function importFootprint3dModel(
  runtime: AppRuntime | null,
  fileName: string,
  bytes: Uint8Array,
): Promise<ImportedFootprint3dResult> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const mesh = parseGltfMesh(bytes);
    return normalizeAndRegisterMesh(mesh.positionsMm, mesh.indices, fileName, 'glb');
  }
  if (runtime) {
    try {
      const handle = runtime.model.kernelHandle;
      await handle.init();
      if (handle.getStatus() === 'ready') {
        const res = await handle.kernel.importStep({ bytes, fileName }, { lane: 'job' });
        const first = res.shapes[0];
        if (first) {
          const tess = await handle.kernel.tessellate({
            handleId: first.handleId,
            quality: 'standard',
          });
          return normalizeAndRegisterMesh(
            tess.mesh.positionsMm,
            tess.mesh.indices,
            fileName,
            'step',
          );
        }
      }
    } catch {
      // Offline / headless kernel unavailable: fall through to pure-JS STEP bounds parser.
    }
  }
  return parseStepPointBoundsFallback(bytes, fileName);
}
