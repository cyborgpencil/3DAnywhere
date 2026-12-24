import { describe, expect, it } from 'vitest';
import type { ParamDisabledWhen, ParamFieldSpec, ParametricObjectDefinition } from '@3da/core';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  LEGACY_PARAMETRIC_DEFINITIONS,
} from './builtinDefinitions';
import { TOPHAT_BRACKET_DEFINITION } from './index';

type Values = Record<string, number | string | boolean>;

const ALL_DEFS: readonly ParametricObjectDefinition[] = [
  ...BUILTIN_PARAMETRIC_DEFINITIONS,
  ...LEGACY_PARAMETRIC_DEFINITIONS,
];

/** Same semantics as the inspector: a rule matches (field DISABLED) on equals-hit or notEquals-miss. */
function ruleMatches(rule: ParamDisabledWhen, values: Values): boolean {
  const dep = values[rule.key];
  if (rule.equals !== undefined && dep === rule.equals) return true;
  if (rule.notEquals !== undefined && dep !== rule.notEquals) return true;
  return false;
}

function isDisabled(field: ParamFieldSpec, values: Values): boolean {
  if (field.disabledWhen && ruleMatches(field.disabledWhen, values)) return true;
  return (field.disabledWhenAny ?? []).some((r) => ruleMatches(r, values));
}

function defaults(def: ParametricObjectDefinition): Values {
  const v: Values = {};
  for (const f of def.fields) v[f.key] = f.defaultValue;
  return v;
}

function rulesOf(field: ParamFieldSpec): ParamDisabledWhen[] {
  return [...(field.disabledWhen ? [field.disabledWhen] : []), ...(field.disabledWhenAny ?? [])];
}

/** Every user-visible string of a definition (labels, help, sections, reasons, options, presets). */
function visibleStrings(def: ParametricObjectDefinition): string[] {
  const out: string[] = [def.name, def.category, def.description];
  for (const f of def.fields) {
    out.push(f.label);
    if (f.section) out.push(f.section);
    if (f.helpText) out.push(f.helpText);
    for (const o of f.options ?? []) {
      out.push(o.label);
      if (o.disabledNote) out.push(o.disabledNote);
    }
    for (const r of rulesOf(f)) out.push(r.reason);
  }
  for (const p of def.presets ?? []) out.push(p.label);
  return out;
}

/** UTF-8 text that was decoded as Windows-1252/Latin-1 shows lead chars U+00C2, U+00C3 or U+00E2 + U+20AC. */
const MOJIBAKE = new RegExp(
  `[\\u00C2\\u00C3][\\u0080-\\u00BF]|\\u00E2[\\u20AC\\u0080-\\u009F\\u201A]|\\uFFFD`,
);

describe('parametric inspector text has no mojibake (Q-330 audit)', () => {
  it('audits at least the Tophat Bracket and several sibling definitions', () => {
    expect(ALL_DEFS.length).toBeGreaterThan(10);
    expect(ALL_DEFS.some((d) => d.id === 'tophat-bracket')).toBe(true);
  });

  for (const def of ALL_DEFS) {
    it(`${def.id}: labels, sections, help text, options and reasons are clean UTF-8`, () => {
      const bad = visibleStrings(def).filter((s) => MOJIBAKE.test(s));
      expect(bad).toEqual([]);
    });
  }

  it('Tophat labels use real en-dash, degree and middle-dot characters', () => {
    const labels = TOPHAT_BRACKET_DEFINITION.fields.map((f) => f.label).join('|');
    const sections = TOPHAT_BRACKET_DEFINITION.fields.map((f) => f.section ?? '').join('|');
    expect(labels).toContain('Z-hole count (0\u201312)');
    expect(labels).toContain('Z-hole start angle (\u00B0)');
    expect(labels).toContain('Hub taper (\u00B0)');
    expect(sections).toContain('B \u00B7 Top hub');
  });
});

