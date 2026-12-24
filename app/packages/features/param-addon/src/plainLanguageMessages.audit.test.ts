import { describe, expect, it } from 'vitest';
import type { ParametricObjectDefinition } from '@3da/core';
import { L_BRACKET_DEFINITION, TOPHAT_BRACKET_DEFINITION, buildParametricPlan } from './index';

/**
 * Q-331 assist audit: plain-language validation messages for the Tophat Bracket and its sibling
 * bracket (L-Bracket). The contract is enforced on the live validators once the Lead rewrite has
 * landed: flip ENFORCE_LIVE_MESSAGES to true (or delete the flag) in the same change.
 */
const ENFORCE_LIVE_MESSAGES = false;

type Values = Record<string, number | string | boolean>;

/** Words a woodworker would not use. Tophat messages also avoid the CAD part names (the UI says Bottom/Top). */
const COMMON_JARGON: readonly RegExp[] = [
  /\baxis\b/i,
  /\bz[- ]holes?\b/i,
  /\bradial\b/i,
  /\bO\.?D\.?\b/,
  /\bI\.?D\.?\b/,
  /\bBCD\b/,
  /\bauto-?clamped\b/i,
  /\bfillet\b/i,
  /\bmust exceed\b/i,
];
const TOPHAT_EXTRA_JARGON: readonly RegExp[] = [/\bflange\b/i, /\bhub\b/i, /\bneck\b/i];

const ACTION_VERBS =
  /\b(make|lower|raise|move|reduce|increase|shorten|lengthen|use|try|choose|turn|shrink|enlarge|widen|thin|thicken|pick|set|add|remove|switch)\b/i;

export function plainLanguageProblems(message: string, extra: readonly RegExp[] = []): string[] {
  const problems: string[] = [];
  for (const re of [...COMMON_JARGON, ...extra]) {
    if (re.test(message)) problems.push(`jargon ${re.source}`);
  }
  if (message.length > 120) problems.push(`too long (${String(message.length)} chars)`);
  if (!/^[A-Z]/.test(message)) problems.push('does not start with a capital letter');
  if (!/[.!]$/.test(message)) problems.push('does not end with a full stop');
  if ((message.match(/[.!?](\s|$)/g) ?? []).length > 1) problems.push('more than one sentence');
  if (!ACTION_VERBS.test(message)) problems.push('names no fix (needs an action word)');
  return problems;
}

interface BreakCase {
  readonly name: string;
  readonly broken: Values;
  /** Values that make the same case fit again (live-feedback clearing). */
  readonly fixed: Values;
}

const TOPHAT_CASES: readonly BreakCase[] = [
  {
    name: 'top too wide for base',
    broken: { topOuterDiameter: 112 },
    fixed: { topOuterDiameter: 62 },
  },
  {
    name: 'bore too big',
    broken: { boreMode: 'smooth', boreDiameter: 61 },
    fixed: { boreMode: 'smooth', boreDiameter: 30 },
  },
  {
    name: 'bore too small',
    broken: { boreMode: 'smooth', boreDiameter: 1 },
    fixed: { boreMode: 'smooth', boreDiameter: 20 },
  },
  {
    name: 'blind floor too thin',
    broken: { boreThrough: 'blind', boreFloor: 0.5 },
    fixed: { boreThrough: 'blind', boreFloor: 3 },
  },
  {
    name: 'blind floor too deep',
    broken: { boreThrough: 'blind', boreFloor: 40 },
    fixed: { boreThrough: 'blind', boreFloor: 3 },
  },
  {
    name: 'bottom holes do not fit',
    broken: {
      bottomDiameter: 70,
      topOuterDiameter: 62,
      bottomHoleDia: 12,
      bottomHoleType: 'through',
    },
    fixed: { bottomDiameter: 114.3 },
  },
  {
    name: 'counterbore too deep',
    broken: { bottomHoleType: 'counterbore', bottomCboreDepth: 30 },
    fixed: { bottomHoleType: 'counterbore', bottomCboreDepth: 3 },
  },
  {
    name: 'side holes too high',
    broken: { topSideHoleType: 'through', topSideHoleDia: 12, topSideHoleHeight: 17 },
    fixed: { topSideHoleType: 'through', topSideHoleDia: 6, topSideHoleHeight: 9 },
  },
  {
    name: 'rounded corners too big',
    broken: { bottomShape: 'rounded-square', bottomCornerRadius: 80 },
    fixed: { bottomShape: 'rounded-square', bottomCornerRadius: 8 },
  },
];

