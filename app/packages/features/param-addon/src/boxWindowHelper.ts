import type { ParamFieldSpec } from '@3da/core';
import type { ProfileShapes, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r1, r3 } from './ruggedBoxDims';

export type BoxWindowSide = 'front' | 'back' | 'left' | 'right' | 'lid' | 'bottom';
export type BoxWindowInsertType = 'clear-recess' | 'solid-panel' | 'none';

export type BoxWindowParams = {
  readonly enabled: boolean;
  readonly side: BoxWindowSide;
  readonly width: number;
  readonly height: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly cornerRadius: number;
  readonly insertType: BoxWindowInsertType;
  readonly insertThickness: number;
  readonly insertClearance: number;
};

export type BoxWindowWallTarget = {
  readonly body: string;
  readonly shellLabel: string;
  readonly base: 'XY' | 'XZ' | 'YZ';
  readonly outerPlaneOffset: number;
  readonly extrudeDirToInner: 'positive' | 'negative';
  readonly innerPlaneOffset: number;
  readonly extrudeDirToOuter: 'positive' | 'negative';
  readonly wallThickness: number;
  readonly minU: number;
  readonly maxU: number;
  readonly minV: number;
  readonly maxV: number;
};

const VALID_SIDES: readonly BoxWindowSide[] = ['front', 'back', 'left', 'right', 'lid', 'bottom'];

const WIN_DISABLED = {
  key: 'windowEnabled',
  notEquals: true as const,
  reason: 'Enable Window insert to configure cutout and panel settings.',
};

function makeWindowPlacementFields(defaults?: {
  readonly width?: number;
  readonly height?: number;
}): readonly ParamFieldSpec[] {
  return [
    {
      key: 'windowEnabled',
      label: 'Window insert',
      kind: 'boolean',
      section: 'Window Inserts',
      defaultValue: false,
      helpText: 'Adds a parametric window cutout and optional snap-in or recessed insert panel.',
    },
    {
      key: 'windowSide',
      label: 'Window side',
      kind: 'choice',
      section: 'Window Inserts',
      defaultValue: 'lid',
      options: [
        { value: 'lid', label: 'Lid / Top' },
        { value: 'front', label: 'Front' },
        { value: 'back', label: 'Back' },
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
        { value: 'bottom', label: 'Bottom' },
      ],
      disabledWhen: WIN_DISABLED,
    },
    {
      key: 'windowWidth',
      label: 'Window width (mm)',
      kind: 'length',
      section: 'Window Inserts',
      defaultValue: defaults?.width ?? 60,
      min: 8,
      max: 240,
      step: 1,
      disabledWhen: WIN_DISABLED,
    },
    {
      key: 'windowHeight',
      label: 'Window height (mm)',
      kind: 'length',
      section: 'Window Inserts',
      defaultValue: defaults?.height ?? 40,
      min: 6,
      max: 240,
      step: 1,
      disabledWhen: WIN_DISABLED,
    },
    {
      key: 'windowOffsetX',
      label: 'Window offset X (mm)',
      kind: 'length',
      section: 'Window Inserts',
      defaultValue: 0,
      min: -120,
      max: 120,
      step: 1,
      disabledWhen: WIN_DISABLED,
    },
    {
      key: 'windowOffsetY',
      label: 'Window offset Y (mm)',
      kind: 'length',
      section: 'Window Inserts',
      defaultValue: 0,
      min: -120,
      max: 120,
      step: 1,
      disabledWhen: WIN_DISABLED,
    },
  ];
}

