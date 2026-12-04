import {
  mmToDisplay,
  type NodeId,
  type ParamFieldState,
  type ParamSchema,
  type PreviewOverConstraint,
  type SketchDimension,
  type SketchNode,
  type UnitSettings,
} from '@3da/core';
import { getEntityDisplayName } from '@3da/sketch';
import type { ActiveToolPanelProps, NumberPadFieldSpec, PopupPickItem } from '@3da/ui';
import type { DimensionTypeOption } from '../../features/dimensions/src/index';

export type EditingDimensionState = {
  readonly dimId: NodeId;
  readonly draftValue: number;
  readonly draftType: DimensionTypeOption;
  readonly overConstraint: PreviewOverConstraint | null;
  readonly swapConflictDimId: NodeId | null;
};

const EDIT_DIM_TYPE_PARAM: ParamSchema[number] = {
  key: 'dimType',
  label: 'Type',
  kind: 'enum',
  defaultValue: 'driving',
  options: [
    { value: 'driving', label: 'Driving' },
    { value: 'reference', label: 'Reference' },
  ],
};

function buildEditDimParams(dim: SketchDimension, hasRef: boolean): ParamSchema {
  if (hasRef) {
    return [
      { key: 'value', label: 'Distance', kind: 'length', defaultValue: dim.value, min: 0.01 },
      { ...EDIT_DIM_TYPE_PARAM, label: 'Kind' },
    ];
  }
  return [
    dim.kind === 'angle'
      ? { key: 'value', label: 'Angle', kind: 'angle', defaultValue: dim.value, min: 1, max: 359 }
      : { key: 'value', label: 'Value', kind: 'length', defaultValue: dim.value, min: 0.01 },
    {
      key: 'precision',
      label: 'Precision',
      kind: 'number',
      defaultValue: 0.01,
      min: 0.001,
      max: 1,
    },
    EDIT_DIM_TYPE_PARAM,
  ];
}

function buildEditDimPicks(sketch: SketchNode, dim: SketchDimension): readonly PopupPickItem[] {
  const hasRef = dim.entityIds.some((id) => sketch.entities[id]?.reference === true);
  if (hasRef) {
    const refId = dim.entityIds.find((id) => sketch.entities[id]?.reference === true);
    const sketchId = dim.entityIds.find((id) => sketch.entities[id]?.reference !== true);
    return [
      { label: 'From', value: sketchId ? getEntityDisplayName(sketch, sketchId) : '—' },
      { label: 'To', value: refId ? `🔒 ${getEntityDisplayName(sketch, refId)}` : '—' },
    ];
  }
  const picks: PopupPickItem[] = [];
  if (dim.entityIds[0]) {
    picks.push({ label: 'Pick 1', value: getEntityDisplayName(sketch, dim.entityIds[0]) });
  }
  if (dim.entityIds[1]) {
    picks.push({ label: 'Pick 2', value: getEntityDisplayName(sketch, dim.entityIds[1]) });
  }
  return picks;
}

/** Builds a NumberPad field spec for editing an existing dimension's value or precision. */
export function buildEditDimNumberPadSpec(
  dim: SketchDimension,
  draftValue: number,
  key: string,
  units: UnitSettings,
): NumberPadFieldSpec | null {
  if (key === 'precision') {
    return {
      key: 'precision',
      label: 'Precision',
      unit: units.displayUnit,
      precision: 0.001,
      allowNegative: false,
      min: 0.001,
      max: 1,
      initialValue: units.precision,
    };
  }
  if (key !== 'value') {
    return null;
  }
  if (dim.kind === 'angle') {
    return {
      key: 'value',
      label: 'Angle',
      unit: '°',
      precision: 0.01,
      allowNegative: false,
      min: 1,
      max: 359,
      initialValue: draftValue,
    };
  }
  return {
    key: 'value',
    label: 'Value',
    unit: units.displayUnit,
    precision: units.precision,
    allowNegative: false,
    min: mmToDisplay(0.01, units.displayUnit),
    initialValue: mmToDisplay(draftValue, units.displayUnit),
  };
}

/** Builds the Edit Later (dim-11) ToolPopup panel props for an existing sketch dimension. */
export function buildEditDimPanel(deps: {
  readonly sketch: SketchNode | null;
  readonly edit: EditingDimensionState | null;
  readonly units: UnitSettings;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onOpenField: (key: string) => void;
  readonly onSelectOption: (key: string, value: string) => void;
}): ActiveToolPanelProps | null {
  if (!deps.sketch || !deps.edit) {
    return null;
  }
  const dim = deps.sketch.dimensions[deps.edit.dimId];
  if (!dim) {
    return null;
  }
  const hasRef = dim.entityIds.some((id) => deps.sketch?.entities[id]?.reference === true);
  const picks = buildEditDimPicks(deps.sketch, dim);
  const displayVal =
    dim.kind === 'angle'
      ? deps.edit.draftValue
      : mmToDisplay(deps.edit.draftValue, deps.units.displayUnit);
  const paramValues: Readonly<Record<string, ParamFieldState>> = {
    value: { value: displayVal, locked: deps.edit.draftType === 'driving' },
    precision: { value: deps.units.precision, locked: false },
    dimType: { value: deps.edit.draftType, locked: false },
  };
  const over = deps.edit.overConstraint;
  return {
    title: picks[0] ? `Dimension · ${picks[0].value}` : 'Dimension',
    params: buildEditDimParams(dim, hasRef),
    paramValues,
    readyToApply: true,
    displayUnit: deps.units.displayUnit,
    displayPrecision: deps.units.precision,
    picks,
    overConstraint: over ? { message: over.message } : undefined,
    readOnlyFieldKeys: deps.edit.draftType === 'reference' ? new Set<string>(['value']) : undefined,
    onApply: deps.onApply,
    onCancel: deps.onCancel,
    onOpenField: deps.onOpenField,
    onSelectOption: deps.onSelectOption,
  };
}
