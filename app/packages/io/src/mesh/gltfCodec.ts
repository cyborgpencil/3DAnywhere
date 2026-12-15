import { ImportSafetyError, assertInputSize, assertTriangleCount } from '../safety/caps';
import type { ImportedMesh } from '../stl/stlCodec';

type GltfBuffer = { readonly uri?: string; readonly byteLength?: number };
type GltfBufferView = {
  readonly buffer: number;
  readonly byteOffset?: number;
  readonly byteLength: number;
  readonly byteStride?: number;
};
type GltfAccessor = {
  readonly bufferView?: number;
  readonly byteOffset?: number;
  readonly componentType: number;
  readonly count: number;
  readonly type: string;
};
type GltfPrimitive = {
  readonly attributes?: Record<string, number>;
  readonly indices?: number;
  readonly mode?: number;
};
type GltfMesh = { readonly primitives?: readonly GltfPrimitive[] };
type GltfNode = {
  readonly mesh?: number;
  readonly children?: readonly number[];
  readonly matrix?: readonly number[];
  readonly translation?: readonly number[];
  readonly rotation?: readonly number[];
  readonly scale?: readonly number[];
};
type GltfDoc = {
  readonly scene?: number;
  readonly scenes?: readonly { readonly nodes?: readonly number[] }[];
  readonly nodes?: readonly GltfNode[];
  readonly meshes?: readonly GltfMesh[];
  readonly accessors?: readonly GltfAccessor[];
  readonly bufferViews?: readonly GltfBufferView[];
  readonly buffers?: readonly GltfBuffer[];
};

const GLB_MAGIC = 0x46546c67;
const GLB_JSON_CHUNK = 0x4e4f534a;
const GLB_BIN_CHUNK = 0x004e4942;