function makeWindowInsertFields(): readonly ParamFieldSpec[] {
  return [
    {
      key: 'windowCornerRadius',
      label: 'Window corner radius (mm)',
      kind: 'length',
      section: 'Window Inserts',
      defaultValue: 4,
      min: 0,
      max: 40,
      step: 0.5,
      disabledWhen: WIN_DISABLED,
    },
    {
      key: 'windowInsertType',
      label: 'Insert panel type',
      kind: 'choice',
      section: 'Window Inserts',
      defaultValue: 'clear-recess',
      options: [
        { value: 'clear-recess', label: 'Clear panel recess' },
        { value: 'solid-panel', label: 'Solid panel' },
        { value: 'none', label: 'Opening only (None)' },
      ],
      disabledWhen: WIN_DISABLED,
    },
    {
      key: 'windowInsertThickness',
      label: 'Insert thickness (mm)',
      kind: 'length',
      section: 'Window Inserts',
      defaultValue: 2,
      min: 0.6,
      max: 8,
      step: 0.2,
      disabledWhenAny: [
        WIN_DISABLED,
        {
          key: 'windowInsertType',
          equals: 'none',
          reason: 'Not used when Insert panel type is Opening only (None).',
        },
      ],
    },
    {
      key: 'windowInsertClearance',
      label: 'Insert clearance (mm)',
      kind: 'length',
      section: 'Window Inserts',
      defaultValue: 0.3,
      min: 0.05,
      max: 2,
      step: 0.05,
      disabledWhenAny: [
        WIN_DISABLED,
        {
          key: 'windowInsertType',
          equals: 'none',
          reason: 'Not used when Insert panel type is Opening only (None).',
        },
      ],
    },
  ];
}

/** Shared Window Inserts form field specification for box generators. */
export function makeBoxWindowFields(defaults?: {
  readonly width?: number;
  readonly height?: number;
}): readonly ParamFieldSpec[] {
  return [...makeWindowPlacementFields(defaults), ...makeWindowInsertFields()];
}

type Values = Readonly<Record<string, number | string | boolean>>;