describe('parametric disabledWhen rules are not inverted (Q-330 sibling-call-site audit)', () => {
  it('no rule says "disabled when value differs from none/off"', () => {
    const offenders: string[] = [];
    for (const def of ALL_DEFS) {
      for (const f of def.fields) {
        for (const r of rulesOf(f)) {
          const notEq = r.notEquals;
          if (typeof notEq === 'string' && /^(none|off|disabled)$/i.test(notEq)) {
            offenders.push(`${def.id}.${f.key} <- ${r.key} notEquals ${notEq}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('reasons that say "other than None" always use equals: none', () => {
    const offenders: string[] = [];
    for (const def of ALL_DEFS) {
      for (const f of def.fields) {
        for (const r of rulesOf(f)) {
          if (/(other than|except) none|not none/i.test(r.reason) && r.equals !== 'none') {
            offenders.push(`${def.id}.${f.key} <- ${r.key}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every gated field is editable for at least one value of its controlling fields', () => {
    const stuck: string[] = [];
    for (const def of ALL_DEFS) {
      const byKey = new Map(def.fields.map((f) => [f.key, f] as const));
      for (const f of def.fields) {
        const rules = rulesOf(f);
        if (rules.length === 0) continue;
        const keys = [...new Set(rules.map((r) => r.key))];
        const candidates = keys.map((k) => {
          const dep = byKey.get(k);
          const set = new Set<string | number | boolean>();
          for (const o of dep?.options ?? []) set.add(o.value);
          if (dep?.kind === 'boolean') {
            set.add(true);
            set.add(false);
          }
          if (dep) set.add(dep.defaultValue);
          for (const r of rules) {
            if (r.key !== k) continue;
            if (r.equals !== undefined) set.add(r.equals);
            if (r.notEquals !== undefined) set.add(r.notEquals);
          }
          set.add('__other__');
          return [...set];
        });
        const walk = (i: number, v: Values): boolean => {
          if (i === keys.length) return !isDisabled(f, v);
          for (const c of candidates[i] as (string | number | boolean)[]) {
            if (walk(i + 1, { ...v, [keys[i] as string]: c })) return true;
          }
          return false;
        };
        if (!walk(0, defaults(def))) stuck.push(`${def.id}.${f.key}`);
      }
    }
    expect(stuck).toEqual([]);
  });
});

describe('Tophat Bracket hole inputs are enabled for every non-None type (Q-330 regression)', () => {
  const byKey = new Map(TOPHAT_BRACKET_DEFINITION.fields.map((f) => [f.key, f] as const));
  const typeOptions = (key: string): string[] =>
    (byKey.get(key)?.options ?? []).map((o) => o.value);

  const zCommon = ['bottomHoleCount', 'bottomHoleDia', 'bottomBoltCircle', 'bottomHoleStartAngle'];
  const sideCommon = ['topSideHoleCount', 'topSideHoleHeight', 'topSideHoleStartAngle'];

  it('offers every documented Z-hole and side-hole type', () => {
    expect(typeOptions('bottomHoleType')).toEqual([
      'none',
      'through',
      'countersunk',
      'counterbore',
      'slotted',
      'keyhole',
    ]);
    expect(typeOptions('topSideHoleType')).toEqual([
      'none',
      'through',
      'countersunk',
      'counterbore',
      'threaded',
      'slotted',
    ]);
  });

  for (const type of ['through', 'countersunk', 'counterbore', 'slotted', 'keyhole']) {
    it(`Z-hole type ${type}: count, diameter, bolt circle and start angle are editable`, () => {
      const v = { ...defaults(TOPHAT_BRACKET_DEFINITION), bottomHoleType: type };
      for (const k of zCommon) {
        const f = byKey.get(k);
        expect(f, k).toBeDefined();
        expect(isDisabled(f as ParamFieldSpec, v), `${k} @ ${type}`).toBe(false);
      }
    });
  }

  for (const type of ['through', 'countersunk', 'counterbore', 'threaded', 'slotted']) {
    it(`side-hole type ${type}: count, height and start angle are editable`, () => {
      const v = { ...defaults(TOPHAT_BRACKET_DEFINITION), topSideHoleType: type };
      for (const k of sideCommon) {
        const f = byKey.get(k);
        expect(f, k).toBeDefined();
        expect(isDisabled(f as ParamFieldSpec, v), `${k} @ ${type}`).toBe(false);
      }
    });
  }

  it('Z-hole and side-hole inputs are disabled only when the type is None', () => {
    const none = {
      ...defaults(TOPHAT_BRACKET_DEFINITION),
      bottomHoleType: 'none',
      topSideHoleType: 'none',
    };
    for (const k of [...zCommon, ...sideCommon]) {
      expect(isDisabled(byKey.get(k) as ParamFieldSpec, none), `${k} @ none`).toBe(true);
    }
  });

  it('the default Tophat (countersunk Z-holes, through side holes) opens with editable inputs', () => {
    const v = defaults(TOPHAT_BRACKET_DEFINITION);
    for (const k of [...zCommon, ...sideCommon]) {
      expect(isDisabled(byKey.get(k) as ParamFieldSpec, v), k).toBe(false);
    }
  });
});
