import { describe, expect, it, vi } from 'vitest';
import {
  Color,
  Group,
  type BufferAttribute,
  type LineSegments,
  type Mesh,
  type MeshStandardMaterial,
} from 'three';
import { type FaceHighlightUniforms } from './faceHighlightShader';
import { createRetainedSolids, XRAY_OPACITY, type RetainedSolidsInput } from './retainedSolids';
import { GHOST_SOLID_OPACITY, MAX_MAIN_THREAD_EDGES_TRIANGLES } from './worldLook';
import { FACE_HOVER, FACE_SELECTED, SOLID_COLOR, type WorldSolidMesh } from './worldSolids';

/** A unit square made of two triangles, face 1 = triangle 0, face 2 = triangle 1. */
function square(handleId: string): WorldSolidMesh {
  return {
    handleId,
    featureId: 'f',
    mesh: {
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]),
      normals: new Float32Array(12),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      triangleCount: 2,
      faceGroups: [
        { start: 0, count: 1, faceId: 1 },
        { start: 1, count: 1, faceId: 2 },
      ],
      edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]),
    },
  };
}

function setup() {
  const layer = new Group();
  const rig = vi.fn();
  const solids = createRetainedSolids(layer, rig);
  const a = square('a');
  const base: RetainedSolidsInput = { solids: [a], selected: [], hovered: [] };
  solids.update(base);
  const root = layer.children[1] as Group;
  const mesh = root.children[0] as Mesh;
  return { layer, rig, solids, a, base, root, mesh };
}

function uniformsOf(mesh: Mesh): FaceHighlightUniforms {
  return (mesh.material as MeshStandardMaterial).userData
    .faceHighlightUniforms as FaceHighlightUniforms;
}

