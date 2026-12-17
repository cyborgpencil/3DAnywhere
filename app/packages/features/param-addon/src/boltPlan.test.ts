import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  resetFeatureFlags,
  setFeatureFlagOverride,
} from '@3da/core';
import { layFlatForPrint } from '@3da/io';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOLT_DEFINITION, BOLT_TOOL_DEFINITION, NUT_DEFINITION } from './boltDefinition';
import { buildParametricPlan } from './buildParametricPlan';

function makeIdGen(prefix: string): () => string {
  let i = 0;
  return () => `${prefix}-${String(++i)}`;
}

describe('boltPlan', () => {
  // Legacy single-engine behaviour is asserted here; paramThreadsPlus is default-ON since Q-269.
  beforeEach(() => {
    setFeatureFlagOverride('paramThreadsPlus', false);
  });
  afterEach(() => {
    resetFeatureFlags();
  });
  it('generates valid plans for all 4 head styles in Metric and SAE with optional hex nut', () => {
    const cases = [
      {
        system: 'metric',
        metricSize: 'M6',
        headStyle: 'hex',
        metricLength: '25',
        includeNut: true,
      },
      {
        system: 'metric',
        metricSize: 'M3',
        headStyle: 'shcs',
        metricLength: '16',
        includeNut: false,
      },
      {
        system: 'metric',
        metricSize: 'M5',
        headStyle: 'button',
        metricLength: '20',
        partialThread: true,
      },
      { system: 'sae', saeSize: '#10', threadSeries: 'fine', headStyle: 'flat', saeLength: '0.75' },
    ] as const;

    for (const values of cases) {
      const idGen = makeIdGen('bolt-test');
      const res = buildParametricPlan(BOLT_TOOL_DEFINITION, values, {
        componentId: 'comp-1',
        idGen,
      });
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
      expect(res.input).not.toBeNull();
      expect(res.input?.features.length).toBeGreaterThanOrEqual(3);
    }

    const withNut = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        system: 'metric',
        metricSize: 'M6',
        headStyle: 'hex',
        metricLength: '25',
        includeNut: true,
      },
      { componentId: 'comp-1', idGen: makeIdGen('nut-test') },
    );
    expect(withNut.summaryLines[2]).toContain('2 bodies');
    expect(withNut.input?.features.some((f) => f.name === 'Hex Nut')).toBe(true);
    expect(withNut.input?.features.some((f) => f.name === 'Hex Nut Bore')).toBe(true);
  });

  it('supports nut-only mode and all 6 nut styles (hex, square, nyloc, flange, wing, cap)', () => {
    const styles = ['hex', 'square', 'nyloc', 'flange', 'wing', 'cap'] as const;
    for (const nutStyle of styles) {
      const res = buildParametricPlan(
        BOLT_TOOL_DEFINITION,
        {
          partMode: 'nut-only',
          system: 'metric',
          metricSize: 'M6',
          nutStyle,
          nutClearanceMm: 0.25,
        },
        { componentId: 'comp-1', idGen: makeIdGen(`nut-${nutStyle}`) },
      );
      expect(res.valid).toBe(true);
      expect(res.summaryLines[2]).toContain('1 body');
      expect(res.summaryLines[2]).toContain('Bore Ø 6.25 mm');
      expect(res.input?.features.some((f) => f.op === 'new')).toBe(true);
      expect(res.input?.features.some((f) => f.op === 'cut')).toBe(true);
    }
  });

  it('rejects overly short flat countersunk bolts and custom lengths out of range', () => {
    const shortFlat = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        system: 'metric',
        metricSize: 'M12',
        headStyle: 'flat',
        lengthMode: 'custom',
        customLengthMm: 8,
      },
      { componentId: 'comp-1' },
    );
    expect(shortFlat.valid).toBe(false);
    expect(shortFlat.errors[0]).toContain('Flat countersunk');

    const badCustom = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        system: 'metric',
        metricSize: 'M6',
        headStyle: 'hex',
        lengthMode: 'custom',
        customLengthMm: 1,
      },
      { componentId: 'comp-1' },
    );
    expect(badCustom.valid).toBe(false);
    expect(badCustom.errors[0]).toContain('between 3 mm and 300 mm');
  });

  it('commits and regenerates in place in one undo step via applyParametricObjectCommand', () => {
    const doc = createDocument({ name: 'BoltDoc' });
    const store = createDocumentStore(doc);
    const idGen = makeIdGen('b-cmd');

    const initial = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        system: 'metric',
        metricSize: 'M6',
        headStyle: 'hex',
        metricLength: '25',
        includeNut: true,
      },
      { componentId: doc.activeComponentId, idGen },
    );
    expect(initial.input).not.toBeNull();
    if (!initial.input) return;

    store.dispatch(applyParametricObjectCommand(initial.input));
    expect(store.getDocument().parametricObjects).toHaveLength(1);
    const inst = store.getDocument().parametricObjects?.[0];
    expect(inst).toBeDefined();
    if (!inst) return;

    const updated = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      { system: 'sae', saeSize: '1/4', headStyle: 'shcs', saeLength: '1', includeNut: false },
      { instanceId: inst.id, componentId: doc.activeComponentId, idGen },
    );
    expect(updated.input).not.toBeNull();
    if (!updated.input) return;

    store.dispatch(applyParametricObjectCommand(updated.input));
    expect(store.getDocument().parametricObjects).toHaveLength(1);
    expect(store.getDocument().parametricObjects?.[0]?.values.system).toBe('sae');

    store.undo();
    expect(store.getDocument().parametricObjects?.[0]?.values.system).toBe('metric');
  });

  it('keeps head-down Z=0 bolt geometry flat on Z=0 under layFlatForPrint', () => {
    const boltPrism = {
      positionsMm: new Float32Array([
        -5, -5, 0, 5, -5, 0, 5, 5, 0, -5, 5, 0, -5, -5, 4, 5, -5, 4, 5, 5, 4, -5, 5, 4,
      ]),
      indices: new Uint32Array([
        0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3,
        0, 4, 3, 4, 7,
      ]),
      triangleCount: 12,
      unitsAssumed: 'mm' as const,
    };
    const laid = layFlatForPrint([{ mesh: boltPrism, name: 'Bolt Hex Head' }]);
    const laidMesh = laid.meshes[0];
    expect(laidMesh).toBeDefined();
    if (!laidMesh) return;
    let minZ = Infinity;
    const pos = laidMesh.positionsMm;
    for (let i = 2; i < pos.length; i += 3) minZ = Math.min(minZ, pos[i] ?? Infinity);
    expect(minZ).toBeCloseTo(0, 5);
  });

  it('emits modeled bolt/nut threads and custom/disabled chamfers accurately and validates chamfer bounds', () => {
    const threaded = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        partMode: 'bolt-and-nut',
        system: 'metric',
        metricSize: 'M6',
        metricLength: '25',
        modelThreads: true,
        enableChamfer: true,
        chamferMode: 'custom',
        chamferSizeMm: 1.2,
        chamferAngleDeg: 30,
      },
      { componentId: 'comp-1', idGen: makeIdGen('th') },
    );
    expect(threaded.valid).toBe(true);
    expect(threaded.input?.features.some((f) => f.name === 'Bolt Thread Geometry')).toBe(true);
    expect(threaded.input?.features.some((f) => f.name === 'Hex Nut Thread Geometry')).toBe(true);
    expect(threaded.input?.features.some((f) => f.name === 'Bolt Tip Chamfer')).toBe(true);
    expect(threaded.input?.features.some((f) => f.name === 'Hex Nut Entry Chamfer')).toBe(true);
    expect(threaded.input?.features.some((f) => f.name === 'Hex Nut Exit Chamfer')).toBe(true);
    expect(threaded.summaryLines[3]).toContain('Modeled threads');
    expect(threaded.summaryLines[3]).toContain('1.2 mm × 30°');

    const noChamfer = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        partMode: 'bolt-and-nut',
        system: 'metric',
        metricSize: 'M6',
        metricLength: '25',
        modelThreads: false,
        enableChamfer: false,
      },
      { componentId: 'comp-1', idGen: makeIdGen('nochamf') },
    );
    expect(noChamfer.valid).toBe(true);
    expect(noChamfer.input?.features.some((f) => f.name === 'Bolt Tip Chamfer')).toBe(false);
    expect(noChamfer.input?.features.some((f) => f.name === 'Hex Nut Entry Chamfer')).toBe(false);
    expect(noChamfer.summaryLines[3]).toContain('Plain shank/bore');
    expect(noChamfer.summaryLines[3]).toContain('Chamfer Off');

    const badSize = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        system: 'metric',
        metricSize: 'M6',
        enableChamfer: true,
        chamferMode: 'custom',
        chamferSizeMm: 8,
        chamferAngleDeg: 45,
      },
      { componentId: 'comp-1' },
    );
    expect(badSize.valid).toBe(false);
    expect(badSize.errors[0]).toContain('Chamfer size');

    const badAngle = buildParametricPlan(
      BOLT_TOOL_DEFINITION,
      {
        system: 'metric',
        metricSize: 'M6',
        enableChamfer: true,
        chamferMode: 'custom',
        chamferSizeMm: 1.0,
        chamferAngleDeg: 85,
      },
      { componentId: 'comp-1' },
    );
    expect(badAngle.valid).toBe(false);
    expect(badAngle.errors[0]).toContain('Chamfer angle');
  });

  it('generates separate Bolt and Nut plans, mates same nominal size, and formats inches in real time', () => {
    const boltRes = buildParametricPlan(
      BOLT_DEFINITION,
      { system: 'metric', metricSize: 'M6', headStyle: 'hex', metricLength: '25' },
      { componentId: 'comp-1', idGen: makeIdGen('split-bolt') },
    );
    expect(boltRes.valid).toBe(true);
    expect(boltRes.input?.definitionId).toBe('bolt');
    expect(boltRes.input?.name).toContain('Bolt');
    expect(boltRes.summaryLines[2]).toContain('1 body (Bolt)');
    expect(boltRes.input?.features.some((f) => f.name.includes('Nut'))).toBe(false);

    const nutRes = buildParametricPlan(
      NUT_DEFINITION,
      { system: 'metric', metricSize: 'M6', nutStyle: 'hex', nutClearanceMm: 0.2 },
      { componentId: 'comp-1', idGen: makeIdGen('split-nut') },
    );
    expect(nutRes.valid).toBe(true);
    expect(nutRes.input?.definitionId).toBe('nut');
    expect(nutRes.input?.name).toBe('Nut (M6 Hex Nut)');
    expect(nutRes.summaryLines[2]).toContain('1 body (Hex Nut)');
    expect(nutRes.summaryLines[2]).toContain('Bore Ø 6.2 mm');
    expect(nutRes.input?.features.some((f) => f.name.includes('Bolt'))).toBe(false);

    // Same nominal size shares Metric M6 pitch (1.0 mm) & major diameter (6 mm) for clean mating
    expect(boltRes.summaryLines[1]).toContain('Major Ø 6 mm · Pitch 1 mm (ISO Coarse)');
    expect(nutRes.summaryLines[1]).toContain('Major Ø 6 mm · Pitch 1 mm (ISO Coarse)');

    // Inch display mode converts summary dimensions live without altering canonical mm model geometry
    const nutIn = buildParametricPlan(
      NUT_DEFINITION,
      { system: 'metric', metricSize: 'M6', nutStyle: 'hex', nutClearanceMm: 0.2 },
      { componentId: 'comp-1', idGen: makeIdGen('split-nut-in'), displayUnit: 'in' },
    );
    expect(nutIn.valid).toBe(true);
    expect(nutIn.summaryLines[1]).toContain('0.236 in');
    expect(nutIn.summaryLines[2]).toContain('0.244 in');

    // Custom saved templates cloned from Bolt or Nut retain bolt-only / nut-only generation
    const customNutRes = buildParametricPlan(
      { ...NUT_DEFINITION, id: 'custom-nut-1234', builtin: false },
      { system: 'sae', saeSize: '1/4', nutStyle: 'flange', nutClearanceMm: 0.2 },
      { componentId: 'comp-1', idGen: makeIdGen('custom-nut') },
    );
    expect(customNutRes.valid).toBe(true);
    expect(customNutRes.summaryLines[2]).toContain('1 body (Flange Nut)');
    expect(customNutRes.input?.features.some((f) => f.name.includes('Bolt'))).toBe(false);
  });
});
