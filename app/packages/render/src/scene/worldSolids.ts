import { BufferAttribute, BufferGeometry, Line, LineBasicMaterial, Mesh } from 'three';
import type { Object3D } from 'three';
import type { BodyStyle, Vec3 } from '@3da/core';
import {
  attachFaceHighlightShader,
  updateFaceHighlightUniforms,
  type BodyHighlightMode,
  type FaceHighlightInput,
} from './faceHighlightShader';
import {
  addStudioRig,
  applySolidMaterialStyle,
  createFeatureEdges,
  createSolidMaterial,
} from './worldLook';

export const SOLID_COLOR = 0xc8ced4;
export const SOLID_PREVIEW = 0x1fd1c1;
export const SOLID_SELECTED = 0x1fd1c1;
export const BODY_OUTLINE_ORANGE = 0xff9f1c;
export const SOLID_HOVER = 0x3d9c9e;
/** Selected face: body grey mixed 42% toward the accent #2ec4c6 (design/mesh-mode/ frames). */
export const FACE_SELECTED = 0x87cace;
/** Hovered face: body grey mixed 22% toward white (design/mesh-mode/ frames). */
export const FACE_HOVER = 0xd4d9dd;

export type WorldMeshFaceGroup = {
  readonly start: number;
  readonly count: number;
  readonly faceId: number;
};

export type WorldMeshEdgeGroup = {
  readonly start: number;
  readonly count: number;
  readonly edgeId: number;
};

export type WorldSolidMeshData = {
  readonly meshVersion?: string | undefined;
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
  readonly faceGroups?: readonly WorldMeshFaceGroup[] | undefined;
  /** Pre-split per-vertex face ids prepared in the worker (parallels `positionsMm` vertices). */
  readonly vertexFaceIds?: Float32Array | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?: readonly WorldMeshEdgeGroup[] | undefined;
  readonly faceCentersMm?: Float32Array | undefined;
};

export type WorldSolidMesh = {
  readonly handleId: string;
  readonly featureId: string | null;
  readonly mesh: WorldSolidMeshData;
  readonly preview?: boolean | undefined;
  /** Document body node this mesh draws (lets the mode view hide or ghost it). */
  readonly bodyId?: string | undefined;
  /** Drawn as a faint ghost (an other-mode body the user turned back on); pickable like any body. */
  readonly ghost?: boolean | undefined;
  /** Optional schema-9 material style applied in place to unhighlighted triangles and PBR surface. */
  readonly style?: BodyStyle | undefined;
};

export type ModelSelectionRef = {
  readonly kind: 'body' | 'face' | 'edge' | 'vertex' | 'sketch';
  readonly handleId: string;
  readonly sketchId?: string | undefined;
  readonly faceId?: number | undefined;
  readonly edgeId?: number | undefined;
  /** Index into the body's B-rep vertex list (edge polyline end points, `solidPickIndex.ts`). */
  readonly vertexId?: number | undefined;
  /** World point of a picked vertex, so consumers need not rebuild the vertex list. */
  readonly pointMm?: Vec3 | undefined;
};

function bodySelected(selected: readonly ModelSelectionRef[], handleId: string): boolean {
  return selected.some((item) => item.handleId === handleId && item.kind === 'body');
}

function parseSolidColorHex(hex: string | undefined): number {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return SOLID_COLOR;
  return Number.parseInt(hex.slice(1), 16);
}

/** True when an edge of this body is selected or hovered (the body's edge lines light up). */
export function solidEdgeHighlighted(
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[] = [],
): boolean {
  return (
    selected.some((s) => s.handleId === solid.handleId && s.kind === 'edge') ||
    hovered.some((s) => s.handleId === solid.handleId && s.kind === 'edge')
  );
}

function hasValidNormals(normals: Float32Array, expectedLength: number): boolean {
  if (normals.length !== expectedLength) return false;
  const limit = Math.min(normals.length, 30);
  for (let i = 0; i < limit; i += 1) {
    if ((normals[i] ?? 0) !== 0) return true;
  }
  return false;
}

function buildTriangleFaceIds(
  triCount: number,
  faceGroups: readonly WorldMeshFaceGroup[] | undefined,
): Int32Array {
  const triFaceId = new Int32Array(triCount).fill(-1);
  if (!faceGroups) return triFaceId;
  for (const group of faceGroups) {
    const end = Math.min(triCount, group.start + group.count);
    for (let t = Math.max(0, group.start); t < end; t += 1) {
      triFaceId[t] = group.faceId;
    }
  }
  return triFaceId;
}

