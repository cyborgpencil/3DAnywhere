import type { NodeId } from './ids';
import { SKETCH_LAYER_INTENTS, type SketchLayerIntent } from './layers';
import type { BaseNode } from './types';

export const DRAW_2D_FOLDER_NAME = '2D';
export const DRAW_LAYER_MAX_COUNT = 128;
export const SVG_DOCUMENT_MAX_COUNT = 32;
export const SVG_DOCUMENT_MIN_DIM_MM = 1;
export const SVG_DOCUMENT_MAX_DIM_MM = 100_000;

export type SvgDocumentUnit = 'mm' | 'in' | 'px';

export type SvgDocumentPresetId =
  'a4' | 'letter' | 'square-12in' | 'carvera-air' | 'xtool-d1-pro' | 'custom';

export type SvgDocumentViewBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly autoSync: boolean;
};

export type SvgDocumentBackground = {
  readonly kind: 'white' | 'grid' | 'transparent' | 'color';
  readonly colorHex?: string | undefined;
};

export type SvgDocumentExportSettings = {
  readonly curves?: 'auto' | 'exact' | 'polyline' | undefined;
  readonly construction?: 'omit' | 'dashed' | 'layer' | undefined;
  readonly layers?: 'per-sketch' | 'flat' | undefined;
  readonly strokeWidthMm?: number | undefined;
  readonly paddingMm?: number | undefined;
  readonly dpi?: number | undefined;
};

/** Document-level layer inside the 2D folder organizing child sketches in the Outliner. */
export type DrawLayerNode = BaseNode & {
  readonly kind: 'draw-layer';
  readonly color: string;
  readonly intent: SketchLayerIntent;
  readonly childIds: readonly NodeId[];
};

/** First-class SVG Document artboard container holding child sketches or layers. */
export type SvgDocumentNode = BaseNode & {
  readonly kind: 'svg-document';
  readonly planeId: NodeId;
  readonly preset: SvgDocumentPresetId;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly units: SvgDocumentUnit;
  readonly viewBox: SvgDocumentViewBox;
  readonly background: SvgDocumentBackground;
  readonly exportSettings: SvgDocumentExportSettings;
  readonly childIds: readonly NodeId[];
};

export type SvgDocumentPresetSpec = {
  readonly id: Exclude<SvgDocumentPresetId, 'custom'>;
  readonly label: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly units: SvgDocumentUnit;
};

export const SVG_DOCUMENT_PRESETS: readonly SvgDocumentPresetSpec[] = [
  { id: 'a4', label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297, units: 'mm' },
  { id: 'letter', label: 'US Letter (8.5 × 11 in)', widthMm: 215.9, heightMm: 279.4, units: 'in' },
  { id: 'square-12in', label: '12 × 12 in Mat', widthMm: 304.8, heightMm: 304.8, units: 'in' },
  {
    id: 'carvera-air',
    label: 'Carvera Air (300 × 200 mm)',
    widthMm: 300,
    heightMm: 200,
    units: 'mm',
  },
  {
    id: 'xtool-d1-pro',
    label: 'xTool D1 Pro (430 × 390 mm)',
    widthMm: 430,
    heightMm: 390,
    units: 'mm',
  },
];

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const INTENT_SET = new Set<string>(SKETCH_LAYER_INTENTS);
const UNIT_SET = new Set<string>(['mm', 'in', 'px']);
const PRESET_SET = new Set<string>([
  'a4',
  'letter',
  'square-12in',
  'carvera-air',
  'xtool-d1-pro',
  'custom',
]);
const BG_KIND_SET = new Set<string>(['white', 'grid', 'transparent', 'color']);
const CURVES_SET = new Set<string>(['auto', 'exact', 'polyline']);
const CONSTRUCTION_SET = new Set<string>(['omit', 'dashed', 'layer']);
const EXPORT_LAYERS_SET = new Set<string>(['per-sketch', 'flat']);
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !FORBIDDEN_KEYS.has(value);
}

function isPositiveDim(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= SVG_DOCUMENT_MIN_DIM_MM &&
    value <= SVG_DOCUMENT_MAX_DIM_MM
  );
}

/** Computes a center-origin ViewBox aligned with the sketch plane origin. */
export function defaultSvgDocumentViewBox(widthMm: number, heightMm: number): SvgDocumentViewBox {
  return {
    x: -widthMm / 2,
    y: -heightMm / 2,
    width: widthMm,
    height: heightMm,
    autoSync: true,
  };
}

/** Builds default SVG Document artboard settings from a named preset (defaults to A4). */
export function createDefaultSvgDocumentDefaults(
  preset: SvgDocumentPresetId = 'a4',
): Pick<
  SvgDocumentNode,
  'preset' | 'widthMm' | 'heightMm' | 'units' | 'viewBox' | 'background' | 'exportSettings'
> {
  const found =
    preset === 'custom'
      ? SVG_DOCUMENT_PRESETS[0]
      : (SVG_DOCUMENT_PRESETS.find((item) => item.id === preset) ?? SVG_DOCUMENT_PRESETS[0]);
  const widthMm = found?.widthMm ?? 210;
  const heightMm = found?.heightMm ?? 297;
  const units = found?.units ?? 'mm';
  return {
    preset,
    widthMm,
    heightMm,
    units,
    viewBox: defaultSvgDocumentViewBox(widthMm, heightMm),
    background: { kind: 'white' },
    exportSettings: {
      curves: 'auto',
      construction: 'omit',
      layers: 'per-sketch',
      strokeWidthMm: 0.25,
      paddingMm: 2,
      dpi: 96,
    },
  };
}