function numOf(v: Values, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

/** Reads window insert parameters with backward-compatible disabled defaults. */
export function readBoxWindowParams(
  v: Values,
  defaults?: { width?: number; height?: number },
): BoxWindowParams {
  const sideRaw = v.windowSide;
  const side: BoxWindowSide =
    typeof sideRaw === 'string' && VALID_SIDES.includes(sideRaw as BoxWindowSide)
      ? (sideRaw as BoxWindowSide)
      : 'lid';
  const typeRaw = v.windowInsertType;
  const insertType: BoxWindowInsertType =
    typeRaw === 'solid-panel' || typeRaw === 'none' ? typeRaw : 'clear-recess';
  return {
    enabled: v.windowEnabled === true,
    side,
    width: numOf(v, 'windowWidth', defaults?.width ?? 60),
    height: numOf(v, 'windowHeight', defaults?.height ?? 40),
    offsetX: numOf(v, 'windowOffsetX', 0),
    offsetY: numOf(v, 'windowOffsetY', 0),
    cornerRadius: numOf(v, 'windowCornerRadius', 4),
    insertType,
    insertThickness: numOf(v, 'windowInsertThickness', 2),
    insertClearance: numOf(v, 'windowInsertClearance', 0.3),
  };
}

function windowUvRect(
  w: BoxWindowParams,
  target: BoxWindowWallTarget,
  extraMargin = 0,
): { u: number; v: number; uw: number; vh: number; r: number } {
  const cu = r3((target.minU + target.maxU) / 2 + w.offsetX);
  const vOff = target.base === 'XZ' ? -w.offsetY : w.offsetY;
  const cv = r3((target.minV + target.maxV) / 2 + vOff);
  const uw = r3(w.width + 2 * extraMargin);
  const vh = r3(w.height + 2 * extraMargin);
  const r = w.cornerRadius >= 0.25 ? r3(w.cornerRadius + extraMargin) : 0;
  return { u: r3(cu - uw / 2), v: r3(cv - vh / 2), uw, vh, r };
}

function rectOrRounded(x: number, y: number, w: number, h: number, r: number): ProfileShapes {
  const clampedR = Math.min(r, w / 2 - 0.15, h / 2 - 0.15);
  return clampedR >= 0.25
    ? { roundedRects: [{ x, y, w, h, r: r3(clampedR) }] }
    : { rects: [{ x, y, w, h }] };
}

/** Validates window dimensions, corner radius, offset bounds, and insert thickness against target wall. */
export function validateBoxWindow(w: BoxWindowParams, target: BoxWindowWallTarget): string[] {
  if (!w.enabled) return [];
  const errors: string[] = [];
  if (w.width < 8 || w.height < 6) {
    errors.push('Window width must be at least 8 mm and height at least 6 mm.');
  }
  if (w.cornerRadius < 0) errors.push('Window corner radius cannot be negative.');
  if (w.cornerRadius > Math.min(w.width, w.height) / 2 - 0.2) {
    errors.push('Window corner radius is too large for the window opening.');
  }
  const recessMargin = w.insertType === 'clear-recess' ? 2.0 : 0;
  const box = windowUvRect(w, target, recessMargin);
  if (
    box.u < target.minU ||
    box.u + box.uw > target.maxU ||
    box.v < target.minV ||
    box.v + box.vh > target.maxV
  ) {
    errors.push(
      `Window cutout does not fit the ${target.shellLabel} wall (available ${String(r1(target.maxU - target.minU))} × ${String(r1(target.maxV - target.minV))} mm).`,
    );
  }
  if (w.insertType !== 'none') {
    if (w.insertThickness < 0.6 || w.insertClearance < 0.05) {
      errors.push(
        'Window insert thickness (>= 0.6 mm) and clearance (>= 0.05 mm) must be positive.',
      );
    }
    const panelMin = Math.min(w.width, w.height) - 2 * w.insertClearance;
    if (panelMin < 4) {
      errors.push('Window insert clearance leaves too little panel width.');
    }
  }
  return errors;
}

/** Emits window through-cut, optional inner rabbet recess, and optional laid-flat insert panel body. */
export function emitBoxWindow(
  b: RuggedPlanBuilder,
  w: BoxWindowParams,
  target: BoxWindowWallTarget,
  panelOrigin: { readonly x: number; readonly y: number },
): { readonly extraBodies: number; readonly summaryText: string } {
  if (!w.enabled) return { extraBodies: 0, summaryText: '' };
  const cut = windowUvRect(w, target, 0);
  const outerPlane = b.plane(
    target.base,
    target.outerPlaneOffset,
    `${target.shellLabel} window cut`,
  );
  b.step({
    body: target.body,
    name: 'Window Opening Cut',
    op: 'cut',
    base: target.base,
    planeId: outerPlane,
    ...rectOrRounded(cut.u, cut.v, cut.uw, cut.vh, cut.r),
    distance: r3(target.wallThickness + 2),
    direction: target.extrudeDirToInner,
  });

  if (w.insertType === 'clear-recess') {
    const recessLip = 2.0;
    const rabbetDepth = r3(Math.min(w.insertThickness, Math.max(0.6, target.wallThickness * 0.55)));
    const rab = windowUvRect(w, target, recessLip);
    const innerPlane = b.plane(
      target.base,
      target.innerPlaneOffset,
      `${target.shellLabel} window rabbet`,
    );
    b.step({
      body: target.body,
      name: 'Window Recess Rabbet',
      op: 'cut',
      base: target.base,
      planeId: innerPlane,
      ...rectOrRounded(rab.u, rab.v, rab.uw, rab.vh, rab.r),
      distance: rabbetDepth,
      direction: target.extrudeDirToOuter,
    });
  }

  if (w.insertType === 'none') {
    return {
      extraBodies: 0,
      summaryText: `${w.side} window ${String(w.width)}×${String(w.height)} mm (opening only)`,
    };
  }

  const lip = w.insertType === 'clear-recess' ? 2.0 : 0;
  const panelW = r3(w.width + 2 * (lip - w.insertClearance));
  const panelH = r3(w.height + 2 * (lip - w.insertClearance));
  const panelR =
    w.cornerRadius >= 0.25 ? r3(Math.max(0.4, w.cornerRadius + lip - w.insertClearance)) : 0;
  b.step({
    body: 'window-insert',
    name: w.insertType === 'clear-recess' ? 'Window Clear Panel' : 'Window Solid Panel',
    op: 'new',
    base: 'XY',
    ...rectOrRounded(panelOrigin.x, panelOrigin.y, panelW, panelH, panelR),
    distance: r3(w.insertThickness),
    direction: 'positive',
  });
  return {
    extraBodies: 1,
    summaryText: `${w.side} window ${String(w.width)}×${String(w.height)} mm (${w.insertType === 'clear-recess' ? 'clear recess' : 'solid panel'} ${String(panelW)}×${String(panelH)}×${String(r3(w.insertThickness))} mm)`,
  };
}
