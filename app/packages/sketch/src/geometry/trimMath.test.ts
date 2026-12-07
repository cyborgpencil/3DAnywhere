import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  applySketchTrimCommand,
  createDocument,
  createSketchCommand,
  getSketchNode,
  type SketchNode,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { computeThreePointArc } from './arcMath';
import { applyTrimPatchToSketch, findSketchTrimTarget, planSketchDragTrim } from './trimMath';

function createSeqIdGenerator(): () => string {
  let seq = 0;
  return () => {
    seq += 1;
    return `id-${String(seq)}`;
  };
}

function makeTrimTestSketch(): { sketch: SketchNode; nextId: () => string } {
  const idGen = createSeqIdGenerator();
  let doc = createDocument({ idGenerator: idGen });
  doc = createSketchCommand({ id: 'sk-1' }).apply(doc).nextDoc;
  const pts: Array<[string, number, number, boolean?]> = [
    ['pA', -20, 0],
    ['pB', 30, 0],
    ['pC', 0, -20],
    ['pD', 0, 20],
    ['pE', 15, -20],
    ['pF', 15, 20],
    ['pIso1', 50, -10],
    ['pIso2', 50, 10],
    ['pRef1', -30, -30, true],
    ['pRef2', -30, 30, true],
  ];
  for (const [id, xMm, yMm, reference] of pts) {
    doc = addSketchEntityCommand('sk-1', {
      id,
      kind: 'point',
      xMm,
      yMm,
      construction: false,
      ...(reference ? { reference: true } : {}),
    }).apply(doc).nextDoc;
  }
  const lines: Array<[string, string, string, boolean?]> = [
    ['lH', 'pA', 'pB'],
    ['lV1', 'pC', 'pD'],
    ['lV2', 'pE', 'pF'],
    ['lIso', 'pIso1', 'pIso2'],
    ['lRef', 'pRef1', 'pRef2', true],
  ];
  for (const [id, startPointId, endPointId, reference] of lines) {
    doc = addSketchEntityCommand('sk-1', {
      id,
      kind: 'line',
      startPointId,
      endPointId,
      construction: false,
      ...(reference ? { reference: true } : {}),
    }).apply(doc).nextDoc;
  }
  const sketch = getSketchNode(doc, 'sk-1');
  if (!sketch) throw new Error('Missing sketch');
  return { sketch, nextId: idGen };
}