function splitSeamVertices(
  mesh: WorldSolidMeshData,
  triFaceId: Int32Array,
  firstFace: Int32Array,
): {
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array | null;
  readonly indices: Uint32Array;
  readonly faceIds: Float32Array;
} {
  const { positionsMm, normals, indices } = mesh;
  const baseVertCount = Math.floor(positionsMm.length / 3);
  const useNormals = hasValidNormals(normals, positionsMm.length);
  const outIndices = new Uint32Array(indices.length);
  const seamMap = new Map<number, Map<number, number>>();
  const extraSrc: number[] = [];
  const extraFace: number[] = [];
  let nextIdx = baseVertCount;

  for (let k = 0; k < indices.length; k += 1) {
    const vi = indices[k] ?? 0;
    const fid = triFaceId[Math.floor(k / 3)] ?? -1;
    if (vi < baseVertCount) {
      if (firstFace[vi] === -2) {
        firstFace[vi] = fid;
        outIndices[k] = vi;
        continue;
      }
      if (firstFace[vi] === fid) {
        outIndices[k] = vi;
        continue;
      }
    }
    let byFace = seamMap.get(vi);
    if (byFace === undefined) {
      byFace = new Map<number, number>();
      seamMap.set(vi, byFace);
    }
    let mapped = byFace.get(fid);
    if (mapped === undefined) {
      mapped = nextIdx;
      nextIdx += 1;
      byFace.set(fid, mapped);
      extraSrc.push(vi);
      extraFace.push(fid);
    }
    outIndices[k] = mapped;
  }

  const totalVerts = baseVertCount + extraSrc.length;
  const outPositions = new Float32Array(totalVerts * 3);
  outPositions.set(positionsMm);
  const faceIds = new Float32Array(totalVerts);
  for (let v = 0; v < baseVertCount; v += 1) {
    const f = firstFace[v] ?? -2;
    faceIds[v] = f === -2 ? -1 : f;
  }
  const outNormals = useNormals ? new Float32Array(totalVerts * 3) : null;
  if (outNormals) outNormals.set(normals);

  for (let e = 0; e < extraSrc.length; e += 1) {
    const src = (extraSrc[e] ?? 0) * 3;
    const dstVert = baseVertCount + e;
    const dst = dstVert * 3;
    outPositions[dst] = positionsMm[src] ?? 0;
    outPositions[dst + 1] = positionsMm[src + 1] ?? 0;
    outPositions[dst + 2] = positionsMm[src + 2] ?? 0;
    faceIds[dstVert] = extraFace[e] ?? -1;
    if (outNormals) {
      outNormals[dst] = normals[src] ?? 0;
      outNormals[dst + 1] = normals[src + 1] ?? 0;
      outNormals[dst + 2] = normals[src + 2] ?? 0;
    }
  }
  return { positionsMm: outPositions, normals: outNormals, indices: outIndices, faceIds };
}

function attachPreparedGeometry(
  positionsMm: Float32Array,
  faceIds: Float32Array,
  indices: Uint32Array,
  normals: Float32Array | null,
): BufferGeometry {
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(positionsMm, 3));
  geom.setAttribute('aFaceId', new BufferAttribute(faceIds, 1));
  geom.setIndex(new BufferAttribute(indices, 1));
  if (normals) geom.setAttribute('normal', new BufferAttribute(normals, 3));
  else geom.computeVertexNormals();
  return geom;
}

/** Builds indexed solid geometry with a per-vertex `aFaceId` attribute for shader highlighting. */
export function buildIndexedSolidGeometry(mesh: WorldSolidMeshData): BufferGeometry {
  const vertCount = Math.floor(mesh.positionsMm.length / 3);
  const normals = hasValidNormals(mesh.normals, mesh.positionsMm.length) ? mesh.normals : null;
  if (mesh.vertexFaceIds !== undefined && mesh.vertexFaceIds.length === vertCount) {
    return attachPreparedGeometry(mesh.positionsMm, mesh.vertexFaceIds, mesh.indices, normals);
  }
  if (!mesh.faceGroups || mesh.faceGroups.length === 0) {
    return attachPreparedGeometry(
      mesh.positionsMm,
      new Float32Array(vertCount).fill(-1),
      mesh.indices,
      normals,
    );
  }
  const triCount = Math.floor(mesh.indices.length / 3);
  const triFaceId = buildTriangleFaceIds(triCount, mesh.faceGroups);
  const firstFace = new Int32Array(vertCount).fill(-2);
  let hasSeam = false;
  for (let k = 0; k < triCount * 3; k += 1) {
    const vi = mesh.indices[k] ?? 0;
    const fid = triFaceId[Math.floor(k / 3)] ?? -1;
    if (vi >= vertCount) continue;
    if (firstFace[vi] === -2) firstFace[vi] = fid;
    else if (firstFace[vi] !== fid) {
      hasSeam = true;
      break;
    }
  }
  if (!hasSeam) {
    const faceIds = new Float32Array(vertCount);
    for (let v = 0; v < vertCount; v += 1) {
      const f = firstFace[v] ?? -2;
      faceIds[v] = f === -2 ? -1 : f;
    }
    return attachPreparedGeometry(mesh.positionsMm, faceIds, mesh.indices, normals);
  }
  const split = splitSeamVertices(mesh, triFaceId, firstFace);
  return attachPreparedGeometry(split.positionsMm, split.faceIds, split.indices, split.normals);
}

