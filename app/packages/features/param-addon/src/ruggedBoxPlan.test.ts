import { describe, expect, it } from 'vitest';
import type { ParametricContourBuildSpec, ParametricFeatureBuildSpec } from '@3da/core';
import { RUGGED_BOX_DEFINITION, buildParametricPlan, readRuggedDims, screwDims } from './index';

function contourPoints(c: ParametricContourBuildSpec): { x: number; y: number }[] {
  return [c.start, ...c.segments.slice(0, -1).map((s) => s.to)];
}

function segsCross(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number },
): boolean {
  const ccw = (
    p: { x: number; y: number },
    q: { x: number; y: number },
    r: { x: number; y: number },
  ) => (r.y - p.y) * (q.x - p.x) - (q.y - p.y) * (r.x - p.x);
  return ccw(a, c, d) * ccw(b, c, d) < -1e-6 && ccw(a, b, c) * ccw(a, b, d) < -1e-6;
}

function isSimpleClosedContour(spec: ParametricContourBuildSpec): boolean {
  const pts = contourPoints(spec);
  if (pts.length < 4) return false;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) return false;
    for (let j = i + 2; j < pts.length; j += 1) {
      if (i === 0 && j === pts.length - 1) continue;
      const c = pts[j];
      const d = pts[(j + 1) % pts.length];
      if (!c || !d) return false;
      if (segsCross(a, b, c, d)) return false;
    }
  }
  return true;
}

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
  it('builds the 200 x 150 x 100 two-latch box with 2 aligned hinges, 6 M3x40 screws, and 6 hex nuts', () => {
    const res = plan({});
    expect(res.valid).toBe(true);
    const features = res.input?.features ?? [];
    expect(newBodies(features)).toHaveLength(16);
    expect(res.summaryLines.join(' ')).toContain('2 hinges');
    expect(res.summaryLines.join(' ')).toContain('6 x M3x40');
    expect(res.summaryLines.join(' ')).toContain('6 hex nuts');
    expect(res.summaryLines.join(' ')).toContain('16 bodies');
    expect(res.input?.values).toMatchObject({
      iw: 200,
      il: 150,
      cornerStyle: 'rounded',
      r: 8,
      edgeChamfer: 2,
      reinforcedCorners: true,
      gussets: true,
      centerHinge: false,
      latches: '2',
      handle: false,
      nuts: true,
      threadedInserts: false,
    });
  });

  it('replaces two bottom latch screws with 2 x M3x55 front handle screws plus optional center hinge and inserts', () => {
    const withHandle = plan({
      handle: true,
      centerHinge: true,
      nuts: true,
      threadedInserts: true,
    });
    expect(withHandle.valid).toBe(true);
    const sum = withHandle.summaryLines.join(' ');
    expect(sum).toContain('3 hinges');
    expect(sum).toContain('5 x M3x40, 2 x M3x55 = 7 screws');
    expect(sum).toContain('7 hex nuts');
    expect(sum).toContain('7 threaded inserts');
    // 2 shells + 2 latch arms + 1 front handle + 7 screws + 7 nuts + 7 inserts = 26
    expect(newBodies(withHandle.input?.features ?? [])).toHaveLength(26);
    const handleNames = (withHandle.input?.features ?? []).map((f) => f.name);
    expect(handleNames).toContain('Handle Left Screw Head');
    expect(handleNames).toContain('Handle Right Screw Head');
    expect(handleNames).toContain('Hinge 3 Lug Bottom');
  });

  it('has no latch parts and one hinge screw when latches are None', () => {
    const res = plan({ latches: '0', nuts: false, iw: 90, il: 70 });
    expect(res.valid).toBe(true);
    expect(newBodies(res.input?.features ?? [])).toHaveLength(3);
  });

  it('targets the live body feature id for every join, loft-join and cut with explicit directions', () => {
    const features = plan({ handle: true, threadedInserts: true }).input?.features ?? [];
    const liveBodies = new Set<string>();
    for (const f of features) {
      if (f.op === 'new') {
        liveBodies.add(f.id);
      } else {
        expect(f.targetFeatureId, f.name).toBeDefined();
        expect(liveBodies.has(f.targetFeatureId ?? ''), `${f.name} targets a live body`).toBe(true);
        if (f.op === 'cut' && f.kind !== 'loft') {
          liveBodies.delete(f.targetFeatureId ?? '');
          liveBodies.add(f.id);
        }
      }
      if (f.kind !== 'loft') expect(f.direction, f.name).toBeDefined();
    }
    expect(liveBodies.size).toBe(23);
  });

  it('makes the hardware follow the screw parameters', () => {
    const short = plan({ screwLen: 30, iw: 100, il: 80, latches: '1', nuts: false });
    expect(short.valid).toBe(true);
    const shafts = (short.input?.features ?? []).filter((f) => f.name.endsWith('Shaft'));
    expect(shafts).toHaveLength(3);
    for (const s of shafts) expect(s.distanceMm).toBe(33);
    const dims = readRuggedDims({ screwLen: 30, screwD: 4 });
    expect(dims.hingeLen).toBe(26);
    expect(screwDims(4)).toMatchObject({
      headD: 7,
      headH: 4,
      socketAF: 3,
      holeD: 4.4,
      nutAF: 7,
      nutH: 3.2,
      insertOD: 5.6,
      insertLen: 5,
    });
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
    expect(wide.hingeCenters).toEqual(wide.latchCenters);
  });

  it('supports rounded, chamfered, and square corner styles with matching inner cavities', () => {
    const rounded = plan({ cornerStyle: 'rounded', r: 10, t: 3, edgeChamfer: 0 });
    const rCav = rounded.input?.sketches.find((s) => s.name === 'Bottom Cavity Sketch');
    expect(rCav?.roundedRects?.[0]?.r).toBe(7);

    const chamfered = plan({ cornerStyle: 'chamfered', cornerChamfer: 12, t: 3, edgeChamfer: 3 });
    expect(chamfered.valid).toBe(true);
    const cShell = chamfered.input?.sketches.find((s) => s.name === 'Bottom Shell Sketch');
    const cCav = chamfered.input?.sketches.find((s) => s.name === 'Bottom Cavity Sketch');
    expect(cShell?.chamferedRects?.[0]?.c).toBe(12);
    expect(cCav?.chamferedRects?.[0]?.c).toBeCloseTo(12 - 3 * (2 - Math.SQRT2), 3);

    const square = plan({ cornerStyle: 'square', edgeChamfer: 0 });
    expect(square.valid).toBe(true);
    expect(square.input?.sketches.some((s) => (s.roundedRects?.length ?? 0) > 0)).toBe(false);
    expect(square.input?.sketches.some((s) => (s.chamferedRects?.length ?? 0) > 0)).toBe(false);

    const zeroR = plan({ cornerStyle: 'rounded', r: 0, edgeChamfer: 0 }).input?.sketches ?? [];
    expect(zeroR.some((s) => (s.roundedRects?.length ?? 0) > 0)).toBe(false);
  });

  it('builds top/bottom edge chamfers, seam lips, and lid/bottom angle breaks as ruled lofts when enabled', () => {
    const withBevel = plan({
      edgeChamfer: 2.5,
      lip: false,
      lidAngleBreak: false,
      bottomAngleBreak: false,
    });
    const bevelLofts = (withBevel.input?.features ?? []).filter((f) => f.kind === 'loft');
    expect(bevelLofts).toHaveLength(2);
    expect(bevelLofts[0]).toMatchObject({ name: 'Bottom Edge Chamfer', op: 'new', ruled: true });
    expect(bevelLofts[1]).toMatchObject({ name: 'Top Edge Chamfer', op: 'add', ruled: true });

    const flat = plan({
      edgeChamfer: 0,
      lip: false,
      lidAngleBreak: false,
      bottomAngleBreak: false,
    });
    expect((flat.input?.features ?? []).filter((f) => f.kind === 'loft')).toHaveLength(0);

    const full = plan({
      lip: true,
      lipHeight: 7,
      lipDepth: 2.5,
      lidAngleBreak: true,
      lidBreakHeight: 14,
      lidBreakInset: 9,
      bottomAngleBreak: true,
      bottomBreakHeight: 13,
      bottomBreakInset: 7.5,
    });
    expect(full.valid).toBe(true);
    const fullFeats = full.input?.features ?? [];
    expect(fullFeats.some((f) => f.name === 'Bottom Seam Lip Taper' && f.kind === 'loft')).toBe(
      true,
    );
    expect(fullFeats.some((f) => f.name === 'Top Seam Lip Taper' && f.kind === 'loft')).toBe(true);
    expect(fullFeats.some((f) => f.name === 'Lid Angle Break' && f.kind === 'loft')).toBe(true);
    expect(
      fullFeats.some(
        (f) => f.name === 'Top Cavity Angle Break' && f.kind === 'loft' && f.op === 'cut',
      ),
    ).toBe(true);
    expect(fullFeats.some((f) => f.name === 'Bottom Angle Break' && f.kind === 'loft')).toBe(true);
    expect(
      fullFeats.some(
        (f) => f.name === 'Bottom Cavity Angle Break' && f.kind === 'loft' && f.op === 'cut',
      ),
    ).toBe(true);
    expect(full.summaryLines.join(' ')).toContain('seam lip 7x2.5 mm');
    expect(full.summaryLines.join(' ')).toContain('lid break 14x9 mm');
    expect(full.summaryLines.join(' ')).toContain('bottom break 13x7.5 mm');

    // Bottom catch & hinge gusset contours stay simple closed polygons touching Z = 0 at the bottom break inset
    const botCatchSketch = full.input?.sketches.find((s) => s.name === 'Catch Gusset 1 Sketch');
    const botCatchContour = botCatchSketch?.contours?.[0];
    const botHingeSketch = full.input?.sketches.find(
      (s) => s.name === 'Hinge Gusset Bottom 1 Sketch',
    );
    const botHingeContour = botHingeSketch?.contours?.[0];
    if (!botCatchContour || !botHingeContour) throw new Error('Expected bottom gusset contours');
    expect(isSimpleClosedContour(botCatchContour)).toBe(true);
    expect(isSimpleClosedContour(botHingeContour)).toBe(true);
    const catchFloorXs = contourPoints(botCatchContour)
      .filter((p) => p.y === 0)
      .map((p) => p.x);
    expect(Math.max(...catchFloorXs)).toBeCloseTo(8, 2);

    // Bottom reinforced corners start above bottomBreakHeight (13 mm)
    const botReinforced = fullFeats.find((f) => f.name === 'Bottom Reinforced Corners');
    expect(botReinforced?.distanceMm).toBe(60 - 13);

    // Latch arms and hinge lugs shift outward past lipDepth
    const lipArm = full.input?.sketches.find((s) => s.name === 'Latch Arm 1 Sketch');
    const armContour = lipArm?.contours?.[0];
    const armPts = armContour ? contourPoints(armContour) : [];
    const lipMaxY = Math.max(...armPts.map((p) => p.x));
    expect(lipMaxY).toBeLessThan(-2.5);
  });

  it('emits 4 reinforced corner contours and upright latch/hinge gussets when enabled', () => {
    const res = plan({
      cornerStyle: 'chamfered',
      cornerChamfer: 12,
      reinforcedCorners: true,
      gussets: true,
      gussetThick: 4.5,
      gussetDepth: 4,
      latches: '2',
    });
    expect(res.valid).toBe(true);
    const botBumpers = res.input?.sketches.find(
      (s) => s.name === 'Bottom Reinforced Corners Sketch',
    );
    const topBumpers = res.input?.sketches.find((s) => s.name === 'Top Reinforced Corners Sketch');
    expect(botBumpers?.contours).toHaveLength(4);
    expect(topBumpers?.contours).toHaveLength(4);

    const feats = res.input?.features ?? [];
    expect(feats.some((f) => f.name.includes('Bottom Gussets'))).toBe(false);
    expect(feats.some((f) => f.name.includes('Top Gussets'))).toBe(false);
    const latchGussets = feats.filter(
      (f) => f.name.startsWith('Latch Gusset ') || f.name.startsWith('Catch Gusset '),
    );
    const hingeGussets = feats.filter((f) => f.name.startsWith('Hinge Gusset '));
    expect(latchGussets).toHaveLength(8);
    for (const gf of latchGussets) expect(gf.distanceMm).toBe(4.5);
    expect(hingeGussets.length).toBeGreaterThanOrEqual(6);
    expect(res.summaryLines.join(' ')).toContain('latch & hinge gussets 4.5x4 mm');

    // Follow latch count, clip style, front handle mounts, and screw diameter on a wide 1-latch box
    const oneClip = plan({
      latches: '1',
      latchStyle: 'clip',
      handle: true,
      screwD: 4,
      iw: 220,
      il: 120,
      hb: 40,
      ht: 32,
    });
    expect(oneClip.valid).toBe(true);
    const clipFeats = oneClip.input?.features ?? [];
    expect(clipFeats.filter((f) => f.name.startsWith('Latch Gusset '))).toHaveLength(2);
    expect(clipFeats.filter((f) => f.name.startsWith('Catch Gusset '))).toHaveLength(2);
    expect(clipFeats.some((f) => f.name === 'Handle Mount Ears')).toBe(true);
    expect(oneClip.summaryLines.join(' ')).toContain('2 x M4x55');

    // Zero latches omits latch gussets while keeping rear hinge gussets
    const noLatch = plan({ latches: '0', iw: 90, il: 70 });
    expect(noLatch.valid).toBe(true);
    expect(noLatch.input?.features.some((f) => f.name.startsWith('Latch Gusset '))).toBe(false);
    expect(noLatch.input?.features.some((f) => f.name.startsWith('Hinge Gusset '))).toBe(true);

    // Legacy Q-098 values with gussetHeight load and build cleanly
    const legacy = plan({ gussets: true, gussetThick: 3, gussetHeight: 14 });
    expect(legacy.valid).toBe(true);

    const bare = plan({ reinforcedCorners: false, gussets: false });
    expect(
      bare.input?.features.some((f) => f.name.includes('Reinforced') || f.name.includes('Gusset')),
    ).toBe(false);
    expect(bare.input?.features.some((f) => f.name === 'Catch Ears')).toBe(true);
    expect(bare.input?.features.some((f) => f.name === 'Latch Ears')).toBe(true);
  });

  it('keeps generated planes at positive offsets on XY, XZ, YZ', () => {
    const planes = plan({}).input?.planes ?? [];
    expect(planes.length).toBeGreaterThan(5);
    for (const p of planes) {
      expect(p.offsetMm).toBeGreaterThan(0);
      expect(['XY', 'XZ', 'YZ']).toContain(p.base);
    }
  });

  it('rejects invalid box, screw, corner, edge chamfer, and gusset combinations', () => {
    expect(plan({ iw: 40, il: 60 }).valid).toBe(false);
    expect(plan({ iw: 70, il: 60, latches: '2' }).valid).toBe(false);
    expect(plan({ hb: 20, latches: '1' }).valid).toBe(false);
    expect(plan({ r: 90 }).valid).toBe(false);

    const badChamfer = plan({ edgeChamfer: 6, t: 3 });
    expect(badChamfer.valid).toBe(false);
    expect(badChamfer.errors.join(' ')).toContain('Top/bottom chamfer');

    const badGussetW = plan({ gussets: true, gussetThick: 12 });
    expect(badGussetW.valid).toBe(false);
    expect(badGussetW.errors.join(' ')).toContain('Gusset rib width');

    const badGussetD = plan({ gussets: true, gussetDepth: 10 });
    expect(badGussetD.valid).toBe(false);
    expect(badGussetD.errors.join(' ')).toContain('Gusset rib depth');

    const wideRibOnShortScrew = plan({ gussets: true, gussetThick: 8, screwLen: 16, latches: '1' });
    expect(wideRibOnShortScrew.valid).toBe(false);
    expect(wideRibOnShortScrew.errors.join(' ')).toContain('Gusset rib width');

    const badLipH = plan({ lip: true, lipHeight: 25 });
    expect(badLipH.valid).toBe(false);
    expect(badLipH.errors.join(' ')).toContain('Lip height');

    const lipCrowdsBreak = plan({
      lip: true,
      lipHeight: 16,
      lidAngleBreak: true,
      lidBreakHeight: 28,
      ht: 40,
    });
    expect(lipCrowdsBreak.valid).toBe(false);
    expect(lipCrowdsBreak.errors.join(' ')).toContain('Seam lip overlaps');

    const badBreakInset = plan({
      lidAngleBreak: true,
      lidBreakInset: 28,
      iw: 50,
      il: 50,
      latches: '0',
    });
    expect(badBreakInset.valid).toBe(false);
    expect(badBreakInset.errors.join(' ')).toContain('Angle break inset');

    const badBotBreakH = plan({
      bottomAngleBreak: true,
      bottomBreakHeight: 45,
      hb: 80,
    });
    expect(badBotBreakH.valid).toBe(false);
    expect(badBotBreakH.errors.join(' ')).toContain('Bottom angle break height');

    const botBreakHitsLatch = plan({
      bottomAngleBreak: true,
      bottomBreakHeight: 38,
      hb: 55,
      latches: '2',
      latchStyle: 'draw',
    });
    expect(botBreakHitsLatch.valid).toBe(false);
    expect(botBreakHitsLatch.errors.join(' ')).toContain('Bottom angle break height overlaps');

    const badBotInset = plan({
      bottomAngleBreak: true,
      bottomBreakInset: 28,
      iw: 50,
      il: 50,
      latches: '0',
    });
    expect(badBotInset.valid).toBe(false);
    expect(badBotInset.errors.join(' ')).toContain('Bottom angle break inset');

    const cornerHitsLatch = plan({
      cornerStyle: 'chamfered',
      cornerChamfer: 30,
      iw: 200,
      latches: '2',
    });
    expect(cornerHitsLatch.valid).toBe(false);
    expect(cornerHitsLatch.errors.join(' ')).toMatch(/overlap/i);
  });

  it('models distinct real contoured draw and clip latch shapes with two screws per latch', () => {
    const drawRes = plan({
      latchStyle: 'draw',
      latchThickness: 8,
      latchTabLength: 9,
      drawLeverOffset: 6,
    });
    const clipRes = plan({
      latchStyle: 'clip',
      latchThickness: 7.5,
      latchTabLength: 8,
      clipSnapClearance: 2.4,
    });
    expect(drawRes.valid).toBe(true);
    expect(clipRes.valid).toBe(true);

    const drawSketch = drawRes.input?.sketches.find((s) => s.name === 'Latch Arm 1 Sketch');
    const clipSketch = clipRes.input?.sketches.find((s) => s.name === 'Latch Arm 1 Sketch');
    const drawContour = drawSketch?.contours?.[0];
    const clipContour = clipSketch?.contours?.[0];
    if (!drawContour || !clipContour) throw new Error('Expected latch arm contours');
    expect(isSimpleClosedContour(drawContour)).toBe(true);
    expect(isSimpleClosedContour(clipContour)).toBe(true);

    // Draw projects further forward (-Y) than Clip and wraps above pT (67 + 1.7 + 3.4 = 72.1)
    const drawPts = contourPoints(drawContour);
    const clipPts = contourPoints(clipContour);
    expect(Math.min(...drawPts.map((p) => p.x))).toBeLessThan(Math.min(...clipPts.map((p) => p.x)));
    expect(Math.max(...drawPts.map((p) => p.y))).toBeGreaterThan(
      Math.max(...clipPts.map((p) => p.y)),
    );

    // Draw cuts its closed pivot at pB (45); Clip cuts its closed pivot at pT (67)
    const drawHole = drawRes.input?.sketches.find((s) => s.name === 'Latch Arm 1 Holes Sketch');
    const clipHole = clipRes.input?.sketches.find((s) => s.name === 'Latch Arm 1 Holes Sketch');
    expect(drawHole?.circles).toHaveLength(1);
    expect(clipHole?.circles).toHaveLength(1);
    expect(drawHole?.circles?.[0]?.y).toBeCloseTo(45, 2);
    expect(clipHole?.circles?.[0]?.y).toBeCloseTo(67, 2);

    // Pull tab parameter extends bottom of latch and clip snap clearance changes C-claw throat
    const tallTab = plan({ latchStyle: 'clip', latchTabLength: 14 });
    const tallContour = tallTab.input?.sketches.find((s) => s.name === 'Latch Arm 1 Sketch')
      ?.contours?.[0];
    if (!tallContour) throw new Error('Expected tall latch contour');
    const tallPts = contourPoints(tallContour);
    expect(Math.min(...tallPts.map((p) => p.y))).toBeLessThan(Math.min(...clipPts.map((p) => p.y)));

    // Both styles emit two screw bodies per latch (plus 2 hinge screws = 6 total)
    expect(drawRes.summaryLines.join(' ')).toContain('6 x M3x40');
    expect(clipRes.summaryLines.join(' ')).toContain('6 x M3x40');
    expect(clipRes.summaryLines.join(' ')).toContain('2 latch arms (clip)');
  });

  it('rejects out-of-range latch thickness, pull tab floor collision, draw offset, and clip gap', () => {
    expect(plan({ latchThickness: 2 }).errors.join(' ')).toContain('Latch thickness');
    expect(plan({ latchTabLength: 2 }).errors.join(' ')).toContain('Latch pull tab length');
    expect(plan({ latchStyle: 'draw', drawLeverOffset: 12 }).errors.join(' ')).toContain(
      'Draw lever offset',
    );
    expect(plan({ latchStyle: 'clip', clipSnapClearance: 5 }).errors.join(' ')).toContain(
      'Clip snap opening',
    );
    expect(plan({ hb: 26, latchStyle: 'draw', latchTabLength: 16 }).errors.join(' ')).toContain(
      'below the bottom of the box',
    );
  });

  it('keeps all presets valid and deterministic for fixed ids', () => {
    for (const preset of RUGGED_BOX_DEFINITION.presets ?? []) {
      const res = plan(preset.values);
      expect(res.valid, preset.id).toBe(true);
    }
    expect(plan({}).input?.features.map((f) => f.name)).toEqual(
      plan({}).input?.features.map((f) => f.name),
    );
  });
});
