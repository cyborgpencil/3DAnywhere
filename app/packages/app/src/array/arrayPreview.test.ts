import { describe, expect, it } from 'vitest';
import {
  createDocument,
  createSketchCommand,
  addSketchEntityCommand,
  findBasePlaneId,
  createDocumentStore,
  type SketchNode,
} from '@3da/core';
import { buildArrayPreviewPolylines } from './arrayPreview';

function sketchWithLine(): { sketch: SketchNode; lineId: string } {
  const store = createDocumentStore(createDocument());
  const doc = store.getDocument();
  const planeId = findBasePlaneId(doc, 'XY') ?? '';
  store.dispatch(createSketchCommand({ id: 'sk', planeId }));
  store.dispatch(
    addSketchEntityCommand('sk', { id: 'p1', kind: 'point', construction: false, xMm: 0, yMm: 0 }),
  );
  store.dispatch(
    addSketchEntityCommand('sk', { id: 'p2', kind: 'point', construction: false, xMm: 10, yMm: 0 }),
  );
  store.dispatch(
    addSketchEntityCommand('sk', {
      id: 'l1',
      kind: 'line',
      construction: false,
      startPointId: 'p1',
      endPointId: 'p2',
    }),
  );
  const sketch = store.getDocument().nodes['sk'];
  if (sketch?.kind !== 'sketch') throw new Error('missing sketch');
  return { sketch, lineId: 'l1' };
}

describe('buildArrayPreviewPolylines', () => {
  it('translates each selected outline by each offset', () => {
    const { sketch, lineId } = sketchWithLine();
    const lines = buildArrayPreviewPolylines(
      sketch,
      [lineId],
      [
        { x: 0, y: 5 },
        { x: 0, y: 10 },
      ],
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual([
      { x: 0, y: 5 },
      { x: 10, y: 5 },
    ]);
    expect(lines[1]?.[1]).toEqual({ x: 10, y: 10 });
  });

  it('skips nodes and unknown ids and handles no sketch', () => {
    const { sketch } = sketchWithLine();
    expect(buildArrayPreviewPolylines(sketch, ['p1', 'nope'], [{ x: 1, y: 1 }])).toEqual([]);
    expect(buildArrayPreviewPolylines(null, ['l1'], [{ x: 1, y: 1 }])).toEqual([]);
  });
});
