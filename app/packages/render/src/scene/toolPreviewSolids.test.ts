import {
  Group,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type LineBasicMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { transformPointEulerDeg } from '@3da/core';
import {
  addToolPreviewSolids,
  TOOL_PREVIEW_CUT_EDGE_OPACITY,
  TOOL_PREVIEW_CUT_EDGE_RENDER_ORDER,
  TOOL_PREVIEW_CUT_OVERLAY_STYLE,
  TOOL_PREVIEW_CUT_RENDER_ORDER,
  TOOL_PREVIEW_EDGE_OPACITY,
  TOOL_PREVIEW_EDGE_RENDER_ORDER,
  TOOL_PREVIEW_RENDER_ORDER,
  TOOL_PREVIEW_STYLE,
  toolPreviewExtent,
} from './toolPreviewSolids';
import { MAX_MAIN_THREAD_EDGES_TRIANGLES } from './worldLook';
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

  it('applies multi-axis rotationDeg around pivotMm before offsetMm matching @3da/core XYZ->ZYX order', () => {
    const group = new Group();
    const pivotMm = { x: 5, y: 5, z: 5 };
    const rotationDeg = { x: 25, y: -40, z: 65 };
    const offsetMm = { x: 12, y: -8, z: 4 };
    addToolPreviewSolids(group, {
      meshes: [BOX_MESH],
      tone: 'add',
      pivotMm,
      rotationDeg,
      offsetMm,
    });
    expect(group.children).toHaveLength(1);
    const outer = group.children[0] as Group;
    const inner = outer.children[0] as Group;
    const fill = inner.children[0] as Mesh;
    fill.updateWorldMatrix(true, false);
    const pt = new Vector3(10, 0, 10).applyMatrix4(fill.matrixWorld);
    const expected = transformPointEulerDeg({ x: 10, y: 0, z: 10 }, pivotMm, rotationDeg, offsetMm);
    expect(pt.x).toBeCloseTo(expected.x, 4);
    expect(pt.y).toBeCloseTo(expected.y, 4);
    expect(pt.z).toBeCloseTo(expected.z, 4);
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

  it('prefers worker edgePositionsMm and skips EdgesGeometry for huge edge-less previews', () => {
    const groupWithKernelEdges = new Group();
    addToolPreviewSolids(groupWithKernelEdges, {
      meshes: [{ ...BOX_MESH, edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]) }],
      tone: 'add',
    });
    expect(groupWithKernelEdges.children).toHaveLength(2);
    const edges = groupWithKernelEdges.children[1] as LineSegments;
    expect(edges.geometry.getAttribute('position').count).toBe(2);

    const triCount = MAX_MAIN_THREAD_EDGES_TRIANGLES + 50;
    const indices = new Uint32Array(triCount * 3);
    for (let t = 0; t < triCount; t += 1) {
      indices[t * 3] = 0;
      indices[t * 3 + 1] = 1;
      indices[t * 3 + 2] = 2;
    }
    const groupBig = new Group();
    addToolPreviewSolids(groupBig, {
      meshes: [
        {
          positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
          normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
          indices,
          triangleCount: triCount,
        },
      ],
      tone: 'add',
    });
    expect(groupBig.children).toHaveLength(1);
    expect(groupBig.children[0]).toBeInstanceOf(Mesh);
  });

  it('draws subtractive cutMeshes in translucent coral overlay and falls back for extent', () => {
    const group = new Group();
    addToolPreviewSolids(group, {
      meshes: [BOX_MESH],
      cutMeshes: [BOX_MESH],
      tone: 'add',
    });
    expect(group.children).toHaveLength(4);
    const cutFill = group.children[2] as Mesh;
    const cutEdges = group.children[3] as LineSegments;
    expect(cutFill.renderOrder).toBe(TOOL_PREVIEW_CUT_RENDER_ORDER);
    expect(cutEdges.renderOrder).toBe(TOOL_PREVIEW_CUT_EDGE_RENDER_ORDER);
    expect(cutFill.userData).toEqual({ kind: 'tool-preview', pickable: false });
    expect(cutEdges.userData).toEqual({ kind: 'tool-preview', pickable: false });
    const cutMat = cutFill.material as MeshBasicMaterial;
    const cutEdgeMat = cutEdges.material as LineBasicMaterial;
    expect(cutMat.color.getHex()).toBe(TOOL_PREVIEW_CUT_OVERLAY_STYLE.color);
    expect(cutMat.opacity).toBe(TOOL_PREVIEW_CUT_OVERLAY_STYLE.opacity);
    expect(cutEdgeMat.color.getHex()).toBe(TOOL_PREVIEW_CUT_OVERLAY_STYLE.color);
    expect(cutEdgeMat.opacity).toBe(TOOL_PREVIEW_CUT_EDGE_OPACITY);

    expect(toolPreviewExtent({ meshes: [], cutMeshes: [BOX_MESH], tone: 'add' })).toBe('10.0x10.0');
  });
});
