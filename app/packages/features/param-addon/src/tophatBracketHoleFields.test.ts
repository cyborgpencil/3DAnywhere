import { describe, expect, it } from 'vitest';
import type { ParamFieldSpec } from '@3da/core';
import { resolveDisabledReason } from './paramDisabledRules';
import { BUILTIN_PARAMETRIC_DEFINITIONS, TOPHAT_BRACKET_DEFINITION } from './index';
import { TOPHAT_SIDE_HOLE_FIELDS, TOPHAT_Z_HOLE_FIELDS } from './tophatBracketHoleFields';

const Z_TYPES = ['through', 'countersunk', 'counterbore', 'slotted', 'keyhole'] as const;
const SIDE_TYPES = ['through', 'countersunk', 'counterbore', 'threaded', 'slotted'] as const;

function defaults(): Record<string, number | string | boolean> {
  const out: Record<string, number | string | boolean> = {};
  for (const f of TOPHAT_BRACKET_DEFINITION.fields) out[f.key] = f.defaultValue;
  return out;
}

function gated(fields: readonly ParamFieldSpec[], typeKey: string): ParamFieldSpec[] {
  return fields.filter((f) => f.key !== typeKey && (f.disabledWhen || f.disabledWhenAny));
}

describe('Tophat Bracket hole field enable rules (Q-330)', () => {
  it('Z-hole count, diameter, bolt circle and start angle are gated fields', () => {
    expect(gated(TOPHAT_Z_HOLE_FIELDS, 'bottomHoleType').map((f) => f.key)).toEqual([
      'bottomHoleCount',
      'bottomHoleDia',
      'bottomBoltCircle',
      'bottomHoleStartAngle',
    ]);
  });

  it.each(Z_TYPES)('Z-hole inputs are enabled and editable for type %s', (type) => {
    const values = { ...defaults(), bottomHoleType: type };
    for (const f of TOPHAT_Z_HOLE_FIELDS) {
      expect(resolveDisabledReason(f, values), `${f.key} @ ${type}`).toBeUndefined();
    }
  });

  it('Z-hole inputs are disabled only when the type is None', () => {
    const values = { ...defaults(), bottomHoleType: 'none' };
    for (const f of gated(TOPHAT_Z_HOLE_FIELDS, 'bottomHoleType')) {
      expect(resolveDisabledReason(f, values), f.key).toMatch(/other than None/);
    }
    expect(
      resolveDisabledReason(
        TOPHAT_Z_HOLE_FIELDS.find((f) => f.key === 'bottomHoleType') as ParamFieldSpec,
        values,
      ),
    ).toBeUndefined();
  });

  it.each(SIDE_TYPES)('Top X/Y side-hole inputs are enabled and editable for type %s', (type) => {
    const values = { ...defaults(), topSideHoleType: type };
    for (const f of TOPHAT_SIDE_HOLE_FIELDS) {
      expect(resolveDisabledReason(f, values), `${f.key} @ ${type}`).toBeUndefined();
    }
  });

  it('Top side-hole inputs are disabled only when the type is None', () => {
    const values = { ...defaults(), topSideHoleType: 'none' };
    const gatedSide = gated(TOPHAT_SIDE_HOLE_FIELDS, 'topSideHoleType');
    expect(gatedSide.map((f) => f.key)).toEqual([
      'topSideHoleCount',
      'topSideHoleHeight',
      'topSideHoleStartAngle',
    ]);
    for (const f of gatedSide) {
      expect(resolveDisabledReason(f, values), f.key).toMatch(/other than None/);
    }
  });

  it('every Tophat definition field is enabled at default values', () => {
    const values = defaults();
    for (const f of TOPHAT_BRACKET_DEFINITION.fields) {
      expect(resolveDisabledReason(f, values), f.key).toBeUndefined();
    }
  });

  it('has no UTF-8 mojibake in any parametric label, section, help text or preset name', () => {
    const bad =
      /[\u00C2\u00C3\u00E2][\u0080-\u00BF\u0152\u0153\u0160\u0178\u02C6\u2013-\u203A\u20AC\u2122]/;
    for (const def of BUILTIN_PARAMETRIC_DEFINITIONS) {
      for (const f of def.fields) {
        for (const s of [f.label, f.section ?? '', f.helpText ?? '']) {
          expect(bad.test(s), `${def.id}.${f.key}: ${s}`).toBe(false);
        }
      }
      for (const p of def.presets ?? []) {
        expect(bad.test(p.label), `${def.id} preset ${p.id}`).toBe(false);
      }
    }
  });
});
