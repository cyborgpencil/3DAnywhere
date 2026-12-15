import type { ParametricObjectDefinition, ParametricValues } from '@3da/core';
import { BOLT_DEFINITION, BOLT_TOOL_DEFINITION, NUT_DEFINITION } from './boltDefinition';
import { BOX_SEAL_FIELDS } from './boxSealHelper';
import { makeBoxWindowFields } from './boxWindowHelper';
import { CLAMPS_DEFINITION } from './clampsDefinition';
import { CLIP_DEFINITION } from './clipDefinition';
import { HOSE_CONNECTOR_DEFINITION } from './hoseConnectorDefinition';
import { L_BRACKET_DEFINITION, migrateLBracketValues } from './lBracketDefinition';
import { PARAMETRIC_ENCLOSURE_DEFINITION } from './enclosure/enclosureDefinition';
import { RUGGED_BOX_DEFINITION } from './ruggedBoxDefinition';
import { TRACK_SLIDES_DEFINITION } from './trackSlidesDefinition';
import { HOOK_DEFINITION } from './hookDefinition';
import { GRIP_CYLINDER_DEFINITION } from './gripCylinderDefinition';

export { BOLT_DEFINITION, BOLT_TOOL_DEFINITION, NUT_DEFINITION } from './boltDefinition';
export { CLAMPS_DEFINITION } from './clampsDefinition';
export { CLIP_DEFINITION } from './clipDefinition';
export { HOSE_CONNECTOR_DEFINITION } from './hoseConnectorDefinition';
export {
  L_BRACKET_DEFINITION,
  copyLegAToLegBValues,
  migrateLBracketValues,
} from './lBracketDefinition';
export { PARAMETRIC_ENCLOSURE_DEFINITION } from './enclosure/enclosureDefinition';
export { RUGGED_BOX_DEFINITION } from './ruggedBoxDefinition';
export { TRACK_SLIDES_DEFINITION } from './trackSlidesDefinition';
export { HOOK_DEFINITION } from './hookDefinition';
export { GRIP_CYLINDER_DEFINITION } from './gripCylinderDefinition';

export const CASE_WITH_INSERTS_DEFINITION: ParametricObjectDefinition = {
  id: 'case-with-inserts',
  name: 'Parametric Case with Inserts',
  category: 'Enclosures & Cases',
  description:
    'Flat-plated 3-body enclosure: base with hinge/latch, removable compartment insert tray, and recessed lid.',
  bodyCountEstimate: 3,
  builtin: true,
  generator: 'case-with-inserts',
  fields: [
    {
      key: 'L',
      label: 'Length (mm)',
      kind: 'length',
      defaultValue: 110,
      min: 30,
      max: 240,
      step: 1,
    },
    { key: 'W', label: 'Width (mm)', kind: 'length', defaultValue: 76, min: 30, max: 200, step: 1 },
    {
      key: 'H_base',
      label: 'Base height (mm)',
      kind: 'length',
      defaultValue: 32,
      min: 10,
      max: 150,
      step: 1,
    },
    {
      key: 't_wall',
      label: 'Wall (mm)',
      kind: 'length',
      defaultValue: 2.4,
      min: 1.0,
      max: 12,
      step: 0.2,
    },
    {
      key: 't_floor',
      label: 'Floor (mm)',
      kind: 'length',
      defaultValue: 2.0,
      min: 1.0,
      max: 12,
      step: 0.2,
    },
    {
      key: 'H_in',
      label: 'Insert height (mm)',
      kind: 'length',
      defaultValue: 26,
      min: 6,
      max: 140,
      step: 1,
    },
    {
      key: 'cols',
      label: 'Insert columns',
      kind: 'integer',
      defaultValue: 2,
      min: 1,
      max: 8,
      step: 1,
    },
    {
      key: 'rows',
      label: 'Insert rows',
      kind: 'integer',
      defaultValue: 2,
      min: 1,
      max: 8,
      step: 1,
    },
    {
      key: 't_div',
      label: 'Divider (mm)',
      kind: 'length',
      defaultValue: 2.0,
      min: 1.0,
      max: 8,
      step: 0.2,
    },
    {
      key: 'H_lid',
      label: 'Lid height (mm)',
      kind: 'length',
      defaultValue: 10,
      min: 5,
      max: 40,
      step: 1,
    },
    {
      key: 'lid_top',
      label: 'Lid top (mm)',
      kind: 'length',
      defaultValue: 2.2,
      min: 1.0,
      max: 10,
      step: 0.2,
    },
    {
      key: 'clearance',
      label: 'Insert clearance (mm)',
      kind: 'length',
      defaultValue: 0.5,
      min: 0.1,
      max: 3,
      step: 0.1,
    },
    {
      key: 'hardwareBolts',
      label: 'Hinge & latch bolts',
      kind: 'boolean',
      defaultValue: false,
      helpText: 'Adds Nuts & Bolts generator pins and hex nuts for the hinge and latch lugs.',
    },
    {
      key: 'boltSize',
      label: 'Hardware bolt size',
      kind: 'choice',
      defaultValue: 'M3',
      options: [
        { value: 'M2', label: 'M2' },
        { value: 'M2.5', label: 'M2.5' },
        { value: 'M3', label: 'M3' },
        { value: 'M4', label: 'M4' },
        { value: 'M5', label: 'M5' },
      ],
      disabledWhen: {
        key: 'hardwareBolts',
        notEquals: true,
        reason: 'Enable Hinge & latch bolts to pick fastener size.',
      },
    },
    ...makeBoxWindowFields({ width: 44, height: 28 }),
    ...BOX_SEAL_FIELDS,
  ],
  presets: [
    {
      id: 'compact-2x2',
      label: 'Compact 2×2',
      values: {
        L: 110,
        W: 76,
        H_base: 32,
        t_wall: 2.4,
        t_floor: 2.0,
        H_in: 26,
        cols: 2,
        rows: 2,
        t_div: 2.0,
        H_lid: 10,
        lid_top: 2.2,
        clearance: 0.5,
      },
    },
    {
      id: 'heavy-3x2',
      label: 'Heavy-Wall 3×2',
      values: {
        L: 140,
        W: 94,
        H_base: 44,
        t_wall: 3.6,
        t_floor: 2.8,
        H_in: 36,
        cols: 3,
        rows: 2,
        t_div: 2.4,
        H_lid: 12,
        lid_top: 2.6,
        clearance: 0.5,
      },
    },
    {
      id: 'slim-4-slot',
      label: 'Slim 4-Slot',
      values: {
        L: 160,
        W: 64,
        H_base: 24,
        t_wall: 2.0,
        t_floor: 1.8,
        H_in: 19,
        cols: 4,
        rows: 1,
        t_div: 1.8,
        H_lid: 8,
        lid_top: 2.0,
        clearance: 0.5,
      },
    },
    {
      id: 'window-gasket',
      label: 'Window + Gasket',
      values: {
        L: 110,
        W: 76,
        H_base: 32,
        t_wall: 2.4,
        t_floor: 2.0,
        H_in: 26,
        cols: 2,
        rows: 2,
        t_div: 2.0,
        H_lid: 12,
        lid_top: 2.4,
        clearance: 0.5,
        windowEnabled: true,
        windowSide: 'lid',
        windowWidth: 44,
        windowHeight: 28,
        windowOffsetX: 0,
        windowOffsetY: 0,
        windowCornerRadius: 3,
        windowInsertType: 'clear-recess',
        windowInsertThickness: 1.6,
        windowInsertClearance: 0.25,
        sealProfile: 'flat-gasket',
        sealPlacement: 'both',
        sealThickness: 1.6,
        sealGrooveWidth: 2.4,
        sealGrooveDepth: 1.2,
        sealExportBody: true,
      },
    },
  ],
};