/** Resolves shader highlight state with the same precedence as `fillSolidColors`. */
export function resolveFaceHighlightInput(
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[],
): FaceHighlightInput {
  const baseColorHex = parseSolidColorHex(solid.style?.colorHex);
  let bodyMode: BodyHighlightMode = 0;
  let bodyColorHex = baseColorHex;
  if (solid.preview) {
    bodyMode = 1;
    bodyColorHex = SOLID_PREVIEW;
  } else if (bodySelected(selected, solid.handleId)) {
    // Selected bodies keep natural shaded PBR surfaces framed by the orange outline in selectionMarks.
    bodyMode = 0;
  } else if (bodySelected(hovered, solid.handleId)) {
    bodyMode = 2;
    bodyColorHex = SOLID_HOVER;
  }
  const selectedFaceIds: number[] = [];
  for (const ref of selected) {
    if (ref.handleId === solid.handleId && ref.kind === 'face' && ref.faceId !== undefined) {
      selectedFaceIds.push(ref.faceId);
    }
  }
  let hoveredFaceId: number | null = null;
  for (const ref of hovered) {
    if (ref.handleId === solid.handleId && ref.kind === 'face' && ref.faceId !== undefined) {
      hoveredFaceId = ref.faceId;
      break;
    }
  }
  return {
    baseColorHex,
    bodyMode,
    bodyColorHex,
    selectedFaceIds,
    selectedFaceColorHex: FACE_SELECTED,
    hoveredFaceId,
    hoveredFaceColorHex: FACE_HOVER,
  };
}

function addSolidMesh(
  scene: Object3D,
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[] = [],
): void {
  const geom = buildIndexedSolidGeometry(solid.mesh);
  const material = createSolidMaterial(Boolean(solid.preview), false);
  if (!solid.preview) applySolidMaterialStyle(material, solid.style);
  const uniforms = attachFaceHighlightShader(material, parseSolidColorHex(solid.style?.colorHex));
  updateFaceHighlightUniforms(uniforms, resolveFaceHighlightInput(solid, selected, hovered));
  const mesh = new Mesh(geom, material);
  mesh.userData = { handleId: solid.handleId, featureId: solid.featureId, kind: 'body' };
  scene.add(mesh);
  const featureEdges = createFeatureEdges(
    solid.mesh.positionsMm,
    solid.mesh.indices,
    false,
    solid.mesh.edgePositionsMm,
  );
  if (featureEdges) {
    scene.add(featureEdges);
  }
  const highlight = solidEdgeHighlighted(solid, selected, hovered);
  const edges = solid.mesh.edgePositionsMm;
  if (highlight && edges !== undefined && edges.length >= 6) {
    const edgeGeom = new BufferGeometry();
    edgeGeom.setAttribute('position', new BufferAttribute(edges, 3));
    const edgeLine = new Line(edgeGeom, new LineBasicMaterial({ color: SOLID_SELECTED }));
    scene.add(edgeLine);
  }
}

/** Adds lighting and tessellated body meshes (committed or preview) to the world scene. */
export function addWorldSolids(
  scene: Object3D,
  solids: readonly WorldSolidMesh[],
  selected: readonly ModelSelectionRef[] = [],
  hovered: readonly ModelSelectionRef[] = [],
): void {
  if (solids.length === 0) {
    return;
  }
  addStudioRig(
    scene,
    solids.map((solid) => solid.mesh.positionsMm),
  );
  for (const solid of solids) {
    addSolidMesh(scene, solid, selected, hovered);
  }
}
