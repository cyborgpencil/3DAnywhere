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
  lineCount: 0,
  arcCount: 0,
  circleCount: 0,
  splineCount: 0,
  nodeCount: 8,
  spanWidthMm: 100,
  spanHeightMm: 50,
  parallaxScale: 1,
  aiOutlineUsed: false,
  aiConfidencePct: null,
  primitives: [],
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

  it('exports true CAD circle, arc, line, and spline entities to SVG and Draw sketch commands', () => {
    const cadResult: PhotoTraceResult = {
      widthMm: 140,
      heightMm: 90,
      outsideCount: 1,
      insideCount: 1,
      centerlineCount: 1,
      lineCount: 1,
      arcCount: 1,
      circleCount: 1,
      splineCount: 1,
      nodeCount: 10,
      spanWidthMm: 100,
      spanHeightMm: 50,
      parallaxScale: 1,
      aiOutlineUsed: true,
      aiConfidencePct: 95,
      paths: [],
      primitives: [
        { kind: 'line', pathKind: 'outside', a: { x: 20, y: 20 }, b: { x: 100, y: 20 } },
        {
          kind: 'arc',
          pathKind: 'outside',
          start: { x: 100, y: 20 },
          mid: { x: 110, y: 30 },
          end: { x: 100, y: 40 },
          center: { x: 100, y: 30 },
          radiusMm: 10,
          sweepRad: Math.PI,
        },
        { kind: 'circle', pathKind: 'inside', center: { x: 70, y: 45 }, radiusMm: 10 },
        {
          kind: 'spline',
          pathKind: 'centerline',
          closed: false,
          controlPoints: [
            { x: 30, y: 60 },
            { x: 50, y: 68 },
            { x: 80, y: 62 },
          ],
        },
      ],
    };

    const svg = buildPhotoTraceSvg(cadResult);
    expect(svg).toContain('<circle cx="70" cy="45" r="10"/>');
    expect(svg).toContain(' A10 10 0 0 1 ');
    expect(svg).toContain(' Q50 68 ');

    const doc = createDocument({ name: 'PhotoTraceCadTest' });
    const store = createDocumentStore(doc);
    const skId = 'sk-cad';
    expect(store.dispatch(createSketchCommand({ id: skId, activate: true }))).toBe(true);

    let seq = 1;
    const res = applyPhotoTraceToDocument(store, skId, cadResult, () => `c-${String(seq++)}`);
    expect(res.ok).toBe(true);

    const sk = getSketchNode(store.getDocument(), skId);
    const entities = Object.values(sk?.entities ?? {});
    const circle = entities.find((e) => e.kind === 'circle');
    expect(circle?.kind).toBe('circle');
    if (circle?.kind === 'circle') expect(circle.diameterMm).toBe(20);
    expect(entities.some((e) => e.kind === 'arc')).toBe(true);
    expect(entities.some((e) => e.kind === 'spline')).toBe(true);
    expect(entities.some((e) => e.kind === 'line')).toBe(true);
  });
});
