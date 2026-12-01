import { KernelError } from '../api/types';
import type {
  BooleanOpKind,
  BoundingBoxMm,
  ExportMeshFormat,
  ExtrudeRequest,
  KernelHandleId,
  KernelMeshData,
  KernelShapeSummary,
  ProfileLoopMm,
  TessellationQuality,
} from '../protocol/types';

export type BoxComputation = {
  readonly boundingBoxMm: BoundingBoxMm;
  readonly volumeMm3: number;
  readonly faceCount: number;
  readonly edgeCount: number;
};

function loopPolygonAreaMm2(points: readonly { readonly x: number; readonly y: number }[]): number {
  let doubleArea = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a && b) {
      doubleArea += a.x * b.y - b.x * a.y;
    }
  }
  return Math.abs(doubleArea / 2);
}

function loopNetAreaMm2(loops: readonly ProfileLoopMm[]): number {
  let total = 0;
  for (const loop of loops) {
    const outerArea = loopPolygonAreaMm2(loop.pointsMm);
    const holesArea = (loop.holesMm ?? []).reduce((sum, hole) => sum + loopPolygonAreaMm2(hole), 0);
    total += Math.max(0, outerArea - holesArea);
  }
  return total;
}

/** Computes a deterministic axis-aligned box summary for a 2D profile extrusion. */
export function computeExtrudeBox(request: ExtrudeRequest): BoxComputation {
  const { profile, distanceMm, direction, featureId, planeOriginMm } = request;
  if (!profile.closed) {
    throw new KernelError('invalid-input', 'Profile must be closed to extrude.', featureId);
  }
  if (!Number.isFinite(distanceMm) || distanceMm <= 0) {
    throw new KernelError('invalid-input', 'Extrude distance must be positive.', featureId);
  }
  const width = profile.boundsMm.maxX - profile.boundsMm.minX;
  const height = profile.boundsMm.maxY - profile.boundsMm.minY;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new KernelError('invalid-input', 'Profile bounds must have positive area.', featureId);
  }
  const ox = planeOriginMm?.x ?? 0;
  const oy = planeOriginMm?.y ?? 0;
  const oz = planeOriginMm?.z ?? 0;
  const zMin =
    direction === 'positive'
      ? oz
      : direction === 'negative'
        ? oz - distanceMm
        : oz - distanceMm / 2;
  const zMax =
    direction === 'positive'
      ? oz + distanceMm
      : direction === 'negative'
        ? oz
        : oz + distanceMm / 2;
  const area =
    profile.areaMm2 ??
    (profile.loopsMm && profile.loopsMm.length > 0
      ? loopNetAreaMm2(profile.loopsMm)
      : width * height);
  if (profile.surface === true) {
    return {
      boundingBoxMm: {
        min: { x: ox + profile.boundsMm.minX, y: oy + profile.boundsMm.minY, z: zMin },
        max: { x: ox + profile.boundsMm.maxX, y: oy + profile.boundsMm.maxY, z: zMax },
      },
      volumeMm3: 0,
      faceCount: 1,
      edgeCount: 4,
    };
  }
  if (!Number.isFinite(area) || area <= 0) {
    throw new KernelError('invalid-input', 'Profile area must be positive.', featureId);
  }
  return {
    boundingBoxMm: {
      min: { x: ox + profile.boundsMm.minX, y: oy + profile.boundsMm.minY, z: zMin },
      max: { x: ox + profile.boundsMm.maxX, y: oy + profile.boundsMm.maxY, z: zMax },
    },
    volumeMm3: area * distanceMm,
    faceCount: 6,
    edgeCount: 12,
  };
}

function overlapSpan(minA: number, maxA: number, minB: number, maxB: number): [number, number] {
  const lo = Math.max(minA, minB);
  const hi = Math.min(maxA, maxB);
  return hi > lo ? [lo, hi] : [0, 0];
}

function computeOverlapBox(
  a: BoundingBoxMm,
  b: BoundingBoxMm,
): { box: BoundingBoxMm; volume: number } {
  const [x0, x1] = overlapSpan(a.min.x, a.max.x, b.min.x, b.max.x);
  const [y0, y1] = overlapSpan(a.min.y, a.max.y, b.min.y, b.max.y);
  const [z0, z1] = overlapSpan(a.min.z, a.max.z, b.min.z, b.max.z);
  const volume = (x1 - x0) * (y1 - y0) * (z1 - z0);
  return {
    box: { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } },
    volume,
  };
}

function boxVolume(box: BoundingBoxMm): number {
  return (
    Math.max(0, box.max.x - box.min.x) *
    Math.max(0, box.max.y - box.min.y) *
    Math.max(0, box.max.z - box.min.z)
  );
}

