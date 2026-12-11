import { describe, expect, it } from 'vitest';
import {
  PARAMETRIC_ENCLOSURE_DEFINITION,
  buildParametricPlan,
  evaluateParametricEnclosure,
} from '../index';

describe('Parametric Enclosure pure engine (Section 9)', () => {
  it('reproduces Section 9.3 worked example cut-list dimensions accurately', () => {
    const evalRes = evaluateParametricEnclosure({
      W: 700,
      D: 600,
      H: 800,
      t: 18.3,
      dadoDepthRatio: 6 / 18.3,
      joinery: 'dado',
      layout: 'sidesThrough',
      backType: 'rabbet',
      backT: 5.6,
      doorStyle: 'french',
      hingeFdFull: 11,
      hingeCupC: 5,
      hingePlateH: 0,
      centerGap: 3,
    });

    const side = evalRes.cutList.find((r) => r.id === 'side-left');
    const top = evalRes.cutList.find((r) => r.id === 'top');
    const back = evalRes.cutList.find((r) => r.id === 'back');
    const door = evalRes.cutList.find((r) => r.id === 'door-left');

    expect(side?.lengthMm).toBeCloseTo(800, 1);
    expect(side?.widthMm).toBeCloseTo(600, 1);
    expect(top?.widthMm).toBeCloseTo(675.4, 1);
    expect(top?.lengthMm).toBeCloseTo(600, 1);
    expect(back?.widthMm).toBeCloseTo(680.7, 0);
    expect(back?.lengthMm).toBeCloseTo(780.7, 0);
    expect(door?.widthMm).toBeCloseTo(346.2, 1);
    expect(door?.lengthMm).toBeCloseTo(795.4, 1);
    expect(evalRes.doorMeta.hingeCountPerLeaf).toBe(2);
    expect(
      evalRes.bom.hardware.some(
        (h) => h.item.includes('Euro 35mm hinges') && h.qtyLabel === '4 ea',
      ),
    ).toBe(true);
  });

  it('expands carcass around payload in inside dimensionMode and honors per-panel t override', () => {
    const inside = evaluateParametricEnclosure({
      dimensionMode: 'inside',
      W: 500,
      D: 450,
      H: 550,
      payloadSideClear: 25,
      payloadTopClear: 40,
      payloadFrontBackClear: 25,
      t: 18.26,
      topBottomTOverride: 12.0,
      backType: 'rabbet',
      backT: 5.6,
    });

    expect(inside.carcassDims.W).toBeCloseTo(500 + 50 + 2 * 18.26, 2);
    expect(inside.carcassDims.H).toBeCloseTo(550 + 40 + 2 * 12.0, 2);
    const side = inside.cutList.find((r) => r.id === 'side-left');
    const top = inside.cutList.find((r) => r.id === 'top');
    expect(side?.thicknessMm).toBeCloseTo(18.26, 2);
    expect(top?.thicknessMm).toBeCloseTo(12.0, 2);
  });

  it('supports drawer base sizing (side -25.4 / under -42), Blum width+1 hinge rule, and CSV output', () => {
    const baseEval = evaluateParametricEnclosure({
      W: 700,
      D: 600,
      H: 760,
      t: 18.26,
      doorStyle: 'fullOverlay',
      baseEnabled: true,
      baseHeight: 380,
      drawerCount: 2,
      drawerSlide: 'side',
      drawerSlideLen: 450,
      casterCount: 4,
      casterRatingKg: 50,
    });
    expect(baseEval.doorMeta.hingeCountPerLeaf).toBe(4); // 3 (>6 kg) + 1 (>600 mm width)
    expect(baseEval.drawerMeta.drawerOuterW).toBeCloseTo(700 - 2 * 18.26 - 25.4, 1);

    const underEval = evaluateParametricEnclosure({
      W: 700,
      D: 600,
      H: 760,
      t: 18.26,
      baseEnabled: true,
      drawerSlide: 'under',
    });
    expect(underEval.drawerMeta.drawerOuterW).toBeCloseTo(700 - 2 * 18.26 - 42.0, 1);
    expect(baseEval.csvText).toContain('id,name,qty,L_mm,W_mm,t_mm,L_in,W_in,t_in');
    expect(baseEval.csvText).toContain('Drawer slides (side-mount)');
  });

  it('enforces Section 9.4 validators and blocks Generate when errors exist', () => {
    const badDado = buildParametricPlan(
      PARAMETRIC_ENCLOSURE_DEFINITION,
      { dadoDepthRatio: 0.65, joinery: 'dado' },
      { componentId: 'comp-1' },
    );
    expect(badDado.valid).toBe(false);
    expect(badDado.input).toBeNull();
    expect(badDado.errors.some((e) => e.includes('Dado depth'))).toBe(true);

    const badSlot = buildParametricPlan(
      PARAMETRIC_ENCLOSURE_DEFINITION,
      { joinery: 'tabSlot', t: 5.6, bitDia: 6.35, relief: 'dogbone' },
      { componentId: 'comp-1' },
    );
    expect(badSlot.valid).toBe(false);
    expect(badSlot.errors.some((e) => e.includes('Slot vs bit'))).toBe(true);

    const badCaster = buildParametricPlan(
      PARAMETRIC_ENCLOSURE_DEFINITION,
      { baseEnabled: true, payloadWeightKg: 120, casterCount: 4, casterRatingKg: 20 },
      { componentId: 'comp-1' },
    );
    expect(badCaster.valid).toBe(false);
    expect(badCaster.errors.some((e) => e.includes('Caster load'))).toBe(true);

    const badSheet = buildParametricPlan(
      PARAMETRIC_ENCLOSURE_DEFINITION,
      { W: 1500, H: 1500, sheetW: 1220, sheetH: 2440 },
      { componentId: 'comp-1' },
    );
    expect(badSheet.valid).toBe(false);
    expect(badSheet.errors.some((e) => e.includes('Sheet size'))).toBe(true);
  });

  it('emits valid 3D geometry specs for default 3D printer cabinet and drawer-base preset', () => {
    const plan = buildParametricPlan(
      PARAMETRIC_ENCLOSURE_DEFINITION,
      {},
      { componentId: 'comp-1' },
    );
    expect(plan.valid).toBe(true);
    expect(plan.input).not.toBeNull();
    const thickWallGland = evaluateParametricEnclosure({ glandFace: 'left', glandThread: 'M20' });
    expect(
      thickWallGland.issues.some((i) => i.rule === 'Gland wall' && i.level === 'warning'),
    ).toBe(true);
    const names = (plan.input?.features ?? []).map((f) => f.name);
    expect(names).toContain('Left Side');
    expect(names).toContain('Door Leaf (Left)');
    expect(names).toContain('Glazing (Cast Acrylic)');

    const basePreset = PARAMETRIC_ENCLOSURE_DEFINITION.presets?.[1]?.values ?? {};
    const basePlan = buildParametricPlan(PARAMETRIC_ENCLOSURE_DEFINITION, basePreset, {
      componentId: 'comp-1',
    });
    expect(basePlan.valid).toBe(true);
    expect((basePlan.input?.features ?? []).some((f) => f.name === 'Base Caster 1')).toBe(true);
  });

  it('computes Single door leaf sizing, left/right hinge cups, glazed EU hinge count, and BOM', () => {
    const leftEval = evaluateParametricEnclosure({
      W: 600,
      D: 550,
      H: 760,
      t: 18.26,
      doorStyle: 'single',
      doorOverlayMode: 'fullOverlay',
      hingeSide: 'left',
      hingeFdFull: 11,
      hingeCupC: 5,
      hingePlateH: 0,
      latchType: 'magnet',
      doorHandle: true,
      windowEnabled: false,
    });
    expect(leftEval.doorMeta.leafCount).toBe(1);
    expect(leftEval.doorMeta.leafW).toBeCloseTo(600 - 2 * 18.26 + 32, 1);
    expect(leftEval.doorMeta.leafH).toBeCloseTo(760 - 2 * 18.26 + 32, 1);
    expect(leftEval.doorMeta.hingeCountPerLeaf).toBe(2);
    const leftDoor = leftEval.panels.find((p) => p.id === 'door-single');
    const leftCupX = leftDoor?.cutouts.find((c) => c.kind === 'hingeCup')?.cx ?? 0;
    expect(leftCupX).toBeCloseTo(5 + 17.5, 1);

    const rightEval = evaluateParametricEnclosure({
      W: 600,
      D: 550,
      H: 760,
      t: 18.26,
      doorStyle: 'single',
      doorOverlayMode: 'inset',
      hingeSide: 'right',
      reveal: 2.5,
      windowEnabled: true,
      windowFace: 'door',
      windowW: 400,
      windowH: 520,
      windowMaterial: 'glass',
      windowT: 6.35,
    });
    expect(rightEval.doorMeta.leafW).toBeCloseTo(600 - 2 * 18.26 - 5, 1);
    const rightDoor = rightEval.panels.find((p) => p.id === 'door-single');
    const rightCupX = rightDoor?.cutouts.find((c) => c.kind === 'hingeCup')?.cx ?? 0;
    expect(rightCupX).toBeCloseTo(rightEval.doorMeta.leafW - 22.5, 1);
    expect(rightEval.doorMeta.recommendedHingesPerLeaf).toBeGreaterThanOrEqual(3); // EU glazed threshold
    expect(
      rightEval.issues.some((i) => i.rule === 'Door swing' && i.message.includes('right-hinged')),
    ).toBe(true);
    expect(
      rightEval.bom.hardware.some((h) => h.item === 'Door handle / pull' && h.qtyLabel === '1 ea'),
    ).toBe(true);
    expect(
      rightEval.bom.hardware.some(
        (h) => h.item === 'magnet catch / latch' && h.qtyLabel === '1 ea',
      ),
    ).toBe(true);

    const singlePlan = buildParametricPlan(
      PARAMETRIC_ENCLOSURE_DEFINITION,
      PARAMETRIC_ENCLOSURE_DEFINITION.presets?.[4]?.values ?? {},
      { componentId: 'comp-1' },
    );
    expect(singlePlan.valid).toBe(true);
    expect((singlePlan.input?.features ?? []).some((f) => f.name === 'Door Leaf')).toBe(true);
    expect((singlePlan.input?.features ?? []).some((f) => f.name === 'Door Leaf Pull')).toBe(true);
  });

  it('computes 2-panel Sliding bypass math, track rails, glazing weight, and all sliding validators', () => {
    const slideEval = evaluateParametricEnclosure({
      W: 800,
      D: 600,
      H: 760,
      t: 18.26,
      topBottomTOverride: 21,
      doorStyle: 'sliding',
      slidingTrackType: 'woodDado',
      slidingTopGrooveMm: 10,
      slidingBottomGrooveMm: 5,
      slidingGrooveClearMm: 1.5,
      slidingOverlapMm: 25,
      slidingGrooveWebMm: 6,
      slidingPanelMaterial: 'acrylic',
      slidingPanelT: 6,
      slidingFingerPull: 'routedCup',
      windowEnabled: false,
      baseEnabled: true,
      casterCount: 4,
      casterRatingKg: 60,
    });
    const wi = 800 - 2 * 18.26;
    const hi = 760 - 2 * 21;
    expect(slideEval.doorMeta.isSliding).toBe(true);
    expect(slideEval.doorMeta.hingeCountPerLeaf).toBe(0);
    expect(slideEval.doorMeta.slidingPanelW).toBeCloseTo((wi + 25) / 2, 1);
    expect(slideEval.doorMeta.slidingPanelH).toBeCloseTo(hi + 10 - 2, 1);
    expect(slideEval.doorMeta.slidingTopEngagementMm).toBeCloseTo(3, 1);
    expect(slideEval.doorMeta.slidingGrooveW).toBeCloseTo(7.5, 1);
    expect(slideEval.cutList.some((r) => r.id === 'sliding-left')).toBe(true);
    expect(slideEval.cutList.some((r) => r.id === 'sliding-track-top' && r.widthMm > 20)).toBe(
      true,
    );
    expect(slideEval.bom.glazingCount).toBe(2);
    expect(slideEval.bom.glazingWeightKg).toBeGreaterThan(3);
    expect(slideEval.bom.hardware.some((h) => h.item.includes('Euro 35mm hinges'))).toBe(false);
    expect(
      slideEval.bom.hardware.some(
        (h) => h.item === 'Sliding finger pulls' && h.qtyLabel === '2 ea',
      ),
    ).toBe(true);
    expect(
      slideEval.issues.some((i) => i.rule === 'Sliding opening access' && i.level === 'info'),
    ).toBe(true);

    const badSliding = evaluateParametricEnclosure({
      W: 800,
      D: 600,
      H: 760,
      t: 18.26,
      doorStyle: 'sliding',
      slidingOverlapMm: 10,
      slidingTopGrooveMm: 6,
      slidingBottomGrooveMm: 5,
      slidingGrooveClearMm: 0,
      slidingGrooveWebMm: 2,
    });
    expect(badSliding.issues.some((i) => i.rule === 'Sliding overlap' && i.level === 'error')).toBe(
      true,
    );
    expect(
      badSliding.issues.some((i) => i.rule === 'Sliding lift-in groove' && i.level === 'error'),
    ).toBe(true);
    expect(
      badSliding.issues.some((i) => i.rule === 'Sliding groove width' && i.level === 'error'),
    ).toBe(true);
    expect(
      badSliding.issues.some((i) => i.rule === 'Sliding groove web' && i.level === 'error'),
    ).toBe(true);

    const tooDeepDado = evaluateParametricEnclosure({
      W: 800,
      D: 600,
      H: 760,
      t: 18.26,
      doorStyle: 'sliding',
      slidingTrackType: 'woodDado',
      slidingTopGrooveMm: 10,
    });
    expect(
      tooDeepDado.issues.some((i) => i.rule === 'Sliding groove depth' && i.level === 'error'),
    ).toBe(true);

    const slidePlan = buildParametricPlan(
      PARAMETRIC_ENCLOSURE_DEFINITION,
      PARAMETRIC_ENCLOSURE_DEFINITION.presets?.[5]?.values ?? {},
      { componentId: 'comp-1' },
    );
    expect(slidePlan.valid).toBe(true);
    expect(
      (slidePlan.input?.features ?? []).some((f) => f.name === 'Sliding Panel (Left / Front)'),
    ).toBe(true);
    expect(
      (slidePlan.input?.features ?? []).some((f) => f.name === 'Top Panel Sliding Track Grooves'),
    ).toBe(true);
  });
});