const L_BRACKET_CASES: readonly BreakCase[] = [
  { name: 'legs too short', broken: { legA: 4, legB: 4 }, fixed: { legA: 101.6, legB: 101.6 } },
  {
    name: 'gusset too thick',
    broken: { cornerGusset: true, gussetThickness: 80 },
    fixed: { cornerGusset: true, gussetThickness: 6 },
  },
  {
    name: 'gusset too big',
    broken: { cornerGusset: true, gussetSize: 120 },
    fixed: { cornerGusset: true, gussetSize: 30 },
  },
];

function messagesFor(def: ParametricObjectDefinition, values: Values): string[] {
  const res = buildParametricPlan(def, values, { componentId: 'comp-1' });
  return [...res.errors, ...res.warnings];
}

describe('plainLanguageProblems detector', () => {
  it('flags CAD jargon in the messages that exist today', () => {
    expect(
      plainLanguageProblems(
        'Bottom flange is too narrow for the Z-axis holes: enlarge it or reduce hole size.',
        TOPHAT_EXTRA_JARGON,
      ).join(),
    ).toMatch(/axis/);
    expect(
      plainLanguageProblems(
        'Top hub outer diameter must be at least 6 mm smaller than the bottom flange.',
        TOPHAT_EXTRA_JARGON,
      ).length,
    ).toBeGreaterThan(0);
    expect(
      plainLanguageProblems('Bolt circle was auto-clamped to 91 mm so the Z holes stay inside.')
        .length,
    ).toBeGreaterThan(0);
  });

  it.each([
    'Bottom holes do not fit - make the base wider or the holes smaller.',
    'Side holes stick out of the top - make the top taller or the side holes smaller.',
    'The inside bore leaves the top walls too thin - make the bore smaller or the top wider.',
    'The bore is too small - make it at least 3 mm wide.',
    'The floor of the blind bore is too thin - make it at least 1.5 mm.',
    'The base is bigger than the printer bed - make it 256 mm wide or less.',
  ])('accepts the plain wording: %s', (msg) => {
    expect(plainLanguageProblems(msg, TOPHAT_EXTRA_JARGON)).toEqual([]);
  });
});

describe('live feedback: fixing a value clears the message without a regenerate step', () => {
  describe.each([
    ['Tophat Bracket', TOPHAT_BRACKET_DEFINITION, TOPHAT_CASES],
    ['L-Bracket', L_BRACKET_DEFINITION, L_BRACKET_CASES],
  ] as const)('%s', (_label, def, cases) => {
    it.each(cases)('$name', ({ broken, fixed }) => {
      const bad = buildParametricPlan(def, broken, { componentId: 'comp-1' });
      expect(bad.valid, 'broken case should report a problem').toBe(false);
      expect(bad.errors.length).toBeGreaterThan(0);
      const good = buildParametricPlan(def, { ...broken, ...fixed }, { componentId: 'comp-1' });
      expect(good.errors, 'fixed values must clear every error').toEqual([]);
      expect(good.valid).toBe(true);
    });

    it('plain defaults build with no messages at all', () => {
      expect(messagesFor(def, {})).toEqual([]);
    });
  });
});

describe.runIf(ENFORCE_LIVE_MESSAGES)(
  'live Tophat and L-Bracket messages are plain language',
  () => {
    it.each(TOPHAT_CASES)('Tophat: $name', ({ broken }) => {
      for (const m of messagesFor(TOPHAT_BRACKET_DEFINITION, broken)) {
        expect(plainLanguageProblems(m, TOPHAT_EXTRA_JARGON), m).toEqual([]);
      }
    });
    it.each(L_BRACKET_CASES)('L-Bracket: $name', ({ broken }) => {
      for (const m of messagesFor(L_BRACKET_DEFINITION, broken)) {
        expect(plainLanguageProblems(m), m).toEqual([]);
      }
    });
    it('Tophat build-plate, bolt-circle and thin-wall warnings are plain', () => {
      const cases: Values[] = [
        { bottomDiameter: 300 },
        { bottomBoltCircle: 400 },
        {
          topSideHoleType: 'threaded',
          topSideThread: '1/2',
          topOuterDiameter: 40,
          boreDiameter: 30,
          boreMode: 'smooth',
        },
      ];
      for (const v of cases) {
        for (const m of messagesFor(TOPHAT_BRACKET_DEFINITION, v)) {
          expect(plainLanguageProblems(m, TOPHAT_EXTRA_JARGON), m).toEqual([]);
        }
      }
    });
  },
);
