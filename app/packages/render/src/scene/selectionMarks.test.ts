import { describe, expect, it } from 'vitest';
import { Group, Points, type ShaderMaterial } from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import {
  buildSelectionMarks,
  DOT_STYLES,
  LINE_STYLES,
  resizeSelectionMarks,
  type SelectionMarksInput,
} from './selectionMarks';
import { bodySelectionMarks, faceOutline, marksEmpty } from './selectionMarksData';
import type { WorldSolidMesh } from './worldSolids';

/** A unit square face (two triangles, shared indices) with its four edges as segment pairs. */
const square: WorldSolidMesh = {
  handleId: 'a',
  featureId: 'f1',
  mesh: {
    positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]),
    normals: new Float32Array(12),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    triangleCount: 2,
    faceGroups: [{ start: 0, count: 2, faceId: 0 }],
    edgePositionsMm: new Float32Array([
      0, 0, 0, 10, 0, 0, 10, 0, 0, 10, 10, 0, 10, 10, 0, 0, 10, 0, 0, 10, 0, 0, 0, 0,
    ]),
    edgeGroups: [
      { start: 0, count: 2, edgeId: 0 },
      { start: 2, count: 2, edgeId: 1 },
      { start: 4, count: 2, edgeId: 2 },
      { start: 6, count: 2, edgeId: 3 },
    ],
  },
};

const base: SelectionMarksInput = {
  solids: [square],
  selected: [],
  hovered: [],
  mode: 'body',
  xray: false,
  viewport: { width: 1280, height: 720 },
  pixelRatio: 1,
  moveOffset: null,
};

describe('bodySelectionMarks', () => {
  it('draws nothing in Body mode with nothing picked', () => {
    expect(marksEmpty(bodySelectionMarks(square, 'body', [], []))).toBe(true);
  });

  it('shows every B-rep vertex as a dot in Vertex mode', () => {
    expect(bodySelectionMarks(square, 'vertex', [], []).vertexDots).toHaveLength(4 * 3);
  });

  it('places selected and hovered vertices at their B-rep points', () => {
    const m = bodySelectionMarks(
      square,
      'vertex',
      [{ kind: 'vertex', handleId: 'a', vertexId: 1 }],
      [{ kind: 'vertex', handleId: 'a', vertexId: 2 }],
    );
    expect([...m.selectedVertices]).toEqual([10, 0, 0]);
    expect([...m.hoveredVertices]).toEqual([10, 10, 0]);
  });

  it('draws only the picked edge, with its two end points', () => {
    const m = bodySelectionMarks(square, 'edge', [{ kind: 'edge', handleId: 'a', edgeId: 1 }], []);
    expect([...m.selectedEdges]).toEqual([10, 0, 0, 10, 10, 0]);
    expect([...m.selectedEdgeEnds]).toEqual([10, 0, 0, 10, 10, 0]);
    expect(m.hoveredEdges).toHaveLength(0);
  });

  it('does not draw a hover mark over an already selected edge or face', () => {
    const edge = { kind: 'edge', handleId: 'a', edgeId: 1 } as const;
    const face = { kind: 'face', handleId: 'a', faceId: 0 } as const;
    const m = bodySelectionMarks(square, 'face', [edge, face], [edge, face]);
    expect(m.hoveredEdges).toHaveLength(0);
    expect(m.hoveredFaceOutline).toHaveLength(0);
  });

  it('ignores refs for other bodies', () => {
    const m = bodySelectionMarks(square, 'face', [{ kind: 'face', handleId: 'b', faceId: 0 }], []);
    expect(marksEmpty(m)).toBe(true);
  });
});

describe('faceOutline', () => {
  it('keeps the four boundary sides and drops the shared diagonal', () => {
    const outline = faceOutline(square, [0]);
    expect(outline).toHaveLength(4 * 2 * 3);
    const segs: string[] = [];
    for (let i = 0; i < outline.length; i += 6) {
      segs.push([...outline.slice(i, i + 6)].join(','));
    }
    expect(segs).not.toContain('0,0,0,10,10,0');
    expect(segs).not.toContain('10,10,0,0,0,0');
  });
});

describe('buildSelectionMarks', () => {
  it('builds dots for each vertex look (halo under the hovered dot)', () => {
    const group = new Group();
    buildSelectionMarks(group, {
      ...base,
      mode: 'vertex',
      selected: [{ kind: 'vertex', handleId: 'a', vertexId: 0 }],
      hovered: [{ kind: 'vertex', handleId: 'a', vertexId: 2 }],
    });
    const dots = group.children[0]?.children.filter((c): c is Points => c instanceof Points);
    const radii = dots?.map((d) => Number((d.material as ShaderMaterial).uniforms.uRadius?.value));
    expect(radii).toEqual([
      DOT_STYLES.vertex.radius,
      DOT_STYLES.vertexHalo.radius,
      DOT_STYLES.vertexHovered.radius,
      DOT_STYLES.vertexSelected.radius,
    ]);
  });

  it('builds fat lines at the designed widths and scales dots by pixel ratio', () => {
    const group = new Group();
    buildSelectionMarks(group, {
      ...base,
      mode: 'face',
      pixelRatio: 2,
      selected: [{ kind: 'edge', handleId: 'a', edgeId: 0 }],
      hovered: [{ kind: 'face', handleId: 'a', faceId: 0 }],
    });
    const body = group.children[0];
    const lines = body?.children.filter((c): c is LineSegments2 => c instanceof LineSegments2);
    expect(lines?.map((l) => l.material.linewidth)).toEqual([
      LINE_STYLES.faceHovered.width,
      LINE_STYLES.edgeSelected.width,
    ]);
    const ends = body?.children.find((c): c is Points => c instanceof Points);
    expect((ends?.material as ShaderMaterial).uniforms.uRadius?.value).toBe(
      DOT_STYLES.edgeEnd.radius * 2,
    );
    resizeSelectionMarks(group, { width: 640, height: 360 });
    expect(lines?.[0]?.material.resolution.x).toBe(640);
  });

  it('follows a Move offset and turns depth testing off in X-ray', () => {
    const group = new Group();
    buildSelectionMarks(group, {
      ...base,
      xray: true,
      selected: [{ kind: 'edge', handleId: 'a', edgeId: 0 }],
      moveOffset: { handleIds: new Set(['a']), deltaMm: { x: 3, y: 0, z: 0 } },
    });
    const body = group.children[0];
    expect(body?.position.x).toBe(3);
    const line = body?.children[0] as LineSegments2;
    expect(line.material.depthTest).toBe(false);
  });

  it('adds nothing for a body with nothing to show', () => {
    const group = new Group();
    buildSelectionMarks(group, base);
    expect(group.children).toHaveLength(0);
  });
});
