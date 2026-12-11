import { describe, expect, it } from 'vitest';
import {
  CASE_WITH_INSERTS_DEFINITION,
  RUGGED_BOX_DEFINITION,
  buildParametricPlan,
  type BoxSealPlacement,
  type BoxSealProfile,
  type BoxWindowInsertType,
  type BoxWindowSide,
} from './index';

describe('Parametric box window inserts and case/lid seals', () => {
  it('keeps Rugged Storage Box and Case with Inserts unchanged when window and seal are disabled', () => {
    const rugged = buildParametricPlan(RUGGED_BOX_DEFINITION, {}, { componentId: 'comp-1' });
    expect(rugged.valid).toBe(true);
    const rNames = (rugged.input?.features ?? []).map((f) => f.name);
    expect(rNames.some((n) => n.includes('Window'))).toBe(false);
    expect(rNames.some((n) => n.includes('Seal'))).toBe(false);

    const kase = buildParametricPlan(CASE_WITH_INSERTS_DEFINITION, {}, { componentId: 'comp-1' });
    expect(kase.valid).toBe(true);
    expect(kase.input?.features).toHaveLength(7);
    expect(kase.summaryLines[1]).toContain('3 bodies');
  });

  it('builds valid window openings across all 6 sides and all 3 insert types on Rugged Box and Case', () => {
    const sides: readonly BoxWindowSide[] = ['lid', 'front', 'back', 'left', 'right', 'bottom'];
    const types: readonly BoxWindowInsertType[] = ['clear-recess', 'solid-panel', 'none'];
    for (const side of sides) {
      for (const insertType of types) {
        const w = side === 'lid' || side === 'bottom' ? 60 : 40;
        const h = side === 'lid' || side === 'bottom' ? 40 : 18;
        const r = buildParametricPlan(
          RUGGED_BOX_DEFINITION,
          {
            latches: '0',
            windowEnabled: true,
            windowSide: side,
            windowWidth: w,
            windowHeight: h,
            windowInsertType: insertType,
            lip: side === 'lid' ? true : false,
          },
          { componentId: 'comp-1' },
        );
        expect(r.valid, `Rugged side=${side} type=${insertType}: ${r.errors.join(',')}`).toBe(true);
        const fNames = (r.input?.features ?? []).map((f) => f.name);
        expect(fNames).toContain('Window Opening Cut');
        expect(fNames.includes('Window Recess Rabbet')).toBe(insertType === 'clear-recess');
        expect(fNames.some((n) => n === 'Window Clear Panel' || n === 'Window Solid Panel')).toBe(
          insertType !== 'none',
        );

        const k = buildParametricPlan(
          CASE_WITH_INSERTS_DEFINITION,
          {
            H_base: 42,
            H_lid: 12,
            lid_top: 2.4,
            windowEnabled: true,
            windowSide: side,
            windowWidth: 26,
            windowHeight: 12,
            windowInsertType: insertType,
          },
          { componentId: 'comp-1' },
        );
        expect(k.valid, `Case side=${side} type=${insertType}: ${k.errors.join(',')}`).toBe(true);
      }
    }
  });

  it('builds all 4 seal profiles across bottom/lid/both placements and reuses Rugged Box seam lip', () => {
    const profiles: readonly BoxSealProfile[] = [
      'flat-gasket',
      'oring',
      'tongue-groove',
      'foam-channel',
    ];
    const placements: readonly BoxSealPlacement[] = ['bottom', 'lid', 'both'];
    for (const profile of profiles) {
      for (const placement of placements) {
        const rugged = buildParametricPlan(
          RUGGED_BOX_DEFINITION,
          { sealProfile: profile, sealPlacement: placement, sealExportBody: true },
          { componentId: 'comp-1' },
        );
        expect(rugged.valid, `Rugged ${profile}/${placement}`).toBe(true);
        const fNames = (rugged.input?.features ?? []).map((f) => f.name);
        expect(fNames.filter((n) => n === 'Bottom Seam Lip')).toHaveLength(1);
        expect(
          fNames.some((n) => n.includes('Seal') || n.includes('O-Ring') || n.includes('Foam')),
        ).toBe(true);

        const kase = buildParametricPlan(
          CASE_WITH_INSERTS_DEFINITION,
          { H_lid: 12, sealProfile: profile, sealPlacement: placement, sealExportBody: false },
          { componentId: 'comp-1' },
        );
        expect(kase.valid, `Case ${profile}/${placement}: ${kase.errors.join(',')}`).toBe(true);
        const kNames = (kase.input?.features ?? []).map((f) => f.name);
        expect(kNames.some((n) => n.includes('Seal Rim Collar'))).toBe(true);
        expect(kNames.some((n) => n === 'Seal Gasket Ring' || n === 'O-Ring Cord Base')).toBe(
          false,
        );
      }
    }
  });

  it('rejects oversized windows or grooves without enough seam lip wall with plain guidance', () => {
    const badWindow = buildParametricPlan(
      RUGGED_BOX_DEFINITION,
      { windowEnabled: true, windowSide: 'front', windowWidth: 190, windowHeight: 80 },
      { componentId: 'comp-1' },
    );
    expect(badWindow.valid).toBe(false);
    expect(badWindow.errors.some((e) => e.includes('Window cutout'))).toBe(true);

    const badSeal = buildParametricPlan(
      RUGGED_BOX_DEFINITION,
      { lip: false, t: 2.4, sealProfile: 'oring', sealGrooveWidth: 2.6 },
      { componentId: 'comp-1' },
    );
    expect(badSeal.valid).toBe(false);
    expect(badSeal.errors.some((e) => e.includes('Seam lip'))).toBe(true);
  });
});
