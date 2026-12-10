import { describe, expect, it } from 'vitest';
import type { ParametricFeatureBuildSpec } from '@3da/core';
import { RUGGED_BOX_DEFINITION, buildParametricPlan, readRuggedDims, screwDims } from './index';

function counter(): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function plan(values: Record<string, number | string | boolean>) {
  return buildParametricPlan(RUGGED_BOX_DEFINITION, values, {
    componentId: 'comp-1',
    instanceId: 'inst-1',
    idGen: counter(),
  });
}

const newBodies = (features: readonly ParametricFeatureBuildSpec[]) =>
  features.filter((f) => f.op === 'new');

describe('Rugged Storage Box with Hardware definition', () => {
  it('builds the 200 x 150 x 100 two-latch box with five M3x40 screws as their own bodies', () => {
    const res = plan({});
    expect(res.valid).toBe(true);
    const features = res.input?.features ?? [];
    // bottom, lid, 2 latch arms, hinge screw, 2 x 2 latch screws
    expect(newBodies(features)).toHaveLength(9);
    expect(res.summaryLines.join(' ')).toContain('5 x M3x40');
    expect(res.summaryLines.join(' ')).toContain('9 bodies');
    expect(res.input?.values).toMatchObject({ iw: 200, il: 150, latches: '2', handle: false });
  });

  it('adds the M3x55 handle screw and grip when the handle is on', () => {
    const res = plan({ handle: true, iw: 120, il: 90, hb: 40, ht: 25, latches: '1', r: 6 });
    expect(res.valid).toBe(true);
    expect(res.summaryLines.join(' ')).toContain('1 x M3x55');
    expect(res.summaryLines.join(' ')).toContain('3 x M3x40');
    expect(newBodies(res.input?.features ?? [])).toHaveLength(8);
  });

  it('has no latch parts and one screw when latches are None', () => {
    const res = plan({ latches: '0', iw: 90, il: 70 });
    expect(res.valid).toBe(true);
    // bottom, lid, hinge screw
    expect(newBodies(res.input?.features ?? [])).toHaveLength(3);
  });

  it('targets the right body for every join and cut (feature chain) with an explicit direction', () => {
    const features = plan({}).input?.features ?? [];
    const seen = new Set<string>();
    for (const f of features) {
      if (f.op !== 'new') {
        expect(f.targetFeatureId, f.name).toBeDefined();
        expect(seen.has(f.targetFeatureId ?? ''), `${f.name} targets an earlier feature`).toBe(
          true,
        );
      }
      expect(f.direction, f.name).toBeDefined();
      seen.add(f.id);
    }
    // each target is used once: a body's chain never forks
    const targets = features
      .map((f) => f.targetFeatureId)
      .filter((t): t is string => t !== undefined);
    expect(new Set(targets).size).toBe(targets.length);
  });

  it('makes the hardware follow the screw parameters', () => {
    const short = plan({ screwLen: 30, iw: 100, il: 80, latches: '1' });
    expect(short.valid).toBe(true);
    const shafts = (short.input?.features ?? []).filter((f) => f.name.endsWith('Shaft'));
    expect(shafts).toHaveLength(3);
    for (const s of shafts) expect(s.distanceMm).toBe(33); // 30 mm shaft + 3 mm head
    const dims = readRuggedDims({ screwLen: 30, screwD: 4 });
    expect(dims.hingeLen).toBe(34);
    expect(screwDims(4)).toMatchObject({ headD: 7, headH: 4, socketAF: 3, holeD: 4.4 });
    const m4 = plan({ screwD: 4 });
    const heads = (m4.input?.sketches ?? []).filter((s) => s.name.endsWith('Head Sketch'));
    expect(heads.length).toBeGreaterThan(0);
    for (const h of heads) expect(h.circles?.[0]?.d).toBe(7);
    expect(m4.summaryLines.join(' ')).toContain('M4x40');
  });

  it('moves hinge and latch parts with the box width', () => {
    const wide = readRuggedDims({ iw: 200 });
    const narrow = readRuggedDims({ iw: 100 });
    expect(wide.x0).toBeGreaterThan(narrow.x0);
    expect(wide.latchCenters[1]).toBeGreaterThan(narrow.latchCenters[1] ?? 0);
    expect(wide.latchCenters[0]).toBeCloseTo(206 * 0.25, 3);
  });

  it('rounds the shell corners with arc profiles and hex sockets with six-sided polygons', () => {
    const res = plan({});
    const sketches = res.input?.sketches ?? [];
    expect(sketches.some((s) => (s.roundedRects?.length ?? 0) > 0)).toBe(true);
    const sockets = sketches.filter((s) => s.name.endsWith('Socket Sketch'));
    expect(sockets).toHaveLength(5);
    for (const s of sockets) expect(s.polygons?.[0]?.sides).toBe(6);
    const square = plan({ r: 0 }).input?.sketches ?? [];
    expect(square.some((s) => (s.roundedRects?.length ?? 0) > 0)).toBe(false);
  });

  it('keeps generated planes at positive offsets on XY, YZ only', () => {
    const planes = plan({}).input?.planes ?? [];
    expect(planes.length).toBeGreaterThan(5);
    for (const p of planes) {
      expect(p.offsetMm).toBeGreaterThan(0);
      expect(['XY', 'YZ']).toContain(p.base);
    }
  });

  it('rejects boxes too narrow or too short for the chosen screws and latches', () => {
    const narrow = plan({ iw: 40, il: 60 });
    expect(narrow.valid).toBe(false);
    expect(narrow.errors.join(' ')).toContain('too narrow');
    const crowded = plan({ iw: 70, il: 60, latches: '2' });
    expect(crowded.valid).toBe(false);
    const flat = plan({ hb: 20, latches: '1' });
    expect(flat.valid).toBe(false);
    const bigRadius = plan({ r: 90 });
    expect(bigRadius.valid).toBe(false);
  });

  it('is deterministic for fixed ids', () => {
    expect(plan({}).input?.features.map((f) => f.name)).toEqual(
      plan({}).input?.features.map((f) => f.name),
    );
  });
});