describe('createRetainedSolids', () => {
  it('builds an indexed body once with aFaceId and kernel edges, keeping the rig first', () => {
    const { layer, rig, root, mesh } = setup();
    expect(layer.children[0]?.name).toBe('world-solids-rig');
    expect(root.children.map((c) => c.type)).toEqual(['Mesh', 'LineSegments']);
    expect(mesh.geometry.getIndex()).not.toBeNull();
    expect(mesh.geometry.getAttribute('color')).toBeUndefined();
    expect(mesh.geometry.getAttribute('aFaceId')).toBeDefined();
    const lines = root.children[1] as LineSegments;
    expect(lines.geometry.getAttribute('position').count).toBe(2);
    expect(rig).toHaveBeenCalledTimes(1);
  });

  it('hover and selection update uniforms in place: same mesh, no geometry rebuilt or disposed', () => {
    const { solids, base, root, mesh, rig } = setup();
    const dispose = vi.spyOn(mesh.geometry, 'dispose');
    const faceIds = mesh.geometry.getAttribute('aFaceId') as BufferAttribute;
    const u = uniformsOf(mesh);
    const v0 = faceIds.version;
    expect(u.uBaseColor.value.getHex()).toBe(new Color(SOLID_COLOR).getHex());
    expect(u.uHoveredFaceId.value).toBe(-1);
    const stats = solids.update({ ...base, hovered: [{ kind: 'face', handleId: 'a', faceId: 1 }] });
    expect(stats).toEqual({ created: 0, removed: 0, recolored: 1 });
    expect(root.children[0]).toBe(mesh);
    expect(mesh.geometry.getAttribute('aFaceId')).toBe(faceIds);
    expect(faceIds.version).toBe(v0);
    expect(u.uHoveredFaceId.value).toBe(1);
    expect(u.uHoveredFaceColor.value.getHex()).toBe(new Color(FACE_HOVER).getHex());
    solids.update({ ...base, selected: [{ kind: 'face', handleId: 'a', faceId: 1 }] });
    expect(u.uSelectedFaceCount.value).toBe(1);
    expect(u.uSelectedFaces.value[0]).toBe(1);
    expect(u.uSelectedFaceColor.value.getHex()).toBe(new Color(FACE_SELECTED).getHex());
    expect(dispose).not.toHaveBeenCalled();
    expect(rig).toHaveBeenCalledTimes(1);
  });

  it('an unchanged highlight does not trigger recolored', () => {
    const { solids, base, mesh } = setup();
    const v0 = (mesh.geometry.getAttribute('aFaceId') as BufferAttribute).version;
    expect(solids.update({ ...base, hovered: [] }).recolored).toBe(0);
    expect((mesh.geometry.getAttribute('aFaceId') as BufferAttribute).version).toBe(v0);
  });

  it('edge and vertex hover leave the body alone (their looks are marks)', () => {
    const { solids, base, root, mesh } = setup();
    const before = [...root.children];
    const stats = solids.update({
      ...base,
      hovered: [
        { kind: 'edge', handleId: 'a', edgeId: 0 },
        { kind: 'vertex', handleId: 'a', vertexId: 0 },
      ],
    });
    expect(stats.recolored).toBe(0);
    expect(root.children).toEqual(before);
    expect(uniformsOf(mesh).uHoveredFaceId.value).toBe(-1);
  });

  it('X-ray makes the body see-through in place and back', () => {
    const { solids, base, mesh } = setup();
    const material = mesh.material as MeshStandardMaterial;
    solids.update({ ...base, xray: true });
    expect(mesh.material).toBe(material);
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBe(XRAY_OPACITY);
    expect(material.depthWrite).toBe(false);
    solids.update({ ...base, xray: false });
    expect(material.opacity).toBe(1);
    expect(material.depthWrite).toBe(true);
  });

  it('keeps stationary body at origin and only rebuilds rig when bodies change', () => {
    const { root, rig } = setup();
    expect(root.position.x).toBe(0);
    expect(root.position.y).toBe(0);
    expect(root.position.z).toBe(0);
    expect(rig).toHaveBeenCalledTimes(1);
  });

  it('a new tessellation replaces the body and disposes the old geometry', () => {
    const { solids, base, mesh, layer, a } = setup();
    const dispose = vi.spyOn(mesh.geometry, 'dispose');
    const stats = solids.update({ ...base, solids: [{ ...a, mesh: { ...a.mesh } }] });
    expect(stats).toEqual({ created: 1, removed: 1, recolored: 0 });
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(layer.children).toHaveLength(2);
  });

  it('removes and disposes bodies that are gone, and keeps body order', () => {
    const { solids, base, layer, mesh } = setup();
    const b = square('b');
    solids.update({ ...base, solids: [b, ...base.solids] });
    const names = layer.children
      .slice(1)
      .map((g) => (g.children[0] as Mesh).userData.handleId as string);
    expect(names).toEqual(['b', 'a']);
    const dispose = vi.spyOn(mesh.geometry, 'dispose');
    solids.update({ ...base, solids: [b] });
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(layer.children).toHaveLength(2);
    solids.dispose();
    expect(layer.children).toHaveLength(0);
  });

  it('draws a ghost body faint, unshaded and without depth write, and restores opaque style on exit', () => {
    const { solids, base, layer } = setup();
    const first = base.solids[0];
    if (!first) throw new Error('missing base solid');
    const styledBase: RetainedSolidsInput = {
      ...base,
      solids: [
        {
          ...first,
          style: { colorHex: '#4B8AD9', preset: 'pla-teal', roughness: 0.3, metalness: 0.2 },
        },
      ],
    };
    const styledFirst = styledBase.solids[0];
    if (!styledFirst) throw new Error('missing styled solid');
    solids.update(styledBase);
    const a: WorldSolidMesh = { ...styledFirst, ghost: true };
    const stats = solids.update({ ...styledBase, solids: [a] });
    expect(stats).toEqual({ created: 1, removed: 1, recolored: 0 });
    const mesh = (layer.children[1] as Group).children[0] as Mesh;
    const material = mesh.material as {
      opacity: number;
      transparent: boolean;
      depthWrite: boolean;
    };
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBe(GHOST_SOLID_OPACITY);
    expect(material.depthWrite).toBe(false);
    // X-ray never changes a ghost's look.
    solids.update({ ...styledBase, solids: [a], xray: true });
    expect(material.opacity).toBe(GHOST_SOLID_OPACITY);
    const back = solids.update({ ...styledBase, xray: false });
    expect(back).toEqual({ created: 1, removed: 1, recolored: 0 });
    const restoredMesh = (layer.children[1] as Group).children[0] as Mesh;
    const restoredMat = restoredMesh.material as MeshStandardMaterial;
    expect(restoredMat.transparent).toBe(false);
    expect(restoredMat.opacity).toBe(1);
    expect(restoredMat.depthWrite).toBe(true);
    expect(restoredMat.roughness).toBe(0.3);
    expect(uniformsOf(restoredMesh).uBaseColor.value.getHex()).toBe(new Color(0x4b8ad9).getHex());
  });

  it('applies per-body material style color, roughness and capped metalness in place without rebuilding geometry', () => {
    const { solids, base, root, mesh } = setup();
    const dispose = vi.spyOn(mesh.geometry, 'dispose');
    const first = base.solids[0];
    if (!first) throw new Error('missing base solid');
    const stats = solids.update({
      ...base,
      solids: [
        {
          ...first,
          style: { colorHex: '#D94B4B', preset: 'pla-red', roughness: 0.25, metalness: 1.0 },
        },
      ],
    });
    expect(stats).toEqual({ created: 0, removed: 0, recolored: 1 });
    expect(root.children[0]).toBe(mesh);
    expect(uniformsOf(mesh).uBaseColor.value.getHex()).toBe(new Color(0xd94b4b).getHex());
    const mat = mesh.material as MeshStandardMaterial;
    expect(mat.roughness).toBe(0.25);
    expect(mat.metalness).toBe(0.45);
    expect(dispose).not.toHaveBeenCalled();
  });

  it('retains a body across new wrapper objects with equal meshVersion and rebuilds when meshVersion changes', () => {
    const { solids, base, a, mesh } = setup();
    const dispose = vi.spyOn(mesh.geometry, 'dispose');
    const versionedA: WorldSolidMesh = { ...a, mesh: { ...a.mesh, meshVersion: 'v1' } };
    expect(solids.update({ ...base, solids: [versionedA] })).toEqual({
      created: 1,
      removed: 1,
      recolored: 0,
    });
    expect(
      solids.update({ ...base, solids: [{ ...versionedA, mesh: { ...versionedA.mesh } }] }),
    ).toEqual({
      created: 0,
      removed: 0,
      recolored: 0,
    });
    expect(
      solids.update({
        ...base,
        solids: [{ ...versionedA, mesh: { ...versionedA.mesh, meshVersion: 'v2' } }],
      }),
    ).toEqual({
      created: 1,
      removed: 1,
      recolored: 0,
    });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('binds pre-split vertexFaceIds directly and skips main-thread EdgesGeometry above the triangle limit', () => {
    const triCount = MAX_MAIN_THREAD_EDGES_TRIANGLES + 50;
    const positionsMm = new Float32Array((triCount + 2) * 3);
    const normals = new Float32Array(positionsMm.length);
    for (let i = 2; i < normals.length; i += 3) normals[i] = 1;
    const indices = new Uint32Array(triCount * 3);
    for (let t = 0; t < triCount; t += 1) {
      indices[t * 3] = 0;
      indices[t * 3 + 1] = t + 1;
      indices[t * 3 + 2] = t + 2;
    }
    const vertexFaceIds = new Float32Array(triCount + 2).fill(4);
    const layer = new Group();
    const solids = createRetainedSolids(layer, vi.fn());
    solids.update({
      solids: [
        {
          handleId: 'big-edgeless',
          featureId: 'f',
          mesh: { positionsMm, normals, indices, triangleCount: triCount, vertexFaceIds },
        },
      ],
      selected: [],
      hovered: [],
    });
    const bigRoot = layer.children[1] as Group;
    expect(bigRoot.children).toHaveLength(1);
    const bigMesh = bigRoot.children[0] as Mesh;
    expect((bigMesh.geometry.getAttribute('aFaceId') as BufferAttribute).array).toBe(vertexFaceIds);

    solids.update({
      solids: [
        {
          handleId: 'big-with-edges',
          featureId: 'f',
          mesh: {
            positionsMm,
            normals,
            indices,
            triangleCount: triCount,
            vertexFaceIds,
            edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]),
          },
        },
      ],
      selected: [],
      hovered: [],
    });
    const edgedRoot = layer.children[1] as Group;
    expect(edgedRoot.children.map((c) => c.type)).toEqual(['Mesh', 'LineSegments']);
    solids.dispose();
  });
});