type Mat4 = readonly number[];
const IDENTITY_MAT4: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mulMat4(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += (a[k * 4 + row] ?? 0) * (b[col * 4 + k] ?? 0);
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function nodeLocalMatrix(node: GltfNode): Mat4 {
  if (node.matrix && node.matrix.length === 16) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const x2 = (qx ?? 0) + (qx ?? 0);
  const y2 = (qy ?? 0) + (qy ?? 0);
  const z2 = (qz ?? 0) + (qz ?? 0);
  const xx = (qx ?? 0) * x2;
  const xy = (qx ?? 0) * y2;
  const xz = (qx ?? 0) * z2;
  const yy = (qy ?? 0) * y2;
  const yz = (qy ?? 0) * z2;
  const zz = (qz ?? 0) * z2;
  const wx = (qw ?? 1) * x2;
  const wy = (qw ?? 1) * y2;
  const wz = (qw ?? 1) * z2;
  return [
    (1 - (yy + zz)) * (sx ?? 1),
    (xy + wz) * (sx ?? 1),
    (xz - wy) * (sx ?? 1),
    0,
    (xy - wz) * (sy ?? 1),
    (1 - (xx + zz)) * (sy ?? 1),
    (yz + wx) * (sy ?? 1),
    0,
    (xz + wy) * (sz ?? 1),
    (yz - wx) * (sz ?? 1),
    (1 - (xx + yy)) * (sz ?? 1),
    0,
    tx ?? 0,
    ty ?? 0,
    tz ?? 0,
    1,
  ];
}

function decodeBase64DataUri(uri: string): Uint8Array {
  const comma = uri.indexOf(',');
  if (!uri.startsWith('data:') || comma < 0) {
    throw new ImportSafetyError(
      'unsupported',
      'External .bin glTF buffers are not supported; embed data or use GLB.',
    );
  }
  const binary = atob(uri.slice(comma + 1));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function unpackGltfContainer(bytes: Uint8Array): {
  readonly doc: GltfDoc;
  readonly buffers: readonly Uint8Array[];
} {
  let doc: GltfDoc;
  let binChunk: Uint8Array | null = null;
  if (
    bytes.byteLength >= 12 &&
    new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === GLB_MAGIC
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(4, true) !== 2)
      throw new ImportSafetyError('unsupported', 'Only GLB version 2 is supported.');
    let offset = 12;
    let jsonText: string | null = null;
    while (offset + 8 <= bytes.byteLength) {
      const len = view.getUint32(offset, true);
      const type = view.getUint32(offset + 4, true);
      offset += 8;
      if (offset + len > bytes.byteLength)
        throw new ImportSafetyError('corrupt', 'Truncated GLB chunk.');
      const slice = bytes.subarray(offset, offset + len);
      if (type === GLB_JSON_CHUNK && !jsonText) jsonText = new TextDecoder('utf-8').decode(slice);
      else if (type === GLB_BIN_CHUNK && !binChunk) binChunk = slice;
      offset += len;
    }
    if (!jsonText)
      throw new ImportSafetyError('corrupt', 'GLB container is missing its JSON chunk.');
    doc = JSON.parse(jsonText) as GltfDoc;
  } else {
    try {
      doc = JSON.parse(new TextDecoder('utf-8').decode(bytes)) as GltfDoc;
    } catch {
      throw new ImportSafetyError('corrupt', 'Invalid glTF JSON file.');
    }
  }
  const buffers = (doc.buffers ?? []).map((b, i) => {
    if (b.uri) return decodeBase64DataUri(b.uri);
    if (i === 0 && binChunk) return binChunk;
    throw new ImportSafetyError('corrupt', 'Missing glTF binary buffer payload.');
  });
  return { doc, buffers };
}

function readPositions(doc: GltfDoc, bufs: readonly Uint8Array[], accIdx: number): Float32Array {
  const acc = doc.accessors?.[accIdx];
  if (!acc || acc.bufferView === undefined || acc.type !== 'VEC3' || acc.componentType !== 5126) {
    throw new ImportSafetyError('unsupported', 'glTF POSITION accessor must use FLOAT VEC3.');
  }
  const bv = doc.bufferViews?.[acc.bufferView];
  const buf = bv ? bufs[bv.buffer] : undefined;
  if (!bv || !buf) throw new ImportSafetyError('corrupt', 'Invalid glTF bufferView.');
  const stride = bv.byteStride ?? 12;
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  if (start + Math.max(0, acc.count - 1) * stride + 12 > buf.byteLength) {
    throw new ImportSafetyError('corrupt', 'Truncated glTF vertex buffer.');
  }
  const view = new DataView(buf.buffer, buf.byteOffset);
  const out = new Float32Array(acc.count * 3);
  for (let i = 0; i < acc.count; i += 1) {
    const p = start + i * stride;
    out[i * 3] = view.getFloat32(p, true);
    out[i * 3 + 1] = view.getFloat32(p + 4, true);
    out[i * 3 + 2] = view.getFloat32(p + 8, true);
  }
  return out;
}

function readIndices(
  doc: GltfDoc,
  bufs: readonly Uint8Array[],
  accIdx: number | undefined,
  vertCount: number,
): Uint32Array {
  if (accIdx === undefined) {
    const seq = new Uint32Array(vertCount);
    for (let i = 0; i < vertCount; i += 1) seq[i] = i;
    return seq;
  }
  const acc = doc.accessors?.[accIdx];
  const bv = acc?.bufferView !== undefined ? doc.bufferViews?.[acc.bufferView] : undefined;
  const buf = bv ? bufs[bv.buffer] : undefined;
  if (!acc || !bv || !buf) throw new ImportSafetyError('corrupt', 'Invalid glTF index accessor.');
  const step =
    acc.componentType === 5121
      ? 1
      : acc.componentType === 5123
        ? 2
        : acc.componentType === 5125
          ? 4
          : 0;
  if (step === 0)
    throw new ImportSafetyError('unsupported', 'Unsupported glTF index component type.');
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? step;
  if (start + Math.max(0, acc.count - 1) * stride + step > buf.byteLength) {
    throw new ImportSafetyError('corrupt', 'Truncated glTF index buffer.');
  }
  const view = new DataView(buf.buffer, buf.byteOffset);
  const out = new Uint32Array(acc.count);
  for (let i = 0; i < acc.count; i += 1) {
    const p = start + i * stride;
    out[i] =
      step === 1
        ? view.getUint8(p)
        : step === 2
          ? view.getUint16(p, true)
          : view.getUint32(p, true);
  }
  return out;
}

function collectNodeMeshes(
  doc: GltfDoc,
  nodeIdx: number,
  parentMat: Mat4,
  out: Array<{ readonly meshIdx: number; readonly mat: Mat4 }>,
): void {
  const node = doc.nodes?.[nodeIdx];
  if (!node) return;
  const mat = mulMat4(parentMat, nodeLocalMatrix(node));
  if (node.mesh !== undefined) out.push({ meshIdx: node.mesh, mat });
  for (const child of node.children ?? []) collectNodeMeshes(doc, child, mat, out);
}

/** Parses glTF 2.0 JSON (embedded data URI) or GLB binary meshes, converting Y-up into Z-up mm. */
export function parseGltfMesh(bytes: Uint8Array, scaleMm = 1): ImportedMesh {
  assertInputSize(bytes, 'glTF');
  const { doc, buffers } = unpackGltfContainer(bytes);
  const instances: Array<{ readonly meshIdx: number; readonly mat: Mat4 }> = [];
  const rootNodes = doc.scenes?.[doc.scene ?? 0]?.nodes ?? [];
  if (rootNodes.length > 0) {
    for (const n of rootNodes) collectNodeMeshes(doc, n, IDENTITY_MAT4, instances);
  } else {
    for (let m = 0; m < (doc.meshes?.length ?? 0); m += 1)
      instances.push({ meshIdx: m, mat: IDENTITY_MAT4 });
  }
  const posList: number[] = [];
  const idxList: number[] = [];
  for (const inst of instances) {
    const mesh = doc.meshes?.[inst.meshIdx];
    const m = inst.mat;
    for (const prim of mesh?.primitives ?? []) {
      if ((prim.mode ?? 4) !== 4 || prim.attributes?.['POSITION'] === undefined) continue;
      const localPos = readPositions(doc, buffers, prim.attributes['POSITION']);
      const localIdx = readIndices(doc, buffers, prim.indices, localPos.length / 3);
      const baseVertex = posList.length / 3;
      for (let i = 0; i < localPos.length; i += 3) {
        const lx = localPos[i] ?? 0;
        const ly = localPos[i + 1] ?? 0;
        const lz = localPos[i + 2] ?? 0;
        const wx =
          ((m[0] ?? 1) * lx + (m[4] ?? 0) * ly + (m[8] ?? 0) * lz + (m[12] ?? 0)) * scaleMm;
        const wy =
          ((m[1] ?? 0) * lx + (m[5] ?? 1) * ly + (m[9] ?? 0) * lz + (m[13] ?? 0)) * scaleMm;
        const wz =
          ((m[2] ?? 0) * lx + (m[6] ?? 0) * ly + (m[10] ?? 1) * lz + (m[14] ?? 0)) * scaleMm;
        posList.push(wx, -wz, wy);
      }
      for (let t = 0; t + 2 < localIdx.length; t += 3) {
        idxList.push(
          baseVertex + (localIdx[t] ?? 0),
          baseVertex + (localIdx[t + 1] ?? 0),
          baseVertex + (localIdx[t + 2] ?? 0),
        );
      }
    }
  }
  const triangleCount = idxList.length / 3;
  if (triangleCount === 0)
    throw new ImportSafetyError('corrupt', 'The glTF/GLB file contains no triangle meshes.');
  assertTriangleCount(triangleCount);
  return {
    positionsMm: new Float32Array(posList),
    indices: new Uint32Array(idxList),
    triangleCount,
    unitsAssumed: 'mm',
  };
}
