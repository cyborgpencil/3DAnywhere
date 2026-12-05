import { describe, expect, it } from 'vitest';
import type { NodeId, SketchNode } from '@3da/core';
import {
  buildProjectEntities,
  expandPicks,
  planProjectionSync,
  projectSource,
  togglePick,
  type ProjectBody,
  type ProjectPickItem,
} from './projectEdges';
import type { FacePlane } from './types';

const XY: FacePlane = {
  originMm: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
};

/** A 20 x 10 x 5 box with its 12 edges, each one segment, edges 0..11. */
function boxBody(z0 = 0, ref = true): ProjectBody {
  const c = (x: number, y: number, z: number) => [x, y, z] as const;
  const [x1, y1, z1] = [20, 10, z0 + 5];
  const corners = [
    [c(0, 0, z0), c(x1, 0, z0)],
    [c(x1, 0, z0), c(x1, y1, z0)],
    [c(x1, y1, z0), c(0, y1, z0)],
    [c(0, y1, z0), c(0, 0, z0)],
    [c(0, 0, z1), c(x1, 0, z1)],
    [c(x1, 0, z1), c(x1, y1, z1)],
    [c(x1, y1, z1), c(0, y1, z1)],
    [c(0, y1, z1), c(0, 0, z1)],
    [c(0, 0, z0), c(0, 0, z1)],
    [c(x1, 0, z0), c(x1, 0, z1)],
    [c(x1, y1, z0), c(x1, y1, z1)],
    [c(0, y1, z0), c(0, y1, z1)],
  ];
  const flat: number[] = [];
  const edgeGroups = corners.map((pair, i) => {
    flat.push(...(pair[0] ?? []), ...(pair[1] ?? []));
    return {
      start: i * 2,
      count: 2,
      edgeId: i,
      ...(ref
        ? { ref: { featureId: 'ex1', roleA: `r${String(i)}a`, roleB: `r${String(i)}b` } }
        : {}),
    };
  });
  return {
    handleId: 'body-1',
    featureId: 'ex1',
    mesh: {
      positionsMm: new Float32Array(0),
      indices: new Uint32Array(0),
      triangleCount: 0,
      edgePositionsMm: new Float32Array(flat),
      edgeGroups,
    },
  };
}

let counter = 0;
const nextId = (): NodeId => `n${String((counter += 1))}`;

describe('Project: expand and project picks', () => {
  it('projects a whole body from above: the top and bottom rectangles weld, the 4 verticals drop out', () => {
    const picks: ProjectPickItem[] = [{ kind: 'body', handleId: 'body-1' }];
    const geom = projectSource(expandPicks(picks, [boxBody()]), XY);
    expect(geom.segments).toHaveLength(4);
    expect(geom.points).toHaveLength(4);
    expect(geom.skipped).toBe(4);
  });

  it('a single edge keeps its stable reference; a second pick of it toggles it off', () => {
    const edge: ProjectPickItem = { kind: 'edge', handleId: 'body-1', edgeId: 0 };
    const geom = projectSource(expandPicks([edge], [boxBody()]), XY);
    expect(geom.segments).toEqual([
      { a: 0, b: 1, ref: { featureId: 'ex1', roleA: 'r0a', roleB: 'r0b' } },
    ]);
    expect(togglePick(togglePick([], edge), { ...edge })).toEqual([]);
  });

  it('an edge square to the plane is skipped, not a zero-length line', () => {
    const geom = projectSource(
      expandPicks([{ kind: 'edge', handleId: 'body-1', edgeId: 8 }], [boxBody()]),
      XY,
    );
    expect(geom.segments).toHaveLength(0);
    expect(geom.skipped).toBe(1);
  });

  it('projects onto a raised plane in its own coordinates and keeps picked points that no line ends on', () => {
    const plane: FacePlane = { ...XY, originMm: { x: 5, y: 2, z: 5 } };
    const geom = projectSource(
      expandPicks(
        [
          { kind: 'edge', handleId: 'body-1', edgeId: 0 },
          { kind: 'vertex', handleId: 'body-1', pointMm: { x: 20, y: 10, z: 5 } },
          { kind: 'vertex', handleId: 'body-1', pointMm: { x: 0, y: 0, z: 0 } },
        ],
        [boxBody()],
      ),
      plane,
    );
    expect(geom.points[0]).toEqual({ x: -5, y: -2 });
    expect(geom.strayPoints).toEqual([{ x: 15, y: 8 }]);
  });
});

