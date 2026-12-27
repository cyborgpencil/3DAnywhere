import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  upsertScanReFeatureCommand,
} from '@3da/core';
import type { ScanMeshData } from './scanTypes';
import {
  buildHistoryParamEditCommand,
  collectLinkedReHistory,
  runSafeHistoryRebuild,
  validateFinishedPartBodies,
} from './scanSolidValidation';

function makeHollowCollar(outerR = 15, innerR = 8, height = 20, segs = 24): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  const addQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    const base = pos.length / 3;
    pos.push(
      a[0] ?? 0,
      a[1] ?? 0,
      a[2] ?? 0,
      b[0] ?? 0,
      b[1] ?? 0,
      b[2] ?? 0,
      c[0] ?? 0,
      c[1] ?? 0,
      c[2] ?? 0,
      d[0] ?? 0,
      d[1] ?? 0,
      d[2] ?? 0,
    );
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    addQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, height], [ox0, oy0, height]);
    addQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, height], [ix1, iy1, height]);
    addQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    addQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

function makeUnitBox(size = 10): ScanMeshData {
  const s = size * 0.5;
  const pos = new Float32Array([
    -s,
    -s,
    -s,
    s,
    -s,
    -s,
    s,
    s,
    -s,
    -s,
    s,
    -s,
    -s,
    -s,
    s,
    s,
    -s,
    s,
    s,
    s,
    s,
    -s,
    s,
    s,
  ]);
  const idx = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ]);
  return { positions: pos, indices: idx };
}

describe('scanSolidValidation (F6.3, F6.4)', () => {
  it('passes closed, manifold, oriented, and body-count checks on a watertight hollow open-bore collar', () => {
    const res = validateFinishedPartBodies(
      [{ id: 'b1', name: 'Collar', kind: 'brep', mesh: makeHollowCollar() }],
      1,
    );
    expect(res.closed).toBe(true);
    expect(res.manifold).toBe(true);
    expect(res.consistentlyOriented).toBe(true);
    expect(res.bodyCountOk).toBe(true);
    expect(res.allReadyForPrint).toBe(true);
    expect(res.stepExportKind).toBe('brep');
    expect(res.issues).toHaveLength(0);
  });

  it('detects open boundary, non-manifold edges, inverted winding, body-count mismatch, and mesh-only STEP warning', () => {
    const open = makeUnitBox(10);
    const openMissingTop: ScanMeshData = {
      positions: open.positions,
      indices: open.indices.slice(0, open.indices.length - 6),
    };
    const rOpen = validateFinishedPartBodies(
      [{ id: 'm1', name: 'OpenBox', kind: 'mesh-body', mesh: openMissingTop }],
      2,
    );
    expect(rOpen.closed).toBe(false);
    expect(rOpen.bodyCountOk).toBe(false);
    expect(rOpen.stepExportKind).toBe('mesh-only');
    expect(rOpen.stepMessage).toContain('cannot export as smooth CAD STEP');
    expect(rOpen.issues.find((i) => i.kind === 'open-boundary')?.focusPointMm).not.toBeNull();

    const fin = makeUnitBox(10);
    const finPos = new Float32Array([...fin.positions, 0, 0, 12]);
    const finIdx = new Uint32Array([...fin.indices, 0, 1, 8]);
    const rFin = validateFinishedPartBodies([
      { id: 'f1', name: 'FinBox', kind: 'brep', mesh: { positions: finPos, indices: finIdx } },
    ]);
    expect(rFin.manifold).toBe(false);
    expect(rFin.issues.some((i) => i.kind === 'non-manifold')).toBe(true);

    const inv = makeUnitBox(10);
    const flipped = new Uint32Array(inv.indices.length);
    for (let t = 0; t < inv.indices.length; t += 3) {
      flipped[t] = inv.indices[t] ?? 0;
      flipped[t + 1] = inv.indices[t + 2] ?? 0;
      flipped[t + 2] = inv.indices[t + 1] ?? 0;
    }
    const rInv = validateFinishedPartBodies([
      {
        id: 'i1',
        name: 'InvBox',
        kind: 'brep',
        mesh: { positions: inv.positions, indices: flipped },
      },
    ]);
    expect(rInv.consistentlyOriented).toBe(false);
    expect(rInv.issues.some((i) => i.kind === 'flipped-normal')).toBe(true);

    const b1 = makeUnitBox(6);
    const b2Pos = new Float32Array(b1.positions.length);
    for (let i = 0; i < b1.positions.length; i += 3) {
      b2Pos[i] = (b1.positions[i] ?? 0) + 25;
      b2Pos[i + 1] = b1.positions[i + 1] ?? 0;
      b2Pos[i + 2] = b1.positions[i + 2] ?? 0;
    }
    const vOff = b1.positions.length / 3;
    const pairPos = new Float32Array([...b1.positions, ...b2Pos]);
    const pairIdx = new Uint32Array([...b1.indices, ...b1.indices.map((k) => k + vOff)]);
    const rPair = validateFinishedPartBodies(
      [
        {
          id: 'p1',
          name: 'TwoShells',
          kind: 'brep',
          mesh: { positions: pairPos, indices: pairIdx },
        },
      ],
      1,
    );
    expect(rPair.bodyCount).toBe(2);
    expect(rPair.bodyCountOk).toBe(false);
  });

  it('collects linked Scan RE & Parts history, edits params with undo/redo, and keeps valid output on rebuild error', async () => {
    const store = createDocumentStore(createDocument({ name: 'Test' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 'slice-1',
        kind: 'scan-section-slice',
        name: 'Mid Slice',
        scanId: 'scan-1',
        suppressed: false,
        params: { offsetMm: 10 },
      }),
    );
    store.dispatch(
      addFeatureCommand(compId, {
        id: 'ext-1',
        kind: 'extrude',
        name: 'Extrude 1',
        suppressed: false,
        sketchId: 'sk-1',
        profileId: 'p1',
        operation: 'new-body',
        distanceMm: 12,
        direction: 'positive',
      }),
    );
    const entries = collectLinkedReHistory(store.getDocument());
    expect(entries).toHaveLength(2);
    const sliceEntry = entries.find((e) => e.id === 're:slice-1');
    expect(sliceEntry?.paramValue).toBe(10);
    const cmd = sliceEntry
      ? buildHistoryParamEditCommand(store.getDocument(), sliceEntry, 14)
      : null;
    expect(cmd).not.toBeNull();
    if (cmd) store.dispatch(cmd);
    expect(store.getDocument().scanRe?.features?.[0]?.params.offsetMm).toBe(14);
    store.undo();
    expect(store.getDocument().scanRe?.features?.[0]?.params.offsetMm).toBe(10);
    store.redo();
    expect(store.getDocument().scanRe?.features?.[0]?.params.offsetMm).toBe(14);

    let restored = false;
    const fail = await runSafeHistoryRebuild(
      () => Promise.reject(new Error('boom')),
      () => {
        restored = true;
      },
    );
    expect(fail.ok).toBe(false);
    expect(fail.keptPreviousValid).toBe(true);
    expect(restored).toBe(true);
  });
});