/** Computes a deterministic boolean volume and bounding box from two box summaries. */
export function computeBooleanBox(
  op: BooleanOpKind,
  target: KernelShapeSummary,
  tool: KernelShapeSummary,
): { readonly boundingBoxMm: BoundingBoxMm; readonly volumeMm3: number } {
  const overlap = computeOverlapBox(target.boundingBoxMm, tool.boundingBoxMm);
  if (op === 'cut') {
    const toolBoxVol = boxVolume(tool.boundingBoxMm);
    const fillRatio = toolBoxVol > 0 ? Math.min(1, tool.volumeMm3 / toolBoxVol) : 1;
    return {
      boundingBoxMm: target.boundingBoxMm,
      volumeMm3: Math.max(0, target.volumeMm3 - overlap.volume * fillRatio),
    };
  }
  if (op === 'intersect') {
    return {
      boundingBoxMm: overlap.box,
      volumeMm3: overlap.volume,
    };
  }
  const unionBox: BoundingBoxMm = {
    min: {
      x: Math.min(target.boundingBoxMm.min.x, tool.boundingBoxMm.min.x),
      y: Math.min(target.boundingBoxMm.min.y, tool.boundingBoxMm.min.y),
      z: Math.min(target.boundingBoxMm.min.z, tool.boundingBoxMm.min.z),
    },
    max: {
      x: Math.max(target.boundingBoxMm.max.x, tool.boundingBoxMm.max.x),
      y: Math.max(target.boundingBoxMm.max.y, tool.boundingBoxMm.max.y),
      z: Math.max(target.boundingBoxMm.max.z, tool.boundingBoxMm.max.z),
    },
  };
  return {
    boundingBoxMm: unionBox,
    volumeMm3: Math.max(0, target.volumeMm3 + tool.volumeMm3 - overlap.volume),
  };
}

type FaceSpec = {
  readonly normal: readonly [number, number, number];
  readonly corners: readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ];
};

function boxFaceSpecs(bbox: BoundingBoxMm): readonly FaceSpec[] {
  const { min, max } = bbox;
  return [
    {
      normal: [0, 0, 1],
      corners: [
        [min.x, min.y, max.z],
        [max.x, min.y, max.z],
        [max.x, max.y, max.z],
        [min.x, max.y, max.z],
      ],
    },
    {
      normal: [0, 0, -1],
      corners: [
        [max.x, min.y, min.z],
        [min.x, min.y, min.z],
        [min.x, max.y, min.z],
        [max.x, max.y, min.z],
      ],
    },
    {
      normal: [1, 0, 0],
      corners: [
        [max.x, min.y, max.z],
        [max.x, min.y, min.z],
        [max.x, max.y, min.z],
        [max.x, max.y, max.z],
      ],
    },
    {
      normal: [-1, 0, 0],
      corners: [
        [min.x, min.y, min.z],
        [min.x, min.y, max.z],
        [min.x, max.y, max.z],
        [min.x, max.y, min.z],
      ],
    },
    {
      normal: [0, 1, 0],
      corners: [
        [min.x, max.y, max.z],
        [max.x, max.y, max.z],
        [max.x, max.y, min.z],
        [min.x, max.y, min.z],
      ],
    },
    {
      normal: [0, -1, 0],
      corners: [
        [min.x, min.y, min.z],
        [max.x, min.y, min.z],
        [max.x, min.y, max.z],
        [min.x, min.y, max.z],
      ],
    },
  ];
}

function lerpCorner(
  c00: readonly [number, number, number],
  c10: readonly [number, number, number],
  c11: readonly [number, number, number],
  c01: readonly [number, number, number],
  u: number,
  v: number,
): readonly [number, number, number] {
  const w00 = (1 - u) * (1 - v);
  const w10 = u * (1 - v);
  const w11 = u * v;
  const w01 = (1 - u) * v;
  return [
    c00[0] * w00 + c10[0] * w10 + c11[0] * w11 + c01[0] * w01,
    c00[1] * w00 + c10[1] * w10 + c11[1] * w11 + c01[1] * w01,
    c00[2] * w00 + c10[2] * w10 + c11[2] * w11 + c01[2] * w01,
  ];
}

