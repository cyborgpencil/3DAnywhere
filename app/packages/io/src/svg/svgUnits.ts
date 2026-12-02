/** SVG length units converted to millimetres, and the user-unit scale from width/height + viewBox. */

export type SvgUnitName = 'px' | 'mm' | 'cm' | 'in' | 'pt' | 'pc';

export const MM_PER_SVG_UNIT: Readonly<Record<SvgUnitName, number>> = {
  px: 25.4 / 96,
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
};

export type ParsedLength = {
  readonly value: number;
  readonly unit: SvgUnitName | null;
  readonly mm: number;
};

const LENGTH_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(px|mm|cm|in|pt|pc|%)?$/;

/** Parses one SVG length. A missing unit is a user-unit number (`unit: null`). */
export function parseSvgLength(raw: string | null | undefined): ParsedLength | null {
  if (raw === null || raw === undefined) return null;
  const match = LENGTH_RE.exec(raw.trim());
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const suffix = match[2] ?? '';
  if (suffix === '' || suffix === '%') {
    return { value, unit: null, mm: value };
  }
  const unit = suffix as SvgUnitName;
  return { value, unit, mm: value * MM_PER_SVG_UNIT[unit] };
}

export type SvgViewport = {
  readonly rawWidth: number;
  readonly rawHeight: number;
  readonly widthUnit: SvgUnitName | null;
  readonly heightUnit: SvgUnitName | null;
  readonly viewBox: { readonly w: number; readonly h: number } | null;
};

function attrLength(el: Element, name: string): ParsedLength | null {
  return parseSvgLength(el.getAttribute(name));
}

/** viewBox width and height, ignoring the origin. Invalid boxes are null. */
export function parseViewBoxSize(
  raw: string | null,
): { x: number; y: number; w: number; h: number } | null {
  if (!raw) return null;
  const parts = raw
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number(part));
  const x = parts[0];
  const y = parts[1];
  const w = parts[2];
  const h = parts[3];
  if (x === undefined || y === undefined || w === undefined || h === undefined) return null;
  if (!(w > 0) || !(h > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, w, h };
}

/** Reads the root viewport. Missing width/height means the raw size is 0. */
export function readSvgViewport(svg: Element): SvgViewport {
  const width = attrLength(svg, 'width');
  const height = attrLength(svg, 'height');
  return {
    rawWidth: width && width.unit !== null ? width.value : (width?.value ?? 0),
    rawHeight: height && height.unit !== null ? height.value : (height?.value ?? 0),
    widthUnit: width?.unit ?? null,
    heightUnit: height?.unit ?? null,
    viewBox: (() => {
      const box = parseViewBoxSize(svg.getAttribute('viewBox'));
      return box ? { w: box.w, h: box.h } : null;
    })(),
  };
}

export type UserScale = { readonly sx: number; readonly sy: number };

/**
 * Millimetres per user unit. `override` reinterprets the viewport's numeric
 * width/height as that unit (the import dialog's unit row).
 */
export function userUnitScale(viewport: SvgViewport, override: SvgUnitName | null): UserScale {
  const widthUnit = override ?? viewport.widthUnit ?? 'px';
  const heightUnit = override ?? viewport.heightUnit ?? widthUnit;
  const widthMm = viewport.rawWidth > 0 ? viewport.rawWidth * MM_PER_SVG_UNIT[widthUnit] : 0;
  const heightMm = viewport.rawHeight > 0 ? viewport.rawHeight * MM_PER_SVG_UNIT[heightUnit] : 0;
  const box = viewport.viewBox;
  if (box && widthMm > 0 && heightMm > 0) {
    return { sx: widthMm / box.w, sy: heightMm / box.h };
  }
  if (override) {
    const mm = MM_PER_SVG_UNIT[override];
    return { sx: mm, sy: mm };
  }
  if (!box && widthMm > 0 && heightMm > 0) {
    return { sx: MM_PER_SVG_UNIT.px, sy: MM_PER_SVG_UNIT.px };
  }
  const fallback = MM_PER_SVG_UNIT[widthUnit];
  return { sx: fallback, sy: fallback };
}

/** A coordinate attribute: unitless stays in user units; a unit converts through mm. */
export function coordToUser(raw: string | null, fallback: number, mmPerUser: number): number {
  const parsed = parseSvgLength(raw);
  if (!parsed) return fallback;
  if (parsed.unit === null) return parsed.value;
  if (!(mmPerUser > 0)) return parsed.value;
  return parsed.mm / mmPerUser;
}

/** Unit shown in the import dialog. Unitless viewports are CSS px at 96 dpi. */
export function detectedSvgUnit(viewport: SvgViewport): SvgUnitName {
  return viewport.widthUnit ?? viewport.heightUnit ?? 'px';
}