function assertValidChildIdList(childIds: unknown, label: string): void {
  if (!Array.isArray(childIds) || childIds.some((id) => !isSafeId(id))) {
    throw new Error(`${label} childIds must contain valid non-empty node ids.`);
  }
}

/** Validates every field on a DrawLayerNode; throws an Error on corrupt or hostile values. */
export function assertValidDrawLayerNode(node: DrawLayerNode): void {
  if (!isSafeId(node.id)) throw new Error('Draw layer node has an invalid id.');
  if (typeof node.name !== 'string' || node.name.trim().length === 0) {
    throw new Error('Draw layer node has an invalid name.');
  }
  if (typeof node.color !== 'string' || !HEX_COLOR_RE.test(node.color.trim())) {
    throw new Error('Draw layer node has an invalid hex colour.');
  }
  if (!INTENT_SET.has(node.intent)) {
    throw new Error(`Draw layer node has unsupported intent "${node.intent}".`);
  }
  if (typeof node.visible !== 'boolean' || typeof node.locked !== 'boolean') {
    throw new Error('Draw layer node visibility and lock flags must be booleans.');
  }
  assertValidChildIdList(node.childIds, 'Draw layer node');
}

function assertValidViewBox(viewBox: unknown): void {
  if (typeof viewBox !== 'object' || viewBox === null) {
    throw new Error('SVG Document node has an invalid viewBox.');
  }
  const vb = viewBox as Record<string, unknown>;
  const numbersOk =
    typeof vb.x === 'number' &&
    Number.isFinite(vb.x) &&
    typeof vb.y === 'number' &&
    Number.isFinite(vb.y) &&
    typeof vb.width === 'number' &&
    Number.isFinite(vb.width) &&
    vb.width > 0 &&
    typeof vb.height === 'number' &&
    Number.isFinite(vb.height) &&
    vb.height > 0;
  if (!numbersOk || typeof vb.autoSync !== 'boolean') {
    throw new Error('SVG Document node viewBox fields must be finite with positive size.');
  }
}

function assertValidBackground(background: unknown): void {
  if (typeof background !== 'object' || background === null) {
    throw new Error('SVG Document node has an invalid background.');
  }
  const bg = background as Record<string, unknown>;
  if (typeof bg.kind !== 'string' || !BG_KIND_SET.has(bg.kind)) {
    throw new Error('SVG Document node background kind is invalid.');
  }
  if (bg.kind === 'color' && (typeof bg.colorHex !== 'string' || !HEX_COLOR_RE.test(bg.colorHex))) {
    throw new Error('SVG Document node colour background requires a valid hex colour.');
  }
}

function assertValidExportSettings(settings: unknown): void {
  if (typeof settings !== 'object' || settings === null) {
    throw new Error('SVG Document node has invalid exportSettings.');
  }
  const ex = settings as Record<string, unknown>;
  if (ex.curves !== undefined && (typeof ex.curves !== 'string' || !CURVES_SET.has(ex.curves))) {
    throw new Error('SVG Document node export curves setting is invalid.');
  }
  if (
    ex.construction !== undefined &&
    (typeof ex.construction !== 'string' || !CONSTRUCTION_SET.has(ex.construction))
  ) {
    throw new Error('SVG Document node export construction setting is invalid.');
  }
  if (
    ex.layers !== undefined &&
    (typeof ex.layers !== 'string' || !EXPORT_LAYERS_SET.has(ex.layers))
  ) {
    throw new Error('SVG Document node export layers setting is invalid.');
  }
  if (
    ex.strokeWidthMm !== undefined &&
    (typeof ex.strokeWidthMm !== 'number' ||
      !Number.isFinite(ex.strokeWidthMm) ||
      ex.strokeWidthMm <= 0)
  ) {
    throw new Error('SVG Document node export strokeWidthMm must be positive.');
  }
  if (
    ex.paddingMm !== undefined &&
    (typeof ex.paddingMm !== 'number' || !Number.isFinite(ex.paddingMm) || ex.paddingMm < 0)
  ) {
    throw new Error('SVG Document node export paddingMm must be non-negative.');
  }
  if (
    ex.dpi !== undefined &&
    (typeof ex.dpi !== 'number' || !Number.isFinite(ex.dpi) || ex.dpi <= 0)
  ) {
    throw new Error('SVG Document node export dpi must be positive.');
  }
}

/** Validates every field on an SvgDocumentNode; throws an Error on corrupt or hostile values. */
export function assertValidSvgDocumentNode(node: SvgDocumentNode): void {
  if (!isSafeId(node.id)) throw new Error('SVG Document node has an invalid id.');
  if (typeof node.name !== 'string' || node.name.trim().length === 0) {
    throw new Error('SVG Document node has an invalid name.');
  }
  if (!isSafeId(node.planeId)) {
    throw new Error('SVG Document node requires a valid planeId.');
  }
  if (!PRESET_SET.has(node.preset)) {
    throw new Error(`SVG Document node has unsupported preset "${node.preset}".`);
  }
  if (!isPositiveDim(node.widthMm) || !isPositiveDim(node.heightMm)) {
    throw new Error('SVG Document node dimensions must be finite and within bounds.');
  }
  if (!UNIT_SET.has(node.units)) {
    throw new Error(`SVG Document node has unsupported unit "${node.units}".`);
  }
  if (typeof node.visible !== 'boolean' || typeof node.locked !== 'boolean') {
    throw new Error('SVG Document node visibility and lock flags must be booleans.');
  }
  assertValidViewBox(node.viewBox);
  assertValidBackground(node.background);
  assertValidExportSettings(node.exportSettings);
  assertValidChildIdList(node.childIds, 'SVG Document node');
}
