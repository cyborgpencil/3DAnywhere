import { Group, LineSegments, Mesh, MeshBasicMaterial, type LineBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  addToolPreviewSolids,
  TOOL_PREVIEW_EDGE_OPACITY,
  TOOL_PREVIEW_EDGE_RENDER_ORDER,
  TOOL_PREVIEW_RENDER_ORDER,
  TOOL_PREVIEW_STYLE,
} from './toolPreviewSolids';
import type { WorldSolidMeshData } from './worldSolids';

const BOX_MESH: WorldSolidMeshData = {
  positionsMm: new Float32Array([
    0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10,
  ]),
  normals: new Float32Array(24),
  indices: new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]),
  triangleCount: 12,
};

describe('addToolPreviewSolids', () => {
  it('adds nothing when spec is null or meshes are empty', () => {
    const group = new Group();
    addToolPreviewSolids(group, null);
    addToolPreviewSolids(group, { meshes: [], tone: 'add' });
    expect(group.children).toHaveLength(0);
  });

  it('draws translucent unlit turquoise mesh and feature edges for add tone', () => {
    const group = new Group();
    addToolPreviewSolids(group, { meshes: [BOX_MESH], tone: 'add' });
    expect(group.children).toHaveLength(2);
    const mesh = group.children[0] as Mesh;
    const edges = group.children[1] as LineSegments;
    expect(mesh).toBeInstanceOf(Mesh);
    expect(edges).toBeInstanceOf(LineSegments);
    expect(mesh.renderOrder).toBe(TOOL_PREVIEW_RENDER_ORDER);
    expect(edges.renderOrder).toBe(TOOL_PREVIEW_EDGE_RENDER_ORDER);
    expect(mesh.userData).toEqual({ kind: 'tool-preview', pickable: false });
    expect(edges.userData).toEqual({ kind: 'tool-preview', pickable: false });
    const mat = mesh.material as MeshBasicMaterial;
    expect(mat).toBeInstanceOf(MeshBasicMaterial);
    expect(mat.color.getHex()).toBe(TOOL_PREVIEW_STYLE.add.color);
    expect(mat.opacity).toBe(TOOL_PREVIEW_STYLE.add.opacity);
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    const edgeMat = edges.material as LineBasicMaterial;
    expect(edgeMat.color.getHex()).toBe(TOOL_PREVIEW_STYLE.add.color);
    expect(edgeMat.opacity).toBe(TOOL_PREVIEW_EDGE_OPACITY);
  });

  it('draws translucent unlit red mesh and feature edges for remove tone', () => {
    const group = new Group();
    addToolPreviewSolids(group, { meshes: [BOX_MESH], tone: 'remove' });
    expect(group.children).toHaveLength(2);
    const mesh = group.children[0] as Mesh;
    const edges = group.children[1] as LineSegments;
    const mat = mesh.material as MeshBasicMaterial;
    const edgeMat = edges.material as LineBasicMaterial;
    expect(mat.color.getHex()).toBe(TOOL_PREVIEW_STYLE.remove.color);
    expect(mat.opacity).toBe(TOOL_PREVIEW_STYLE.remove.opacity);
    expect(edgeMat.color.getHex()).toBe(TOOL_PREVIEW_STYLE.remove.color);
    expect(edgeMat.opacity).toBe(TOOL_PREVIEW_EDGE_OPACITY);
  });
});
