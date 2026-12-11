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
});