describe('Project: Link and Copy entities', () => {
  const geom = projectSource(expandPicks([{ kind: 'body', handleId: 'body-1' }], [boxBody()]), XY);

  it('Copy adds welded points and ordinary lines', () => {
    const out = buildProjectEntities(geom, 'copy', nextId);
    expect(out.copied).toBe(4);
    expect(out.linked).toBe(0);
    expect(out.entities.filter((e) => e.kind === 'point')).toHaveLength(4);
    expect(out.entities.some((e) => e.reference === true)).toBe(false);
  });

  it('Link adds locked reference lines with their own points and the edge reference', () => {
    const out = buildProjectEntities(geom, 'link', nextId);
    expect(out.linked).toBe(4);
    expect(out.entities.filter((e) => e.kind === 'point')).toHaveLength(8);
    const line = out.entities.find((e) => e.kind === 'line');
    expect(line).toMatchObject({ reference: true, projectedFrom: { ref: { featureId: 'ex1' } } });
  });

  it('Link falls back to ordinary lines for edges without a stable reference', () => {
    const noRefs = projectSource(
      expandPicks([{ kind: 'body', handleId: 'body-1' }], [boxBody(0, false)]),
      XY,
    );
    const out = buildProjectEntities(noRefs, 'link', nextId);
    expect(out.linked).toBe(0);
    expect(out.copied).toBe(4);
  });
});

describe('Project: linked lines follow a rebuild', () => {
  function linkedSketch(): SketchNode {
    const geom = projectSource(
      expandPicks([{ kind: 'edge', handleId: 'body-1', edgeId: 0 }], [boxBody()]),
      XY,
    );
    const built = buildProjectEntities(geom, 'link', nextId);
    return {
      id: 's1',
      kind: 'sketch',
      name: 'Sketch 1',
      planeId: 'xy',
      entities: Object.fromEntries(built.entities.map((e) => [e.id, e])),
      dimensions: {},
      constraints: {},
    } as unknown as SketchNode;
  }

  it('does nothing when the body is unchanged or not built yet', () => {
    const sketch = linkedSketch();
    expect(planProjectionSync(sketch, [boxBody()], XY)).toBeNull();
    expect(planProjectionSync(sketch, [], XY)).toBeNull();
  });

  it('moves the end points when the edge moves, keeping the ids', () => {
    const sketch = linkedSketch();
    const plan = planProjectionSync(sketch, [shifted(boxBody(), 3)], XY);
    expect(plan?.flags).toEqual([]);
    expect(plan?.moves).toHaveLength(2);
    expect(plan?.moves.map((m) => m.xMm).sort((a, b) => a - b)).toEqual([3, 23]);
  });

  it('turns the line into a fixed copy when its edge is gone, and links it again when it returns', () => {
    const sketch = linkedSketch();
    const other: ProjectBody = { ...boxBody(), mesh: { ...boxBody().mesh, edgeGroups: [] } };
    const gone = planProjectionSync(sketch, [other], XY);
    expect(gone?.flags.every((f) => f.stale)).toBe(true);
    expect(gone?.flags).toHaveLength(3);
    const staleSketch = JSON.parse(JSON.stringify(sketch)) as SketchNode;
    for (const e of Object.values(staleSketch.entities)) {
      if ((e.kind === 'line' || e.kind === 'point') && e.projectedFrom) {
        (e as { projectedFrom: { stale?: boolean } }).projectedFrom.stale = true;
      }
    }
    const back = planProjectionSync(staleSketch, [boxBody()], XY);
    expect(back?.flags.every((f) => !f.stale)).toBe(true);
  });
});

function shifted(body: ProjectBody, dx: number): ProjectBody {
  const pos = new Float32Array(body.mesh.edgePositionsMm ?? []);
  for (let i = 0; i < pos.length; i += 3) pos[i] = (pos[i] ?? 0) + dx;
  return { ...body, mesh: { ...body.mesh, edgePositionsMm: pos } };
}
