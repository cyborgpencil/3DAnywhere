import {
  createDocument,
  createDocumentStore,
  createSketchCommand,
  getSketchLayers,
  getSketchNode,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { applyPhotoTraceToDocument, buildPhotoTraceSvg } from './photoTraceExport';
import type { PhotoTraceResult } from './photoTraceTypes';

const SAMPLE_RESULT: PhotoTraceResult = {
  widthMm: 140,
  heightMm: 90,
  outsideCount: 1,
  insideCount: 1,
  centerlineCount: 0,
  nodeCount: 8,
  spanWidthMm: 100,
  spanHeightMm: 50,
  paths: [
    {
      kind: 'outside',
      closed: true,
      pointsMm: [
        { x: 20, y: 20 },
        { x: 120, y: 20 },
        { x: 120, y: 70 },
        { x: 20, y: 70 },
      ],
      sketchPointsMm: [
        { x: -50, y: 25 },
        { x: 50, y: 25 },
        { x: 50, y: -25 },
        { x: -50, y: -25 },
      ],
    },
    {
      kind: 'inside',
      closed: true,
      pointsMm: [
        { x: 60, y: 35 },
        { x: 80, y: 35 },
        { x: 80, y: 55 },
        { x: 60, y: 55 },
      ],
      sketchPointsMm: [
        { x: -10, y: 10 },
        { x: 10, y: 10 },
        { x: 10, y: -10 },
        { x: -10, y: -10 },
      ],
    },
  ],
};

describe('photoTraceExport', () => {
  it('builds a clean 1:1 mm SVG grouped by outside and inside contours', () => {
    const svg = buildPhotoTraceSvg(SAMPLE_RESULT);
    expect(svg).toContain('width="140mm" height="90mm" viewBox="0 0 140 90"');
    expect(svg).toContain('<g id="photo-trace-outside"');
    expect(svg).toContain('<g id="photo-trace-inside"');
    expect(svg).toContain('<path d="M20 20 L120 20 L120 70 L20 70 Z"/>');
  });

  it('inserts 1:1 mm Photo Trace sketch entities onto a dedicated layer in one undoable batch', () => {
    const doc = createDocument({ name: 'PhotoTraceTest' });
    const store = createDocumentStore(doc);
    const skId = 'sk-1';
    expect(store.dispatch(createSketchCommand({ id: skId, activate: true }))).toBe(true);

    let seq = 1;
    const nextId = () => `pt-${String(seq++)}`;
    const res = applyPhotoTraceToDocument(store, skId, SAMPLE_RESULT, nextId);
    expect(res.ok).toBe(true);
    expect(res.entityCount).toBe(16); // 8 deduplicated points + 8 line segments

    const sk = getSketchNode(store.getDocument(), skId);
    expect(sk).toBeDefined();
    if (!sk) throw new Error('missing sketch');
    expect(getSketchLayers(sk).some((l) => l.name === 'Photo Trace')).toBe(true);
    expect(Object.keys(sk.entities).length).toBe(16);

    expect(store.undo()).toBe('document');
    const reverted = getSketchNode(store.getDocument(), skId);
    expect(Object.keys(reverted?.entities ?? {}).length).toBe(0);
    expect(reverted ? getSketchLayers(reverted).some((l) => l.name === 'Photo Trace') : false).toBe(
      false,
    );
  });
});
