import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import { build3DSketchLinework } from './worldRender3d';

describe('build3DSketchLinework', () => {
  it('emits 3D lines, arcs, splines, and dashed Z drop-lines for off-plane points', () => {
    const sketch: SketchNode = {
      id: 'sk3d',
      kind: 'sketch',
      name: '3D Sketch 1',
      parentId: 'cmp1',
      visible: true,
      locked: false,
      planeId: 'pl-xy',
      space: '3d',
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, zMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 20, yMm: 0, zMm: 30, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 30, yMm: 10, zMm: 45, construction: false },
        p4: { id: 'p4', kind: 'point', xMm: 40, yMm: 20, zMm: 30, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        a1: {
          id: 'a1',
          kind: 'arc',
          startPointId: 'p2',
          midPointId: 'p3',
          endPointId: 'p4',
          construction: false,
        },
      },
      dimensions: {},
      constraints: {},
    };
    const rendered = build3DSketchLinework(sketch, { selectedIds: ['l1'] });
    expect(rendered.points.length).toBe(4);
    expect(rendered.polylines.length).toBe(1);
    // 1 geometry line + 3 drop lines (p2, p3, p4 have |z| > 0.1)
    expect(rendered.lines.length).toBe(4);
    expect(rendered.lines.filter((l) => l.dashed).length).toBe(3);
  });
});
