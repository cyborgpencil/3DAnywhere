import { describe, expect, it } from 'vitest';
import type { Vec2Mm } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { XY_PLANE_FRAME } from '../../../features/view-cube/src/index';
import {
  buildGhostFlatOutlines,
  computeGhostFlatSvgTransform,
  ghostFlatMemoKey,
  MAX_GHOST_FLAT_SEGMENTS,
  projectEdgesToFlatOutline,
  type GhostFlatBodyOutline,
} from './ghostFlatOutline';
import { ghostFlatBodyOutlines } from './modeViewScene';

function boxEdgePositionsMm(w: number, d: number, h: number): Float32Array {
  const segs: number[] = [
    // bottom face (z = 0)
    0,
    0,
    0,
    w,
    0,
    0,
    w,
    0,
    0,
    w,
    d,
    0,
    w,
    d,
    0,
    0,
    d,
    0,
    0,
    d,
    0,
    0,
    0,
    0,
    // top face (z = h)
    0,
    0,
    h,
    w,
    0,
    h,
    w,
    0,
    h,
    w,
    d,
    h,
    w,
    d,
    h,
    0,
    d,
    h,
    0,
    d,
    h,
    0,
    0,
    h,
    // verticals
    0,
    0,
    0,
    0,
    0,
    h,
    w,
    0,
    0,
    w,
    0,
    h,
    w,
    d,
    0,
    w,
    d,
    h,
    0,
    d,
    0,
    0,
    d,
    h,
  ];
  return new Float32Array(segs);
}

function makeSolid(
  bodyId: string,
  edgePositionsMm?: Float32Array,
  extra?: Partial<WorldSolidMesh>,
): WorldSolidMesh {
  return {
    handleId: `h-${bodyId}`,
    featureId: 'ex-1',
    bodyId,
    mesh: {
      positionsMm: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
      edgePositionsMm,
    },
    ...extra,
  };
}

describe('ghostFlatOutline', () => {
  it('projects 3D box edges onto XY, skips vertical edges, welds top/bottom duplicates, and closes loop', () => {
    const res = projectEdgesToFlatOutline(boxEdgePositionsMm(30, 20, 10), XY_PLANE_FRAME);
    expect(res.segmentCount).toBe(4);
    expect(res.truncated).toBe(false);
    expect(res.pathD).toContain('Z');
    expect(res.pathD).toContain('30');
    expect(res.pathD).toContain('20');
  });

  it('welds reversed duplicate edges and emits stray open segments without closing false polygons', () => {
    const segs = new Float32Array([
      0,
      0,
      0,
      10,
      0,
      0,
      10,
      0,
      0,
      0,
      0,
      0, // reversed duplicate
      10,
      0,
      0,
      20,
      5,
      0,
    ]);
    const res = projectEdgesToFlatOutline(segs, XY_PLANE_FRAME);
    expect(res.segmentCount).toBe(2);
    expect(res.pathD).not.toContain('Z');
  });

  it('memoises by body mesh buffer version and sketch plane across calls', () => {
    const bufA = boxEdgePositionsMm(30, 20, 10);
    const bufB = boxEdgePositionsMm(40, 20, 10);
    const xzPlane = {
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: -1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 0, z: -1 },
    };

    const k1 = ghostFlatMemoKey('body-1', bufA, XY_PLANE_FRAME);
    const k2 = ghostFlatMemoKey('body-1', bufA, XY_PLANE_FRAME);
    const k3 = ghostFlatMemoKey('body-1', bufB, XY_PLANE_FRAME);
    const k4 = ghostFlatMemoKey('body-1', bufA, xzPlane);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
    expect(k1).not.toBe(k4);

    const cache = new Map<string, GhostFlatBodyOutline>();
    const solid = makeSolid('body-1', bufA, { ghost: true });
    const first = buildGhostFlatOutlines([solid], XY_PLANE_FRAME, cache);
    const second = buildGhostFlatOutlines([solid], XY_PLANE_FRAME, cache);
    expect(first).toHaveLength(1);
    expect(second[0]).toBe(first[0]);
  });

  it('omits empty bodies and meshes without edgePositionsMm (imported meshes)', () => {
    const emptyBuf = new Float32Array(0);
    const solids = [
      makeSolid('imported-stl', undefined, { ghost: true }),
      makeSolid('empty-body', emptyBuf, { ghost: true }),
      makeSolid('solid-1', boxEdgePositionsMm(10, 10, 5), { ghost: true }),
    ];
    const out = buildGhostFlatOutlines(solids, XY_PLANE_FRAME);
    expect(out.map((b) => b.bodyId)).toEqual(['solid-1']);
  });

  it('caps paths at 20,000 segments', () => {
    const count = MAX_GHOST_FLAT_SEGMENTS + 25;
    const huge = new Float32Array(count * 6);
    for (let i = 0; i < count; i += 1) {
      const base = i * 6;
      huge[base] = i;
      huge[base + 1] = 0;
      huge[base + 2] = 0;
      huge[base + 3] = i;
      huge[base + 4] = 5;
      huge[base + 5] = 0;
    }
    const res = projectEdgesToFlatOutline(huge, XY_PLANE_FRAME);
    expect(res.segmentCount).toBe(MAX_GHOST_FLAT_SEGMENTS);
    expect(res.truncated).toBe(true);
  });

  it('builds an exact SVG transform matrix matching toScreen across zoom and pan', () => {
    const toScreen = (pt: Vec2Mm) => ({ x: 640 + 40 + pt.x * 8, y: 360 - 20 - pt.y * 8 });
    const matrix = computeGhostFlatSvgTransform(toScreen);
    expect(matrix).toBe('matrix(8 0 0 -8 680 340)');
  });

  it('includes visible non-preview solids in sketch modeView and returns empty in part', () => {
    const solids = [
      makeSolid('body-shown', boxEdgePositionsMm(30, 20, 10)),
      makeSolid('body-other', boxEdgePositionsMm(10, 10, 10)),
      makeSolid('body-preview', boxEdgePositionsMm(5, 5, 5), { preview: true }),
    ];
    expect(
      ghostFlatBodyOutlines(
        solids,
        { mode: 'part', shown: new Set(['body-shown']) },
        XY_PLANE_FRAME,
      ),
    ).toEqual([]);

    const out = ghostFlatBodyOutlines(solids, { mode: 'sketch', shown: new Set() }, XY_PLANE_FRAME);
    expect(out.map((b) => b.bodyId)).toEqual(['body-shown', 'body-other']);
    const paramSolid = {
      ...makeSolid('param-1', boxEdgePositionsMm(10, 10, 5), { ghost: true }),
      bodyId: undefined,
    };
    const paramOut = buildGhostFlatOutlines([paramSolid], XY_PLANE_FRAME);
    expect(paramOut.map((b) => b.bodyId)).toEqual(['h-param-1']);
  });
});
