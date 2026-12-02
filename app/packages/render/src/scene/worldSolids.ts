import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Line,
  LineBasicMaterial,
  Mesh,
} from 'three';
import type { Scene } from 'three';
import type { Vec3Mm } from '@3da/core';
import { addStudioRig, createFeatureEdges, createSolidMaterial } from './worldLook';

export type SolidMoveOffset = {
  readonly handleIds: ReadonlySet<string>;
  readonly deltaMm: Vec3Mm;
};

export const SOLID_COLOR = 0xc8ced4;
export const SOLID_PREVIEW = 0x1fd1c1;
export const SOLID_SELECTED = 0x1fd1c1;
export const SOLID_HOVER = 0x3d9c9e;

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
};

export type ModelSelectionRef = {
  readonly kind: 'body' | 'face' | 'edge';
  readonly handleId: string;
  readonly faceId?: number | undefined;
  readonly edgeId?: number | undefined;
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
  const painted = paintTriangle(solid, selected, triangleIndex, SOLID_SELECTED);
  if (painted !== SOLID_COLOR || hovered.length === 0) return painted;
  return paintTriangle(solid, hovered, triangleIndex, SOLID_HOVER);
}

function paintTriangle(
  solid: WorldSolidMesh,
  refs: readonly ModelSelectionRef[],
  triangleIndex: number,
  hitColor: number,
): number {
  if (solid.preview) return SOLID_PREVIEW;
  if (bodySelected(refs, solid.handleId)) return hitColor;
  const groups = solid.mesh.faceGroups;
  if (groups !== undefined) {
    for (const group of groups) {
      if (triangleIndex >= group.start && triangleIndex < group.start + group.count) {
        if (faceSelected(refs, solid.handleId, group.faceId)) return hitColor;
        break;
      }
    }
  }
  return SOLID_COLOR;
}

function coloredPositions(
  solid: WorldSolidMesh,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[] = [],
): {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
} {
  const { positionsMm, indices } = solid.mesh;
  const triCount = Math.floor(indices.length / 3);
  const positions = new Float32Array(triCount * 9);
  const colors = new Float32Array(triCount * 9);
  const color = new Color();
  for (let t = 0; t < triCount; t += 1) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    if (ia === undefined || ib === undefined || ic === undefined) {
      continue;
    }
    color.setHex(triangleColor(solid, selected, t, hovered));
    const dest = t * 9;
    positions[dest] = positionsMm[ia * 3] ?? 0;
    positions[dest + 1] = positionsMm[ia * 3 + 1] ?? 0;
    positions[dest + 2] = positionsMm[ia * 3 + 2] ?? 0;
    positions[dest + 3] = positionsMm[ib * 3] ?? 0;
    positions[dest + 4] = positionsMm[ib * 3 + 1] ?? 0;
    positions[dest + 5] = positionsMm[ib * 3 + 2] ?? 0;
    positions[dest + 6] = positionsMm[ic * 3] ?? 0;
    positions[dest + 7] = positionsMm[ic * 3 + 1] ?? 0;
    positions[dest + 8] = positionsMm[ic * 3 + 2] ?? 0;
    for (let k = 0; k < 9; k += 3) {
      colors[dest + k] = color.r;
      colors[dest + k + 1] = color.g;
      colors[dest + k + 2] = color.b;
    }
  }
  return { positions, colors };
}

function addSolidMesh(
  scene: Scene,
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
  const highlight =
    selected.some((s) => s.handleId === solid.handleId && s.kind === 'edge') ||
    hovered.some((s) => s.handleId === solid.handleId && s.kind === 'edge');
  const edges = solid.mesh.edgePositionsMm;
  if (highlight && edges !== undefined && edges.length >= 6) {
    const edgeGeom = new BufferGeometry();
    edgeGeom.setAttribute('position', new Float32BufferAttribute(edges, 3));
    const edgeLine = new Line(edgeGeom, new LineBasicMaterial({ color: SOLID_SELECTED }));
    if (offset) edgeLine.position.set(offset.x, offset.y, offset.z);
    scene.add(edgeLine);
  }
}

function offsetBoundsPositions(positions: Float32Array, delta: Vec3Mm): Float32Array {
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
  scene: Scene,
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
