import type { ParametricObjectDefinition, ParametricValues } from '@3da/core';
import { BOLT_TOOL_DEFINITION } from './boltDefinition';
import { RUGGED_BOX_DEFINITION } from './ruggedBoxDefinition';

export { BOLT_TOOL_DEFINITION } from './boltDefinition';
export { RUGGED_BOX_DEFINITION } from './ruggedBoxDefinition';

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
  ],
};

export const ORGANIZER_BIN_DEFINITION: ParametricObjectDefinition = {
  id: 'organizer-bin',
  name: 'Parametric Organizer Bin',
  category: 'Storage & Bins',
  description:
    'Single-body parametric storage tray with customizable outer dimensions and grid dividers.',
  bodyCountEstimate: 1,
  builtin: true,
  generator: 'organizer-bin',
  fields: [
    {
      key: 'L',
      label: 'Length (mm)',
      kind: 'length',
      defaultValue: 120,
      min: 25,
      max: 240,
      step: 1,
    },
    { key: 'W', label: 'Width (mm)', kind: 'length', defaultValue: 80, min: 25, max: 240, step: 1 },
    { key: 'H', label: 'Height (mm)', kind: 'length', defaultValue: 35, min: 8, max: 180, step: 1 },
    {
      key: 't_wall',
      label: 'Outer wall (mm)',
      kind: 'length',
      defaultValue: 2.4,
      min: 1.0,
      max: 10,
      step: 0.2,
    },
    {
      key: 't_floor',
      label: 'Floor (mm)',
      kind: 'length',
      defaultValue: 2.0,
      min: 1.0,
      max: 10,
      step: 0.2,
    },
    { key: 'cols', label: 'Columns', kind: 'integer', defaultValue: 3, min: 1, max: 8, step: 1 },
    { key: 'rows', label: 'Rows', kind: 'integer', defaultValue: 2, min: 1, max: 8, step: 1 },
    {
      key: 't_div',
      label: 'Divider (mm)',
      kind: 'length',
      defaultValue: 1.8,
      min: 0.8,
      max: 8,
      step: 0.2,
    },
  ],
  presets: [
    {
      id: 'tray-3x2',
      label: '3×2 Tray',
      values: { L: 120, W: 80, H: 35, t_wall: 2.4, t_floor: 2.0, cols: 3, rows: 2, t_div: 1.8 },
    },
    {
      id: 'parts-4x3',
      label: '4×3 Hardware',
      values: { L: 160, W: 110, H: 28, t_wall: 2.0, t_floor: 1.8, cols: 4, rows: 3, t_div: 1.6 },
    },
  ],
};

export const BUILTIN_PARAMETRIC_DEFINITIONS: readonly ParametricObjectDefinition[] = [
  CASE_WITH_INSERTS_DEFINITION,
  ORGANIZER_BIN_DEFINITION,
  RUGGED_BOX_DEFINITION,
  BOLT_TOOL_DEFINITION,
];

/** Fills default parameter values for any missing fields in `values`. */
export function resolveDefinitionValues(
  definition: ParametricObjectDefinition,
  partial?: ParametricValues,
): Record<string, number | string | boolean> {
  const out: Record<string, number | string | boolean> = {};
  for (const field of definition.fields) {
    const raw = partial?.[field.key];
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