export const ORGANIZER_BIN_DEFINITION: ParametricObjectDefinition = {
  id: 'organizer-bin',
  name: 'Parametric Organizer Bin',
  category: 'Storage & Bins',
  description:
    'Single-body parametric storage tray with customizable outer dimensions, grid dividers, and flat or rounded bottom.',
  bodyCountEstimate: 1,
  builtin: true,
  generator: 'organizer-bin',
  fields: [
    {
      key: 'L',
      label: 'Length (mm)',
      kind: 'length',
      section: 'Dimensions & Grid',
      defaultValue: 120,
      min: 25,
      max: 240,
      step: 1,
    },
    {
      key: 'W',
      label: 'Width (mm)',
      kind: 'length',
      section: 'Dimensions & Grid',
      defaultValue: 80,
      min: 25,
      max: 240,
      step: 1,
    },
    {
      key: 'H',
      label: 'Height (mm)',
      kind: 'length',
      section: 'Dimensions & Grid',
      defaultValue: 35,
      min: 8,
      max: 180,
      step: 1,
    },
    {
      key: 't_wall',
      label: 'Outer wall (mm)',
      kind: 'length',
      section: 'Dimensions & Grid',
      defaultValue: 2.4,
      min: 1.0,
      max: 10,
      step: 0.2,
    },
    {
      key: 't_floor',
      label: 'Floor (mm)',
      kind: 'length',
      section: 'Dimensions & Grid',
      defaultValue: 2.0,
      min: 1.0,
      max: 10,
      step: 0.2,
    },
    {
      key: 'cols',
      label: 'Columns',
      kind: 'integer',
      section: 'Dimensions & Grid',
      defaultValue: 3,
      min: 1,
      max: 8,
      step: 1,
    },
    {
      key: 'rows',
      label: 'Rows',
      kind: 'integer',
      section: 'Dimensions & Grid',
      defaultValue: 2,
      min: 1,
      max: 8,
      step: 1,
    },
    {
      key: 't_div',
      label: 'Divider (mm)',
      kind: 'length',
      section: 'Dimensions & Grid',
      defaultValue: 1.8,
      min: 0.8,
      max: 8,
      step: 0.2,
    },
    {
      key: 'bottomStyle',
      label: 'Bottom style',
      kind: 'choice',
      section: 'Bottom Profile',
      defaultValue: 'flat',
      options: [
        { value: 'flat', label: 'Flat' },
        { value: 'rounded', label: 'Rounded' },
      ],
    },
    {
      key: 'bottomRadius',
      label: 'Bottom radius (mm)',
      kind: 'length',
      section: 'Bottom Profile',
      defaultValue: 3.0,
      min: 0.8,
      max: 24,
      step: 0.5,
      disabledWhen: {
        key: 'bottomStyle',
        notEquals: 'rounded',
        reason: 'Switch Bottom style to Rounded to customize the outer bottom radius.',
      },
    },
    {
      key: 'insideFilletRadius',
      label: 'Inside floor radius (mm)',
      kind: 'length',
      section: 'Bottom Profile',
      defaultValue: 3.0,
      min: 0,
      max: 24,
      step: 0.5,
      disabledWhen: {
        key: 'bottomStyle',
        notEquals: 'rounded',
        reason: 'Switch Bottom style to Rounded to customize the inside scoop radius.',
      },
    },
  ],
  presets: [
    {
      id: 'tray-3x2',
      label: '3×2 Tray',
      values: {
        L: 120,
        W: 80,
        H: 35,
        t_wall: 2.4,
        t_floor: 2.0,
        cols: 3,
        rows: 2,
        t_div: 1.8,
        bottomStyle: 'flat',
      },
    },
    {
      id: 'parts-4x3',
      label: '4×3 Hardware',
      values: {
        L: 160,
        W: 110,
        H: 28,
        t_wall: 2.0,
        t_floor: 1.8,
        cols: 4,
        rows: 3,
        t_div: 1.6,
        bottomStyle: 'flat',
      },
    },
    {
      id: 'scoop-3x2',
      label: '3×2 Rounded Scoop',
      values: {
        L: 120,
        W: 80,
        H: 35,
        t_wall: 2.8,
        t_floor: 2.4,
        cols: 3,
        rows: 2,
        t_div: 1.8,
        bottomStyle: 'rounded',
        bottomRadius: 3.0,
        insideFilletRadius: 5.0,
      },
    },
    {
      id: 'deep-rounded-2x2',
      label: '2×2 Deep Rounded',
      values: {
        L: 110,
        W: 90,
        H: 44,
        t_wall: 3.2,
        t_floor: 3.0,
        cols: 2,
        rows: 2,
        t_div: 2.0,
        bottomStyle: 'rounded',
        bottomRadius: 6.0,
        insideFilletRadius: 8.0,
      },
    },
  ],
};

