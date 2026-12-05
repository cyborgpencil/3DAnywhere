import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Line,
  LineBasicMaterial,
  Mesh,
} from 'three';
import type { Object3D } from 'three';
import type { Vec3, Vec3Mm } from '@3da/core';
import { addStudioRig, createFeatureEdges, createSolidMaterial } from './worldLook';

export type SolidMoveOffset = {
  readonly handleIds: ReadonlySet<string>;
  readonly deltaMm: Vec3Mm;
};

export const SOLID_COLOR = 0xc8ced4;
export const SOLID_PREVIEW = 0x1fd1c1;
export const SOLID_SELECTED = 0x1fd1c1;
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
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
  readonly faceGroups?: readonly WorldMeshFaceGroup[] | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?: readonly WorldMeshEdgeGroup[] | undefined;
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
};

export type ModelSelectionRef = {
  readonly kind: 'body' | 'face' | 'edge' | 'vertex';
  readonly handleId: string;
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

function faceSelected(
  selected: readonly ModelSelectionRef[],
  handleId: string,
  faceId: number,
): boolean {
  return selected.some(
    (item) => item.handleId === handleId && item.kind === 'face' && item.faceId === faceId,
  );
}

function triangleColor(
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  triangleIndex: number,
  hovered: readonly ModelSelectionRef[] = [],
): number {
  const painted = paintTriangle(solid, selected, triangleIndex, SOLID_SELECTED, FACE_SELECTED);
  if (painted !== SOLID_COLOR || hovered.length === 0) return painted;
  return paintTriangle(solid, hovered, triangleIndex, SOLID_HOVER, FACE_HOVER);
}

function paintTriangle(
  solid: WorldSolidMesh,
  refs: readonly ModelSelectionRef[],
  triangleIndex: number,
  bodyColor: number,
  faceColor: number,
): number {
  if (solid.preview) return SOLID_PREVIEW;
  if (bodySelected(refs, solid.handleId)) return bodyColor;
  const groups = solid.mesh.faceGroups;
  if (groups !== undefined) {
    for (const group of groups) {
      if (triangleIndex >= group.start && triangleIndex < group.start + group.count) {
        if (faceSelected(refs, solid.handleId, group.faceId)) return faceColor;
        break;
      }
    }
  }
  return SOLID_COLOR;
}

/** Non-indexed triangle positions for a body (three vertices per triangle). */
export function solidTrianglePositions(solid: WorldSolidMesh): Float32Array {
  const { positionsMm, indices } = solid.mesh;
  const triCount = Math.floor(indices.length / 3);
  const positions = new Float32Array(triCount * 9);
  for (let t = 0; t < triCount; t += 1) {
    const dest = t * 9;
    for (let v = 0; v < 3; v += 1) {
      const index = indices[t * 3 + v];
      if (index === undefined) continue;
      positions[dest + v * 3] = positionsMm[index * 3] ?? 0;
      positions[dest + v * 3 + 1] = positionsMm[index * 3 + 1] ?? 0;
      positions[dest + v * 3 + 2] = positionsMm[index * 3 + 2] ?? 0;
    }
  }
  return positions;
}

/** Writes per-vertex highlight colors (selection over hover) into `colors` in place. */
export function fillSolidColors(
  colors: Float32Array,
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[] = [],
): void {
  const triCount = Math.floor(solid.mesh.indices.length / 3);
  const color = new Color();
  for (let t = 0; t < triCount; t += 1) {
    color.setHex(triangleColor(solid, selected, t, hovered));
    const dest = t * 9;
    for (let k = 0; k < 9; k += 3) {
      colors[dest + k] = color.r;
      colors[dest + k + 1] = color.g;
      colors[dest + k + 2] = color.b;
    }
  }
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

function coloredPositions(
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[] = [],
): {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
} {
  const positions = solidTrianglePositions(solid);
  const colors = new Float32Array(positions.length);
  fillSolidColors(colors, solid, selected, hovered);
  return { positions, colors };
}

function addSolidMesh(
  scene: Object3D,
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[] = [],
  offset: Vec3Mm | null = null,
): void {
  const { positions, colors } = coloredPositions(solid, selected, hovered);
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  const mesh = new Mesh(geom, createSolidMaterial(Boolean(solid.preview)));
  mesh.userData = { handleId: solid.handleId, featureId: solid.featureId, kind: 'body' };
  if (offset) mesh.position.set(offset.x, offset.y, offset.z);
  scene.add(mesh);
  const featureEdges = createFeatureEdges(solid.mesh.positionsMm, solid.mesh.indices);
  if (featureEdges) {
    if (offset) featureEdges.position.set(offset.x, offset.y, offset.z);
    scene.add(featureEdges);
  }
  const highlight = solidEdgeHighlighted(solid, selected, hovered);
  const edges = solid.mesh.edgePositionsMm;
  if (highlight && edges !== undefined && edges.length >= 6) {
    const edgeGeom = new BufferGeometry();
    edgeGeom.setAttribute('position', new Float32BufferAttribute(edges, 3));
    const edgeLine = new Line(edgeGeom, new LineBasicMaterial({ color: SOLID_SELECTED }));
    if (offset) edgeLine.position.set(offset.x, offset.y, offset.z);
    scene.add(edgeLine);
  }
}

/** Copy of `positions` shifted by `delta` (bounds of a body being moved). */
export function offsetBoundsPositions(positions: Float32Array, delta: Vec3Mm): Float32Array {
  const out = new Float32Array(positions.length);
  for (let i = 0; i + 2 < positions.length; i += 3) {
    out[i] = (positions[i] ?? 0) + delta.x;
    out[i + 1] = (positions[i + 1] ?? 0) + delta.y;
    out[i + 2] = (positions[i + 2] ?? 0) + delta.z;
  }
  return out;
}

/** Adds lighting and tessellated body meshes (committed or preview) to the world scene. */
export function addWorldSolids(
  scene: Object3D,
  solids: readonly WorldSolidMesh[],
  selected: readonly ModelSelectionRef[] = [],
  hovered: readonly ModelSelectionRef[] = [],
  moveOffset?: SolidMoveOffset | null,
): void {
  if (solids.length === 0) {
    return;
  }
  const positionSets = solids.map((solid) =>
    moveOffset && moveOffset.handleIds.has(solid.handleId)
      ? offsetBoundsPositions(solid.mesh.positionsMm, moveOffset.deltaMm)
      : solid.mesh.positionsMm,
  );
  addStudioRig(scene, positionSets);
  for (const solid of solids) {
    const offset =
      moveOffset && moveOffset.handleIds.has(solid.handleId) ? moveOffset.deltaMm : null;
    addSolidMesh(scene, solid, selected, hovered, offset);
  }
}
