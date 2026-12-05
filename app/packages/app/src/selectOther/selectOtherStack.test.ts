import { describe, expect, it } from 'vitest';
import type { WorldSolidMesh } from '@3da/render';
import { buildSelectOtherStack } from './selectOtherStack';

const mesh = {
  positionsMm: new Float32Array([0, 0, 1, 1, 0, 1, 1, 1, 1]),
  normals: new Float32Array(9),
  indices: new Uint32Array([0, 1, 2]),
  triangleCount: 1,
  faceGroups: [{ start: 0, count: 1, faceId: 7 }],
};
const body = (handleId: string, ghost: boolean): WorldSolidMesh => ({
  handleId,
  featureId: handleId,
  mesh,
  ghost,
});
const names = {
  bodyName: (s: WorldSolidMesh) => (s.handleId === 'a' ? 'Extrude 1' : 'Extrude 2'),
  sketchName: (id: string) => `Sketch ${id}`,
};

describe('buildSelectOtherStack', () => {
  it('Part: bodies first (front to back), then ghost sketches nearest first', () => {
    const rows = buildSelectOtherStack({
      uiMode: 'part',
      solids: [body('a', false), body('b', false)],
      solidHits: [
        { kind: 'face', handleId: 'a', faceId: 7 },
        { kind: 'body', handleId: 'a' },
        { kind: 'body', handleId: 'b' },
      ],
      ghostSketchIds: ['3', '1'],
      sketchEntity: null,
      ...names,
    });
    expect(rows.map((r) => r.label)).toEqual([
      'Extrude 1 · top face',
      'Extrude 1',
      'Extrude 2',
      'Sketch 3 · sketch',
      'Sketch 1 · sketch',
    ]);
    expect(rows.map((r) => r.tag)).toEqual([undefined, undefined, undefined, 'ghost', 'ghost']);
  });

  it('Sketch: the open sketch entity first, then the ghost bodies', () => {
    const rows = buildSelectOtherStack({
      uiMode: 'sketch',
      solids: [{ ...body('a', true) }],
      solidHits: [
        { kind: 'face', handleId: 'a', faceId: 7 },
        { kind: 'body', handleId: 'a' },
      ],
      ghostSketchIds: [],
      sketchEntity: { id: 'line-1', label: 'Sketch 2 · line' },
      ...names,
    });
    expect(rows.map((r) => `${r.label}|${r.tag ?? ''}`)).toEqual([
      'Sketch 2 · line|editing',
      'Extrude 1 · top face|ghost',
      'Extrude 1|ghost',
    ]);
    expect(rows[0]?.target).toEqual({ type: 'sketch-entity', entityId: 'line-1' });
  });

  it('is empty when nothing is under the pointer', () => {
    expect(
      buildSelectOtherStack({
        uiMode: 'part',
        solids: [],
        solidHits: [],
        ghostSketchIds: [],
        sketchEntity: null,
        ...names,
      }),
    ).toEqual([]);
  });
});
