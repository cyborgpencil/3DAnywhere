import { describe, expect, it } from 'vitest';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  resolveDefinitionTooltip,
  resolveParamFieldHelp,
} from './index';

describe('paramFieldHelp', () => {
  it('provides concise non-empty help text for every field across all built-in definitions', () => {
    expect(BUILTIN_PARAMETRIC_DEFINITIONS.length).toBeGreaterThanOrEqual(11);
    for (const def of BUILTIN_PARAMETRIC_DEFINITIONS) {
      const tip = resolveDefinitionTooltip(def);
      expect(tip.length).toBeGreaterThan(10);
      expect(tip).toContain(def.name);

      for (const field of def.fields) {
        const mmHelp = resolveParamFieldHelp(field, 'mm');
        const inHelp = resolveParamFieldHelp(field, 'in');
        expect(mmHelp.trim().length).toBeGreaterThan(8);
        expect(inHelp.trim().length).toBeGreaterThan(8);
        if (field.min !== undefined || field.max !== undefined) {
          expect(mmHelp).toContain('Range:');
          expect(inHelp).toContain('Range:');
        }
      }
    }
  });

  it('adapts mm units and ranges to inches when displayUnit switches to in', () => {
    const lBracket = BUILTIN_PARAMETRIC_DEFINITIONS.find((d) => d.id === 'l-bracket');
    if (!lBracket) throw new Error('Missing l-bracket definition');
    const legAField = lBracket.fields.find((f) => f.key === 'legA');
    if (!legAField) throw new Error('Missing legA field');

    const mmHelp = resolveParamFieldHelp(legAField, 'mm');
    const inHelp = resolveParamFieldHelp(legAField, 'in');
    expect(mmHelp).toMatch(/\bmm\b/);
    expect(inHelp).toMatch(/\bin\b/);
    expect(inHelp).not.toMatch(/\bmm\b/);
    expect(inHelp).not.toEqual(mmHelp);
  });
});
