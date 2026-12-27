import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  upsertScanReFeatureCommand,
} from '@3da/core';
import { computeClearanceOffset } from './scanClearanceOffset';
import { computeWallThicknessHeatmap } from './scanClearanceCheck';
import { validateFinishedPartBodies, collectLinkedReHistory } from './scanSolidValidation';
import { buildScanModeRailActions } from './scanModeTools';
import type { ScanMeshData } from './scanTypes';

function makeCircleRing(r: number, segs = 32, reverse = false) {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < segs; i += 1) {
    const idx = reverse ? segs - 1 - i : i;
    const a = (idx / segs) * Math.PI * 2;
    out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return out;
}

function makeThinSlab(thickness = 0.04, size = 10): ScanMeshData {
  const s = size * 0.5;
  const h = thickness;
  const pos = new Float32Array([
    -s,
    -s,
    0,
    s,
    -s,
    0,
    s,
    s,
    0,
    -s,
    s,
    0,
    -s,
    -s,
    h,
    s,
    -s,
    h,
    s,
    s,
    h,
    -s,
    s,
    h,
  ]);
  const idx = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ]);
  return { positions: pos, indices: idx };
}

describe('Scan & Parts RE — 25 P0 Matrix & Gap-Fix Verification', () => {
  it('F3.3 EvenOdd fix preserves inner hole on same-wound CCW+CCW and CW+CW annular rings', () => {
    const ccwSame = computeClearanceOffset([makeCircleRing(14), makeCircleRing(8)], {
      offsetMm: 0.25,
    });
    expect(ccwSame.offsetLoops2D).toHaveLength(2);
    expect(ccwSame.collapsedCount).toBe(0);

    const cwSame = computeClearanceOffset(
      [makeCircleRing(14, 32, true), makeCircleRing(8, 32, true)],
      {
        offsetMm: -0.25,
      },
    );
    expect(cwSame.offsetLoops2D).toHaveLength(2);
    expect(cwSame.collapsedCount).toBe(0);
  });

  it('F6.2 adaptive ray epsilon measures ultra-thin (< 0.075 mm) walls without overshooting', () => {
    const res = computeWallThicknessHeatmap(makeThinSlab(0.04, 12), {
      minWallMm: 0.03,
    });
    expect(res.sampleCount).toBeGreaterThan(0);
    expect(res.minThicknessMm).toBeGreaterThan(0.01);
    expect(res.minThicknessMm).toBeLessThan(0.15);
  });

  it('exposes the full P0 Scan rail surface (Layers, Select, Align, Measure, Repair, Decimate, Slice, Register, Primitives, Fit Sketch, 3D Sketch, Surface, Solids, Hybrid Bool, Analyze, Validate)', () => {
    const noop = () => undefined;
    const actions = buildScanModeRailActions({
      activeTool: 'validate',
      hasScan: true,
      hasMesh: true,
      hasSolidsContext: true,
      hasHybridOperands: true,
      onOpenImport: noop,
      onOpenLayers: noop,
      onOpenSelect: noop,
      onOpenAlign: noop,
      onOpenMeasure: noop,
      onOpenCrop: noop,
      onOpenClean: noop,
      onOpenRepair: noop,
      onOpenDecimate: noop,
      onOpenRemesh: noop,
      onOpenReconstruct: noop,
      onOpenSlice: noop,
      onOpenRegister: noop,
      onOpenPrimitives: noop,
      onOpenSketchFit: noop,
      onOpenSketch3d: noop,
      onOpenSurface: noop,
      onOpenSolids: noop,
      onOpenHybridBoolean: noop,
      onOpenAnalyze: noop,
      onOpenValidate: noop,
      onConvertToMesh: noop,
    });
    const ids = new Set(actions.map((a) => a.testId));
    for (const required of [
      'rail-scan-import',
      'rail-scan-layers',
      'rail-scan-select',
      'rail-scan-align',
      'rail-scan-measure',
      'rail-scan-crop',
      'rail-scan-clean',
      'rail-scan-repair',
      'rail-scan-decimate',
      'rail-scan-slice',
      'rail-scan-register',
      'rail-scan-primitives',
      'rail-scan-sketchfit',
      'rail-scan-sketch3d',
      'rail-scan-surface',
      'rail-scan-solids',
      'rail-scan-boolean',
      'rail-scan-analyze',
      'rail-scan-validate',
      'rail-scan-to-mesh',
    ]) {
      expect(ids.has(required), `missing rail action ${required}`).toBe(true);
    }
  });

  it('F6.3/F6.4 verifies mixed B-rep + mesh-only STEP honesty and linked Scan+Parts undo/redo', () => {
    const mesh = makeThinSlab(2, 10);
    const mixed = validateFinishedPartBodies(
      [
        { id: 'b1', name: 'SolidBody', kind: 'brep', mesh },
        { id: 'm1', name: 'ThickPatch', kind: 'mesh-body', mesh },
      ],
      2,
    );
    expect(mixed.closed).toBe(true);
    expect(mixed.manifold).toBe(true);
    expect(mixed.consistentlyOriented).toBe(true);
    expect(mixed.stepExportKind).toBe('mixed');
    expect(mixed.stepMessage).toContain('ThickPatch');

    const store = createDocumentStore(createDocument({ name: 'P0' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 'off-1',
        kind: 'scan-clearance-offset',
        name: 'Fit Clearance',
        scanId: 'scan-1',
        suppressed: false,
        params: { offsetMm: 0.25 },
      }),
    );
    store.dispatch(
      addFeatureCommand(compId, {
        id: 'h-1',
        kind: 'hole',
        name: 'M4 Hole',
        suppressed: false,
        face: { kind: 'face', featureId: 'ext-1', role: 'top' },
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'simple',
        diameterMm: 4.3,
        depth: 10,
      }),
    );
    expect(collectLinkedReHistory(store.getDocument())).toHaveLength(2);
    store.undo();
    expect(collectLinkedReHistory(store.getDocument())).toHaveLength(1);
    store.redo();
    expect(collectLinkedReHistory(store.getDocument())).toHaveLength(2);
  });
});
