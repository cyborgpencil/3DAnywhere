import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createSketchCommand,
  findBasePlaneId,
  setActiveSketchCommand,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { applyModeViewToSolids, ghostSketchLinework, modeViewFor } from './modeViewScene';

function solid(handleId: string, bodyId: string | undefined, preview = false): WorldSolidMesh {
  return {
    handleId,
    featureId: null,
    mesh: {
      positionsMm: new Float32Array(9),
      normals: new Float32Array(9),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
    },
    preview,
    bodyId,
  };
}

describe('modeViewScene', () => {
  const a = solid('ha', 'body-a');
  const b = solid('hb', 'body-b');

  it('draws every body in Part', () => {
    const view = { mode: 'part', shown: new Set<string>() } as const;
    expect(applyModeViewToSolids([a, b], view)).toEqual([a, b]);
  });

  it('marks visible solids as ghost in Sketch under unified visibility', () => {
    const out = applyModeViewToSolids([a, b], { mode: 'sketch', shown: new Set() });
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ handleId: 'ha', ghost: true });
    expect(out[1]).toMatchObject({ handleId: 'hb', ghost: true });
  });

  it('keeps tool previews opaque and marks parametric/un-backed bodies as ghost in Sketch', () => {
    const preview = solid('hp', undefined, true);
    const paramSolid = solid('param-lbracket', undefined);
    const out = applyModeViewToSolids([preview, paramSolid, a], {
      mode: 'sketch',
      shown: new Set(['body-a']),
    });
    expect(out.map((s) => s.handleId)).toEqual(['hp', 'param-lbracket', 'ha']);
    expect(out[0]?.ghost).toBeUndefined();
    expect(out[1]?.ghost).toBe(true);
    expect(out[2]?.ghost).toBe(true);
    expect(
      applyModeViewToSolids([preview, paramSolid, a], { mode: 'part', shown: new Set() }),
    ).toEqual([preview, paramSolid, a]);
  });

  it('ignores ghosts left over from the other mode', () => {
    const stale = { mode: 'part', shown: new Set(['x']) } as const;
    expect(modeViewFor(stale, 'sketch').shown.size).toBe(0);
    expect(modeViewFor(stale, 'part')).toBe(stale);
  });

  it('keeps other visible sketches as ghost linework in Sketch mode', () => {
    let doc = createDocument({ name: 'GhostSketchVis' });
    const xyId = findBasePlaneId(doc, 'XY');
    expect(xyId).toBeDefined();
    if (!xyId) return;
    const firstSketchId = 'sketch-1';
    doc = createSketchCommand({ id: firstSketchId, planeId: xyId }).apply(doc).nextDoc;
    doc = addSketchEntityCommand(firstSketchId, {
      id: 'p-1',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand(firstSketchId, {
      id: 'p-2',
      kind: 'point',
      xMm: 10,
      yMm: 0,
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand(firstSketchId, {
      id: 'l-1',
      kind: 'line',
      startPointId: 'p-1',
      endPointId: 'p-2',
      construction: false,
    }).apply(doc).nextDoc;
    doc = setActiveSketchCommand(null).apply(doc).nextDoc;
    // In Sketch mode with no active sketch, all shown sketches remain visible as ghost linework.
    const linework = ghostSketchLinework(doc, { mode: 'sketch', shown: new Set() });
    expect(linework).not.toBeNull();
    expect(linework?.lines.length).toBeGreaterThan(0);

    // Same when another sketch is active (other sketches stay visible as ghost lines).
    const secondSketchId = 'sketch-2';
    doc = createSketchCommand({ id: secondSketchId, planeId: xyId }).apply(doc).nextDoc;
    const secondLinework = ghostSketchLinework(doc, { mode: 'sketch', shown: new Set() });
    expect(secondLinework).not.toBeNull();
    expect(secondLinework?.lines.length).toBeGreaterThan(0);
  });
});
