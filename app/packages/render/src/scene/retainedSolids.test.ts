import { describe, expect, it, vi } from 'vitest';
import { Group, type BufferAttribute, type Mesh, type MeshStandardMaterial } from 'three';
import { createRetainedSolids, XRAY_OPACITY, type RetainedSolidsInput } from './retainedSolids';
import { GHOST_SOLID_OPACITY } from './worldLook';
import { SOLID_HOVER, SOLID_SELECTED, type WorldSolidMesh } from './worldSolids';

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

function triangleRgb(mesh: Mesh, t: number): number[] {
  const arr = mesh.geometry.getAttribute('color').array as Float32Array;
  return [arr[t * 9] ?? -1, arr[t * 9 + 1] ?? -1, arr[t * 9 + 2] ?? -1];
}

describe('createRetainedSolids', () => {
  it('builds a body once and keeps the rig first', () => {
    const { layer, rig, root } = setup();
    expect(layer.children[0]?.name).toBe('world-solids-rig');
    expect(root.children.map((c) => c.type)).toEqual(['Mesh', 'LineSegments']);
    expect(rig).toHaveBeenCalledTimes(1);
  });

  it('hover and selection recolor in place: same mesh, no geometry rebuilt or disposed', () => {
    const { solids, base, root, mesh, rig } = setup();
    const dispose = vi.spyOn(mesh.geometry, 'dispose');
    const colors = mesh.geometry.getAttribute('color') as BufferAttribute;
    const plain = triangleRgb(mesh, 0);
    const v0 = colors.version;
    const stats = solids.update({ ...base, hovered: [{ kind: 'face', handleId: 'a', faceId: 1 }] });
    expect(stats).toEqual({ created: 0, removed: 0, recolored: 1 });
    expect(root.children[0]).toBe(mesh);
    expect(mesh.geometry.getAttribute('color')).toBe(colors);
    expect(colors.version).toBeGreaterThan(v0);
    expect(triangleRgb(mesh, 0)).not.toEqual(plain);
    expect(triangleRgb(mesh, 1)).toEqual(plain);
    const hovered = triangleRgb(mesh, 0);
    solids.update({ ...base, selected: [{ kind: 'face', handleId: 'a', faceId: 1 }] });
    expect(triangleRgb(mesh, 0)).not.toEqual(hovered);
    expect(dispose).not.toHaveBeenCalled();
    expect(rig).toHaveBeenCalledTimes(1);
    expect(SOLID_HOVER).not.toBe(SOLID_SELECTED);
  });

  it('an unchanged highlight does not touch the color attribute', () => {
    const { solids, base, mesh } = setup();
    const v0 = (mesh.geometry.getAttribute('color') as BufferAttribute).version;
    expect(solids.update({ ...base, hovered: [] }).recolored).toBe(0);
    expect((mesh.geometry.getAttribute('color') as BufferAttribute).version).toBe(v0);
  });

  it('edge and vertex hover leave the body alone (their looks are marks)', () => {
    const { solids, base, root, mesh } = setup();
    const before = [...root.children];
    const v0 = (mesh.geometry.getAttribute('color') as BufferAttribute).version;
    const stats = solids.update({
      ...base,
      hovered: [
        { kind: 'edge', handleId: 'a', edgeId: 0 },
        { kind: 'vertex', handleId: 'a', vertexId: 0 },
      ],
    });
    expect(stats.recolored).toBe(0);
    expect(root.children).toEqual(before);
    expect((mesh.geometry.getAttribute('color') as BufferAttribute).version).toBe(v0);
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

  it('draws a ghost body faint, unshaded and without depth write, and rebuilds it when it flips', () => {
    const { solids, base, layer } = setup();
    const a = { ...base.solids[0], ghost: true } as WorldSolidMesh;
    const stats = solids.update({ ...base, solids: [a] });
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
    solids.update({ ...base, solids: [a], xray: true });
    expect(material.opacity).toBe(GHOST_SOLID_OPACITY);
    const back = solids.update({ ...base });
    expect(back).toEqual({ created: 1, removed: 1, recolored: 0 });
  });

  it('applies per-body material style color, roughness and capped metalness in place without rebuilding geometry', () => {
    const { solids, base, root, mesh } = setup();
    const dispose = vi.spyOn(mesh.geometry, 'dispose');
    const plain = triangleRgb(mesh, 0);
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
    expect(triangleRgb(mesh, 0)).not.toEqual(plain);
    const mat = mesh.material as MeshStandardMaterial;
    expect(mat.roughness).toBe(0.25);
    expect(mat.metalness).toBe(0.45);
    expect(dispose).not.toHaveBeenCalled();
  });
});
