import { Group, LineSegments, Mesh, MeshBasicMaterial, type LineBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  addToolPreviewSolids,
  TOOL_PREVIEW_EDGE_OPACITY,
  TOOL_PREVIEW_EDGE_RENDER_ORDER,
  TOOL_PREVIEW_RENDER_ORDER,
  TOOL_PREVIEW_STYLE,
  toolPreviewExtent,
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

  it('positions fill mesh and edges at offsetMm without copying vertex buffers', () => {
    const group = new Group();
    addToolPreviewSolids(group, {
      meshes: [BOX_MESH],
      tone: 'add',
      offsetMm: { x: 20, y: -5, z: 3 },
    });
    expect(group.children).toHaveLength(2);
    const mesh = group.children[0] as Mesh;
    const edges = group.children[1] as LineSegments;
    expect(mesh.position).toMatchObject({ x: 20, y: -5, z: 3 });
    expect(edges.position).toMatchObject({ x: 20, y: -5, z: 3 });
    expect(mesh.geometry.getAttribute('position').array[0]).toBe(0);
  });
});

describe('toolPreviewExtent', () => {
  it('is empty without a preview and spans every mesh otherwise', () => {
    expect(toolPreviewExtent(null)).toBe('');
    expect(toolPreviewExtent({ meshes: [], tone: 'remove' })).toBe('');
    expect(toolPreviewExtent({ meshes: [BOX_MESH], tone: 'remove' })).toBe('10.0x10.0');
    const shifted = {
      ...BOX_MESH,
      positionsMm: BOX_MESH.positionsMm.map((v, i) => (i % 3 === 0 ? v + 20 : v)),
    };
    expect(toolPreviewExtent({ meshes: [BOX_MESH, shifted], tone: 'add' })).toBe('30.0x10.0');
  });
});