export const BUILTIN_PARAMETRIC_DEFINITIONS: readonly ParametricObjectDefinition[] = [
  BOLT_DEFINITION,
  NUT_DEFINITION,
  CASE_WITH_INSERTS_DEFINITION,
  ORGANIZER_BIN_DEFINITION,
  RUGGED_BOX_DEFINITION,
  PARAMETRIC_ENCLOSURE_DEFINITION,
  L_BRACKET_DEFINITION,
  HOSE_CONNECTOR_DEFINITION,
  CLAMPS_DEFINITION,
  TRACK_SLIDES_DEFINITION,
  CLIP_DEFINITION,
  HOOK_DEFINITION,
  GRIP_CYLINDER_DEFINITION,
];

/** Legacy definitions omitted from new Library cards but resolved for existing project files. */
export const LEGACY_PARAMETRIC_DEFINITIONS: readonly ParametricObjectDefinition[] = [
  BOLT_TOOL_DEFINITION,
];

/** Finds a definition across Library entries and hidden legacy compatibility definitions. */
export function findParametricDefinitionById(
  definitions: readonly ParametricObjectDefinition[],
  id: string,
): ParametricObjectDefinition | undefined {
  return (
    definitions.find((d) => d.id === id) ?? LEGACY_PARAMETRIC_DEFINITIONS.find((d) => d.id === id)
  );
}

/** Fills default parameter values for any missing fields in `values`. */
export function resolveDefinitionValues(
  definition: ParametricObjectDefinition,
  partial?: ParametricValues,
): Record<string, number | string | boolean> {
  const source = definition.generator === 'l-bracket' ? migrateLBracketValues(partial) : partial;
  const out: Record<string, number | string | boolean> = {};
  for (const field of definition.fields) {
    const raw = source?.[field.key];
    if (field.kind === 'length' || field.kind === 'integer') {
      const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : Number(field.defaultValue);
      out[field.key] = field.kind === 'integer' ? Math.round(n) : n;
    } else if (field.kind === 'boolean') {
      out[field.key] = typeof raw === 'boolean' ? raw : Boolean(field.defaultValue);
    } else {
      out[field.key] = typeof raw === 'string' ? raw : String(field.defaultValue);
    }
  }
  return out;
}
