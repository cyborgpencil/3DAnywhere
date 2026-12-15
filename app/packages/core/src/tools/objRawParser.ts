export type ParsedRawMeshData = {
  readonly positions: Float32Array;
  readonly normals?: Float32Array | undefined;
  readonly colors?: Uint8Array | undefined;
  readonly indices?: Uint32Array | undefined;
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function appendObjFace(parts: readonly string[], vertexCount: number, idxList: number[]): void {
  const vIdx: number[] = [];
  for (let i = 1; i < parts.length; i += 1) {
    const rawIdx = Number.parseInt(parts[i]?.split('/')[0] ?? '', 10);
    if (Number.isInteger(rawIdx) && rawIdx !== 0) {
      const resolved = rawIdx > 0 ? rawIdx - 1 : vertexCount + rawIdx;
      if (resolved < 0 || resolved >= vertexCount) {
        throw new Error('OBJ file has an out-of-range face vertex index.');
      }
      vIdx.push(resolved);
    }
  }
  const v0 = vIdx[0];
  if (v0 === undefined || vIdx.length < 3) return;
  for (let i = 1; i + 1 < vIdx.length; i += 1) {
    const va = vIdx[i];
    const vb = vIdx[i + 1];
    if (va !== undefined && vb !== undefined) idxList.push(v0, va, vb);
  }
}

/** Parses ASCII Wavefront OBJ vertices, normals, colors, and triangle/quad/n-gon faces. */
export function parseObjRaw(
  bytes: Uint8Array,
  scaleMm: number,
  options?: {
    readonly maxVertices?: number | undefined;
    readonly errorMessageLimit?: string | undefined;
  },
): ParsedRawMeshData {
  const posList: number[] = [];
  const colList: number[] = [];
  const normList: number[] = [];
  const idxList: number[] = [];
  let hasColors = false;
  const maxVerts = options?.maxVertices ?? Number.POSITIVE_INFINITY;
  for (const raw of new TextDecoder().decode(bytes).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'v' && parts.length >= 4) {
      const x = Number.parseFloat(parts[1] ?? '');
      const y = Number.parseFloat(parts[2] ?? '');
      const z = Number.parseFloat(parts[3] ?? '');
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (posList.length / 3 >= maxVerts) {
        throw new Error(
          options?.errorMessageLimit ??
            `OBJ exceeds ${maxVerts.toLocaleString('en-US')} vertex limit.`,
        );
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
      appendObjFace(parts, posList.length / 3, idxList);
    }
  }
  if (posList.length < 3) {
    throw new Error('OBJ file contains no valid vertices.');
  }
  const positions = new Float32Array(posList);
  const colors =
    hasColors && colList.length === posList.length ? new Uint8Array(colList) : undefined;
  const normals = normList.length === posList.length ? new Float32Array(normList) : undefined;
  const indices = idxList.length >= 3 ? new Uint32Array(idxList) : undefined;
  return { positions, normals, colors, indices };
}