describe('trimMath', () => {
  it('trims the left overhang of a crossed line and attaches a coincident constraint', () => {
    const { sketch, nextId } = makeTrimTestSketch();
    const cand = findSketchTrimTarget(
      sketch,
      { x: -10, y: 0.2 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      nextId,
    );
    expect(cand?.targetId).toBe('lH');
    expect(cand?.previewSegments[0]?.tone).toBe('remove');
    expect(cand?.previewSegments[0]?.startMm).toEqual({ x: -20, y: 0 });
    expect(cand?.previewSegments[0]?.endMm).toEqual({ x: 0, y: 0 });
    expect(cand?.previewPoints.length).toBe(1);
    if (!cand) return;

    const next = applyTrimPatchToSketch(sketch, cand.patch);
    const trimmed = next.entities['lH'];
    expect(trimmed?.kind).toBe('line');
    if (trimmed?.kind !== 'line') return;
    const newStart = next.entities[trimmed.startPointId];
    expect(newStart?.kind === 'point' ? { x: newStart.xMm, y: newStart.yMm } : null).toEqual({
      x: 0,
      y: 0,
    });
    expect(next.entities['pA']).toBeUndefined();
    const cutCons = Object.values(next.constraints).filter((c) => c.kind === 'coincident');
    expect(cutCons).toHaveLength(1);
    expect(cutCons[0]?.entityIds).toContain('lV1');
  });

  it('trims the right overhang of a crossed line cleanly', () => {
    const { sketch, nextId } = makeTrimTestSketch();
    const cand = findSketchTrimTarget(
      sketch,
      { x: 24, y: 0 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      nextId,
    );
    expect(cand?.targetId).toBe('lH');
    if (!cand) return;
    const next = applyTrimPatchToSketch(sketch, cand.patch);
    const trimmed = next.entities['lH'];
    expect(trimmed?.kind).toBe('line');
    if (trimmed?.kind !== 'line') return;
    const endPt = next.entities[trimmed.endPointId];
    expect(endPt?.kind === 'point' ? { x: endPt.xMm, y: endPt.yMm } : null).toEqual({
      x: 15,
      y: 0,
    });
    expect(next.entities['pB']).toBeUndefined();
  });

  it('splits a line into two surviving lines when its middle span is trimmed', () => {
    const { sketch, nextId } = makeTrimTestSketch();
    const cand = findSketchTrimTarget(
      sketch,
      { x: 7.5, y: 0 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      nextId,
    );
    expect(cand?.targetId).toBe('lH');
    if (!cand) return;
    const next = applyTrimPatchToSketch(sketch, cand.patch);
    const lines = Object.values(next.entities).filter((e) => e.kind === 'line');
    expect(lines).toHaveLength(6);
    const left = next.entities['lH'];
    expect(left?.kind).toBe('line');
    if (left?.kind !== 'line') return;
    const leftEnd = next.entities[left.endPointId];
    expect(leftEnd?.kind === 'point' ? leftEnd.xMm : null).toBe(0);
    expect(next.entities['pA']).toBeDefined();
    expect(next.entities['pB']).toBeDefined();
  });

  it('deletes an isolated line with no crossings and cleans up orphaned points', () => {
    const { sketch, nextId } = makeTrimTestSketch();
    const cand = findSketchTrimTarget(
      sketch,
      { x: 50, y: 0 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      nextId,
    );
    expect(cand?.targetId).toBe('lIso');
    if (!cand) return;
    const next = applyTrimPatchToSketch(sketch, cand.patch);
    expect(next.entities['lIso']).toBeUndefined();
    expect(next.entities['pIso1']).toBeUndefined();
    expect(next.entities['pIso2']).toBeUndefined();
  });

  it('trims a circle crossed twice by replacing the clicked sector with a 3-point arc', () => {
    const idGen = createSeqIdGenerator();
    let doc = createDocument({ idGenerator: idGen });
    doc = createSketchCommand({ id: 'sk-c' }).apply(doc).nextDoc;
    for (const [id, xMm, yMm] of [
      ['p0', 0, 0],
      ['px1', -20, 0],
      ['px2', 20, 0],
      ['py1', 0, -20],
      ['py2', 0, 20],
    ] as const) {
      doc = addSketchEntityCommand('sk-c', {
        id,
        kind: 'point',
        xMm,
        yMm,
        construction: false,
      }).apply(doc).nextDoc;
    }
    doc = addSketchEntityCommand('sk-c', {
      id: 'cir1',
      kind: 'circle',
      centerPointId: 'p0',
      diameterMm: 20,
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-c', {
      id: 'lh',
      kind: 'line',
      startPointId: 'px1',
      endPointId: 'px2',
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-c', {
      id: 'lv',
      kind: 'line',
      startPointId: 'py1',
      endPointId: 'py2',
      construction: false,
    }).apply(doc).nextDoc;

    const sk = getSketchNode(doc, 'sk-c');
    expect(sk).toBeDefined();
    if (!sk) return;
    const cand = findSketchTrimTarget(
      sk,
      { x: 7.07, y: 7.07 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      idGen,
    );
    expect(cand?.targetId).toBe('cir1');
    expect(cand?.previewArcs).toHaveLength(1);
    if (!cand) return;
    const next = applyTrimPatchToSketch(sk, cand.patch);
    expect(next.entities['cir1']).toBeUndefined();
    expect(next.entities['p0']).toBeUndefined();
    const arcs = Object.values(next.entities).filter((e) => e.kind === 'arc');
    expect(arcs).toHaveLength(1);
    const arc = arcs[0];
    expect(arc).toBeDefined();
    if (!arc) return;
    const s = next.entities[arc.startPointId];
    const e = next.entities[arc.endPointId];
    const m = next.entities[arc.midPointId];
    expect(s?.kind === 'point' && e?.kind === 'point' && m?.kind === 'point').toBe(true);
    if (s?.kind === 'point' && e?.kind === 'point' && m?.kind === 'point') {
      const geom = computeThreePointArc(
        { x: s.xMm, y: s.yMm },
        { x: e.xMm, y: e.yMm },
        { x: m.xMm, y: m.yMm },
      );
      expect(geom.radiusMm).toBeCloseTo(10, 3);
      expect(geom.sweepDeg).toBeCloseTo(270, 1);
    }
  });

  it('trims an arc end and splits an arc middle into two surviving arcs', () => {
    const idGen = createSeqIdGenerator();
    let doc = createDocument({ idGenerator: idGen });
    doc = createSketchCommand({ id: 'sk-a' }).apply(doc).nextDoc;
    for (const [id, xMm, yMm] of [
      ['as', 10, 0],
      ['am', 0, 10],
      ['ae', -10, 0],
      ['c1a', 0, -5],
      ['c1b', 8, 12],
      ['c2a', 0, -5],
      ['c2b', -8, 12],
    ] as const) {
      doc = addSketchEntityCommand('sk-a', {
        id,
        kind: 'point',
        xMm,
        yMm,
        construction: false,
      }).apply(doc).nextDoc;
    }
    doc = addSketchEntityCommand('sk-a', {
      id: 'arc1',
      kind: 'arc',
      startPointId: 'as',
      endPointId: 'ae',
      midPointId: 'am',
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-a', {
      id: 'cutR',
      kind: 'line',
      startPointId: 'c1a',
      endPointId: 'c1b',
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-a', {
      id: 'cutL',
      kind: 'line',
      startPointId: 'c2a',
      endPointId: 'c2b',
      construction: false,
    }).apply(doc).nextDoc;

    const sk = getSketchNode(doc, 'sk-a');
    if (!sk) throw new Error('Missing sk-a');
    const endTrim = findSketchTrimTarget(
      sk,
      { x: 9.2, y: 3.9 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      idGen,
    );
    expect(endTrim?.targetId).toBe('arc1');
    if (!endTrim) return;
    const afterEnd = applyTrimPatchToSketch(sk, endTrim.patch);
    expect(Object.values(afterEnd.entities).filter((e) => e.kind === 'arc')).toHaveLength(1);
    expect(afterEnd.entities['as']).toBeUndefined();

    const midTrim = findSketchTrimTarget(
      sk,
      { x: 0, y: 10 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      idGen,
    );
    expect(midTrim?.targetId).toBe('arc1');
    if (!midTrim) return;
    const afterMid = applyTrimPatchToSketch(sk, midTrim.patch);
    expect(Object.values(afterMid.entities).filter((e) => e.kind === 'arc')).toHaveLength(2);
  });

  it('extends a line to a crossing boundary line', () => {
    const idGen = createSeqIdGenerator();
    let doc = createDocument({ idGenerator: idGen });
    doc = createSketchCommand({ id: 'sk-ext' }).apply(doc).nextDoc;
    for (const [id, xMm, yMm] of [
      ['p1', 0, 0],
      ['p2', 10, 0],
      ['w1', 25, -20],
      ['w2', 25, 20],
    ] as const) {
      doc = addSketchEntityCommand('sk-ext', {
        id,
        kind: 'point',
        xMm,
        yMm,
        construction: false,
      }).apply(doc).nextDoc;
    }
    doc = addSketchEntityCommand('sk-ext', {
      id: 'ln',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-ext', {
      id: 'wall',
      kind: 'line',
      startPointId: 'w1',
      endPointId: 'w2',
      construction: false,
    }).apply(doc).nextDoc;

    const sk = getSketchNode(doc, 'sk-ext');
    if (!sk) throw new Error('Missing sk-ext');
    const extLine = findSketchTrimTarget(
      sk,
      { x: 9, y: 0 },
      { mode: 'extend', cleanUp: 'merge-nodes' },
      idGen,
    );
    expect(extLine?.targetId).toBe('ln');
    expect(extLine?.previewSegments[0]?.tone).toBe('extend');
    expect(extLine?.previewSegments[0]?.dashed).toBe(true);
    if (!extLine) return;
    const afterLine = applyTrimPatchToSketch(sk, extLine.patch);
    const lnAfter = afterLine.entities['ln'];
    expect(lnAfter?.kind).toBe('line');
    if (lnAfter?.kind === 'line') {
      const endPt = afterLine.entities[lnAfter.endPointId];
      expect(endPt?.kind === 'point' ? { x: endPt.xMm, y: endPt.yMm } : null).toEqual({
        x: 25,
        y: 0,
      });
    }
    expect(afterLine.entities['p2']).toBeUndefined();
  });

  it('extends an arc past its clicked end to the nearest crossing', () => {
    const idGen = createSeqIdGenerator();
    let doc = createDocument({ idGenerator: idGen });
    doc = createSketchCommand({ id: 'sk-ae' }).apply(doc).nextDoc;
    for (const [id, xMm, yMm] of [
      ['as', 10, 0],
      ['am', 7.071068, 7.071068],
      ['ae', 0, 10],
      ['b1', -20, 0],
      ['b2', -2, 0],
    ] as const) {
      doc = addSketchEntityCommand('sk-ae', {
        id,
        kind: 'point',
        xMm,
        yMm,
        construction: false,
      }).apply(doc).nextDoc;
    }
    doc = addSketchEntityCommand('sk-ae', {
      id: 'arc1',
      kind: 'arc',
      startPointId: 'as',
      endPointId: 'ae',
      midPointId: 'am',
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-ae', {
      id: 'bar',
      kind: 'line',
      startPointId: 'b1',
      endPointId: 'b2',
      construction: false,
    }).apply(doc).nextDoc;

    const sk = getSketchNode(doc, 'sk-ae');
    if (!sk) throw new Error('Missing sk-ae');
    const cand = findSketchTrimTarget(
      sk,
      { x: 0.5, y: 10 },
      { mode: 'extend', cleanUp: 'merge-nodes' },
      idGen,
    );
    expect(cand?.targetId).toBe('arc1');
    expect(cand?.previewArcs).toHaveLength(1);
    if (!cand) return;
    const next = applyTrimPatchToSketch(sk, cand.patch);
    const arc = next.entities['arc1'];
    expect(arc?.kind).toBe('arc');
    if (arc?.kind === 'arc') {
      const endPt = next.entities[arc.endPointId];
      expect(endPt?.kind === 'point' ? endPt.xMm : null).toBeCloseTo(-10, 3);
      expect(endPt?.kind === 'point' ? endPt.yMm : null).toBeCloseTo(0, 3);
    }
  });

  it('reuses existing vertices on merge-nodes and allocates fresh vertices on keep-nodes', () => {
    const idGen = createSeqIdGenerator();
    let doc = createDocument({ idGenerator: idGen });
    doc = createSketchCommand({ id: 'sk-clean' }).apply(doc).nextDoc;
    for (const [id, xMm, yMm] of [
      ['p1', -10, 0],
      ['p2', 20, 0],
      ['c1', 0, 0],
      ['c2', 0, 15],
    ] as const) {
      doc = addSketchEntityCommand('sk-clean', {
        id,
        kind: 'point',
        xMm,
        yMm,
        construction: false,
      }).apply(doc).nextDoc;
    }
    doc = addSketchEntityCommand('sk-clean', {
      id: 'lH',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-clean', {
      id: 'lT',
      kind: 'line',
      startPointId: 'c1',
      endPointId: 'c2',
      construction: false,
    }).apply(doc).nextDoc;

    const sk = getSketchNode(doc, 'sk-clean');
    if (!sk) throw new Error('Missing sk-clean');
    const merged = findSketchTrimTarget(
      sk,
      { x: -5, y: 0 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      idGen,
    );
    expect(merged?.patch.addEntities ?? []).toHaveLength(0);
    expect(merged?.patch.replaceLines?.[0]?.startPointId).toBe('c1');

    const kept = findSketchTrimTarget(
      sk,
      { x: -5, y: 0 },
      { mode: 'trim', cleanUp: 'keep-nodes' },
      idGen,
    );
    expect(kept?.patch.addEntities ?? []).toHaveLength(1);
    expect(kept?.patch.replaceLines?.[0]?.startPointId).not.toBe('c1');
  });

  it('never trims or extends a reference entity, while still letting a reference line cut a normal line', () => {
    const idGen = createSeqIdGenerator();
    let doc = createDocument({ idGenerator: idGen });
    doc = createSketchCommand({ id: 'sk-ref' }).apply(doc).nextDoc;
    for (const [id, xMm, yMm, reference] of [
      ['r1', 0, -20, true],
      ['r2', 0, 20, true],
      ['p1', -15, 5, false],
      ['p2', 15, 5, false],
    ] as const) {
      doc = addSketchEntityCommand('sk-ref', {
        id,
        kind: 'point',
        xMm,
        yMm,
        construction: false,
        reference,
      }).apply(doc).nextDoc;
    }
    doc = addSketchEntityCommand('sk-ref', {
      id: 'lRef',
      kind: 'line',
      startPointId: 'r1',
      endPointId: 'r2',
      construction: false,
      reference: true,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-ref', {
      id: 'lNorm',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }).apply(doc).nextDoc;

    const sk = getSketchNode(doc, 'sk-ref');
    if (!sk) throw new Error('Missing sk-ref');
    expect(
      findSketchTrimTarget(sk, { x: 0, y: 15 }, { mode: 'trim', cleanUp: 'merge-nodes' }, idGen),
    ).toBeNull();
    const cut = findSketchTrimTarget(
      sk,
      { x: -8, y: 5 },
      { mode: 'trim', cleanUp: 'merge-nodes' },
      idGen,
    );
    expect(cut?.targetId).toBe('lNorm');
    if (!cut) return;
    const next = applyTrimPatchToSketch(sk, cut.patch);
    const norm = next.entities['lNorm'];
    expect(norm?.kind === 'line' ? next.entities[norm.startPointId] : null).toMatchObject({
      xMm: 0,
      yMm: 5,
    });
  });

  it('removes dimensions/equal constraints tied to deleted points or shortened entities, and batches drag-across', () => {
    const { sketch, nextId } = makeTrimTestSketch();
    const doc0 = createDocument({ idGenerator: nextId });
    let doc = createSketchCommand({ id: 'sk-d' }).apply(doc0).nextDoc;
    for (const ent of Object.values(sketch.entities)) {
      doc = addSketchEntityCommand('sk-d', ent).apply(doc).nextDoc;
    }
    doc = addSketchDimensionCommand('sk-d', {
      id: 'dimH',
      kind: 'distance',
      entityIds: ['pA', 'pB'],
      value: 50,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 0 },
    }).apply(doc).nextDoc;
    doc = addSketchConstraintCommand('sk-d', {
      id: 'cEq',
      kind: 'equal',
      entityIds: ['lH', 'lV1'],
    }).apply(doc).nextDoc;

    const skD = getSketchNode(doc, 'sk-d');
    if (!skD) throw new Error('Missing sk-d');
    const sweep = planSketchDragTrim(
      skD,
      [
        { x: -10, y: 0 },
        { x: 24, y: 0 },
      ],
      { mode: 'trim', cleanUp: 'merge-nodes' },
      nextId,
    );
    expect(sweep).not.toBeNull();
    if (!sweep) return;
    expect(sweep.removedCount).toBe(2);
    const cmd = applySketchTrimCommand('sk-d', sweep.patch, 'Trim 2 pieces');
    const nextDoc = cmd.apply(doc).nextDoc;
    const skAfter = getSketchNode(nextDoc, 'sk-d');
    expect(skAfter?.dimensions['dimH']).toBeUndefined();
    expect(skAfter?.constraints['cEq']).toBeUndefined();
    const lH = skAfter?.entities['lH'];
    expect(lH?.kind).toBe('line');
    if (lH?.kind === 'line') {
      const s = skAfter?.entities[lH.startPointId];
      const e = skAfter?.entities[lH.endPointId];
      expect(s?.kind === 'point' ? s.xMm : null).toBe(0);
      expect(e?.kind === 'point' ? e.xMm : null).toBe(15);
    }
  });
});