/** Tessellates an axis-aligned box into deterministic indexed triangles. */
export function tessellateBox(
  handleId: KernelHandleId,
  bbox: BoundingBoxMm,
  quality: TessellationQuality,
): KernelMeshData {
  const segs = quality === 'fine' ? 4 : quality === 'standard' ? 2 : 1;
  const faces = boxFaceSpecs(bbox);
  const vertsPerFace = (segs + 1) * (segs + 1);
  const totalVerts = faces.length * vertsPerFace;
  const totalTris = faces.length * segs * segs * 2;
  const positionsMm = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalTris * 3);

  let vOffset = 0;
  let iOffset = 0;
  for (const face of faces) {
    const faceBaseVertex = vOffset;
    const [c00, c10, c11, c01] = face.corners;
    for (let iy = 0; iy <= segs; iy += 1) {
      const v = iy / segs;
      for (let ix = 0; ix <= segs; ix += 1) {
        const pt = lerpCorner(c00, c10, c11, c01, ix / segs, v);
        positionsMm.set(pt, vOffset * 3);
        normals.set(face.normal, vOffset * 3);
        vOffset += 1;
      }
    }
    for (let iy = 0; iy < segs; iy += 1) {
      for (let ix = 0; ix < segs; ix += 1) {
        const a = faceBaseVertex + iy * (segs + 1) + ix;
        const b = a + 1;
        const c = a + segs + 2;
        const d = a + segs + 1;
        indices.set([a, b, c, a, c, d], iOffset);
        iOffset += 6;
      }
    }
  }

  return {
    handleId,
    positionsMm,
    normals,
    indices,
    triangleCount: totalTris,
    boundingBoxMm: bbox,
  };
}

const STEP_MARKER = '/*3DA-FAKE-STEP:';
const STEP_MARKER_END = '*/';

/** Encodes shape summaries into a deterministic stand-in ISO-10303-21 STEP payload. */
export function encodeFakeStep(shapes: readonly KernelShapeSummary[]): Uint8Array {
  const payload = JSON.stringify(shapes);
  const text = `ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n${STEP_MARKER}${payload}${STEP_MARKER_END}\nENDSEC;\nEND-ISO-10303-21;\n`;
  return new TextEncoder().encode(text);
}

/** Decodes a stand-in STEP payload produced by `encodeFakeStep`. */
export function decodeFakeStep(bytes: Uint8Array): readonly KernelShapeSummary[] {
  if (bytes.byteLength === 0) {
    throw new KernelError('invalid-input', 'STEP input is empty.');
  }
  const text = new TextDecoder().decode(bytes);
  if (!text.includes('ISO-10303-21')) {
    throw new KernelError('invalid-input', 'Input is not a valid STEP header.');
  }
  const start = text.indexOf(STEP_MARKER);
  const end = start === -1 ? -1 : text.indexOf(STEP_MARKER_END, start + STEP_MARKER.length);
  if (start === -1 || end === -1) {
    throw new KernelError('invalid-input', 'Fake STEP payload does not contain shape metadata.');
  }
  const raw = text.slice(start + STEP_MARKER.length, end);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new KernelError('invalid-input', 'STEP payload contains no shapes.');
    }
    return parsed as readonly KernelShapeSummary[];
  } catch (err) {
    if (err instanceof KernelError) {
      throw err;
    }
    throw new KernelError('invalid-input', 'Malformed STEP shape metadata.');
  }
}

/** Encodes tessellated meshes into deterministic binary STL or stand-in 3MF bytes. */
export function encodeFakeMesh(
  meshes: readonly KernelMeshData[],
  format: ExportMeshFormat,
): { readonly bytes: Uint8Array; readonly triangleCount: number } {
  const triangleCount = meshes.reduce((sum, m) => sum + m.triangleCount, 0);
  if (format === '3mf') {
    const ids = meshes.map((m) => m.handleId).join(',');
    const content = `<model unit="millimeter" handles="${ids}" triangles="${String(triangleCount)}" />`;
    return { bytes: new TextEncoder().encode(content), triangleCount };
  }
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode('3DAnywhere FakeKernel Binary STL');
  new Uint8Array(buffer, 0, Math.min(80, header.byteLength)).set(header);
  view.setUint32(80, triangleCount, true);
  let byteOffset = 84;
  for (const mesh of meshes) {
    for (let t = 0; t < mesh.triangleCount; t += 1) {
      const i0 = (mesh.indices[t * 3] ?? 0) * 3;
      const i1 = (mesh.indices[t * 3 + 1] ?? 0) * 3;
      const i2 = (mesh.indices[t * 3 + 2] ?? 0) * 3;
      view.setFloat32(byteOffset, mesh.normals[i0] ?? 0, true);
      view.setFloat32(byteOffset + 4, mesh.normals[i0 + 1] ?? 0, true);
      view.setFloat32(byteOffset + 8, mesh.normals[i0 + 2] ?? 0, true);
      const vertexIndices = [i0, i1, i2];
      for (let v = 0; v < 3; v += 1) {
        const vi = vertexIndices[v] ?? 0;
        const base = byteOffset + 12 + v * 12;
        view.setFloat32(base, mesh.positionsMm[vi] ?? 0, true);
        view.setFloat32(base + 4, mesh.positionsMm[vi + 1] ?? 0, true);
        view.setFloat32(base + 8, mesh.positionsMm[vi + 2] ?? 0, true);
      }
      byteOffset += 50;
    }
  }
  return { bytes: new Uint8Array(buffer), triangleCount };
}
