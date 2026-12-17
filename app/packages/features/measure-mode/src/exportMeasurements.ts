import { imageToMm, type PhotoCalibration, type Point2 } from '../../photo-calibration/src/index';
import type { MeasureBuild, MeasureMetric } from './measureEngine';
import type { MeasureEntry, MeasureSnap, MeasureUnit } from './measureTypes';
import { formatMetric, type ResultRow } from './ui/resultFormat';
import { MM_PER_INCH, snapMm, toFractionalInch } from './units';

/** A result row whose picks formed a shape (rows without one are never exported). */
export type ExportRow = { readonly entry: MeasureEntry; readonly build: MeasureBuild };

/** Unit and snap used for text labels in SVG, DXF and PNG (millimetres, no snap by default). */
export type LabelOptions = { readonly unit: MeasureUnit; readonly snap: MeasureSnap };

/** Facts about the measured photo and its scale that the JSON export records. */
export type ExportMeta = {
  readonly photo: { readonly label: string; readonly width: number; readonly height: number };
  readonly calibration: PhotoCalibration;
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
};

const DEFAULT_LABELS: LabelOptions = { unit: 'mm', snap: 'off' };

/** Keeps only the rows that computed a shape. */
export function exportableRows(rows: readonly ResultRow[]): readonly ExportRow[] {
  const out: ExportRow[] = [];
  for (const row of rows) if (row.build) out.push({ entry: row.entry, build: row.build });
  return out;
}

/** The optional free-text note on an entry (empty when there is none). */
function entryNote(entry: MeasureEntry): string {
  const text = (entry as { readonly text?: unknown }).text;
  return typeof text === 'string' ? text.trim() : '';
}

/** `measurements-<photo name>.<ext>` with the photo name reduced to lowercase letters, digits and dashes. */
export function exportFileName(photoLabel: string, ext: string): string {
  const slug = photoLabel
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  return `measurements-${slug === '' ? 'photo' : slug}.${ext}`;
}

/** Rounds to `decimals` places and prints without exponent noise or a negative zero. */
function fmt(value: number, decimals = 3): string {
  const k = 10 ** decimals;
  const r = Math.round(value * k) / k;
  return Object.is(r, -0) || r === 0 ? '0' : String(r);
}

function roundTo(value: number, decimals: number): number {
  const k = 10 ** decimals;
  const r = Math.round(value * k) / k;
  return Object.is(r, -0) ? 0 : r;
}

// ---------------------------------------------------------------- CSV

function mmDecimals(snap: MeasureSnap): number {
  return snap === '0.1mm' || snap === '0.5mm' ? 1 : 2;
}

/** One metric as a plain number (text for fractional inches) and its unit name. */
export function metricCell(
  metric: MeasureMetric,
  unit: MeasureUnit,
  snap: MeasureSnap,
): { readonly value: string; readonly unit: string } {
  if (!Number.isFinite(metric.value)) return { value: '', unit: '' };
  if (metric.kind === 'angle') return { value: metric.value.toFixed(1), unit: 'deg' };
  if (metric.kind === 'count') return { value: String(Math.round(metric.value)), unit: '' };
  if (metric.kind === 'area') {
    if (unit === 'in' || unit === 'frac') {
      return { value: (metric.value / (MM_PER_INCH * MM_PER_INCH)).toFixed(3), unit: 'in2' };
    }
    return { value: metric.value.toFixed(2), unit: 'mm2' };
  }
  const snapped = snapMm(metric.value, snap);
  if (unit === 'in') {
    const decimals = snap === '1/64in' ? 4 : 3;
    return { value: (snapped / MM_PER_INCH).toFixed(decimals), unit: 'in' };
  }
  if (unit === 'frac') {
    return { value: toFractionalInch(snapMm(snapped, '1/64in') / MM_PER_INCH), unit: 'in' };
  }
  return { value: snapped.toFixed(mmDecimals(snap)), unit: 'mm' };
}

/** Stops spreadsheets from running a text cell as a formula. */
function inert(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/** RFC 4180 field: quoted when it holds a comma, quote or line break. */
function csvField(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The dimension table as CSV (`Tool,Measurement,Value,Unit,Note`, CRLF line ends): one line per
 * metric with a plain number in the chosen unit (fractional inches stay text).
 */
export function buildCsv(rows: readonly ResultRow[], unit: MeasureUnit, snap: MeasureSnap): string {
  const lines = ['Tool,Measurement,Value,Unit,Note'];
  for (const row of exportableRows(rows)) {
    const note = inert(entryNote(row.entry));
    for (const metric of row.build.metrics) {
      const cell = metricCell(metric, unit, snap);
      lines.push(
        [inert(row.build.title), inert(metric.label), cell.value, cell.unit, note]
          .map(csvField)
          .join(','),
      );
    }
  }
  return `${lines.join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------- JSON

/** The measurements as JSON (`schemaVersion` 1): picks in photo pixels, metrics in mm and degrees. */
export function buildJson(rows: readonly ResultRow[], meta: ExportMeta): string {
  const entries = exportableRows(rows).map((row) => {
    const note = entryNote(row.entry);
    return {
      id: row.entry.id,
      tool: row.entry.tool,
      title: row.build.title,
      ...(note === '' ? {} : { note }),
      pointsPx: row.entry.points.map((p) => ({ x: roundTo(p.x, 3), y: roundTo(p.y, 3) })),
      metrics: row.build.metrics.map((m) => ({
        label: m.label,
        value: roundTo(m.value, 6),
        kind: m.kind,
        unit:
          m.kind === 'length' ? 'mm' : m.kind === 'area' ? 'mm2' : m.kind === 'angle' ? 'deg' : '',
      })),
    };
  });
  const doc = {
    schemaVersion: 1,
    units: { length: 'mm', angle: 'deg', display: meta.unit, snap: meta.snap },
    photo: { label: meta.photo.label, widthPx: meta.photo.width, heightPx: meta.photo.height },
    calibration: {
      kind: meta.calibration.kind,
      mmPerPx: roundTo(meta.calibration.mmPerPx, 6),
      confidenceMm: roundTo(meta.calibration.confidenceMm, 4),
    },
    entries,
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

// ---------------------------------------------------------------- shared plane geometry

type PlanePath = { readonly pts: readonly Point2[]; readonly closed: boolean };
type PlaneItem = {
  readonly row: ExportRow;
  readonly paths: readonly PlanePath[];
  readonly anchor: Point2 | null;
  readonly label: string;
};
type Box = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

function finite(p: Point2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y);
}

function labelFor(row: ExportRow, opts: LabelOptions): string {
  const head = row.build.metrics[0];
  const value = head ? formatMetric(head, opts.unit, opts.snap) : '';
  const note = entryNote(row.entry);
  return note === '' ? value : `${value} - ${note}`;
}

/** Maps every measurement from photo pixels onto the measured plane (mm, y down like the photo). */
function toPlane(
  rows: readonly ExportRow[],
  cal: PhotoCalibration,
  opts: LabelOptions,
): readonly PlaneItem[] {
  return rows.map((row) => {
    const paths: PlanePath[] = [];
    for (const path of row.build.paths) {
      const pts = path.pts.map((p) => imageToMm(cal, p));
      if (pts.length >= 2 && pts.every(finite)) paths.push({ pts, closed: path.closed });
    }
    const anchor = imageToMm(cal, row.build.anchor);
    return { row, paths, anchor: finite(anchor) ? anchor : null, label: labelFor(row, opts) };
  });
}

function growBox(box: Box | null, p: Point2): Box {
  if (!box) return { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
  return {
    minX: Math.min(box.minX, p.x),
    minY: Math.min(box.minY, p.y),
    maxX: Math.max(box.maxX, p.x),
    maxY: Math.max(box.maxY, p.y),
  };
}

function boxOf(points: readonly Point2[]): Box | null {
  let box: Box | null = null;
  for (const p of points) if (finite(p)) box = growBox(box, p);
  return box;
}

/** The photo's four corners on the plane, or the plain `mmPerPx` rectangle when they do not map. */
function photoBox(
  photo: { readonly width: number; readonly height: number },
  cal: PhotoCalibration,
): Box {
  const corners = [
    { x: 0, y: 0 },
    { x: photo.width, y: 0 },
    { x: photo.width, y: photo.height },
    { x: 0, y: photo.height },
  ].map((p) => imageToMm(cal, p));
  return (
    boxOf(corners) ?? {
      minX: 0,
      minY: 0,
      maxX: photo.width * cal.mmPerPx,
      maxY: photo.height * cal.mmPerPx,
    }
  );
}

/** Text height in mm: about 1/40 of the drawing, never below 1 mm. */
function textHeight(box: Box): number {
  return Math.max(1, roundTo(Math.max(box.maxX - box.minX, box.maxY - box.minY) / 40, 2));
}

type Layout = { readonly box: Box; readonly fontSize: number };

/** The drawing area (geometry and labels plus a margin, or the photo area when empty). */
function layoutOf(
  items: readonly PlaneItem[],
  photo: { readonly width: number; readonly height: number } | null,
  cal: PhotoCalibration,
): Layout {
  const geometry = boxOf(items.flatMap((it) => it.paths.flatMap((p) => p.pts)));
  const base =
    geometry ?? (photo ? photoBox(photo, cal) : { minX: 0, minY: 0, maxX: 100, maxY: 100 });
  const fontSize = textHeight(base);
  let box: Box = base;
  for (const item of items) {
    if (!item.anchor) continue;
    box = growBox(box, { x: item.anchor.x, y: item.anchor.y - fontSize });
    box = growBox(box, {
      x: item.anchor.x + fontSize * (0.5 + item.label.length * 0.6),
      y: item.anchor.y,
    });
  }
  const pad = Math.max(2, Math.max(box.maxX - box.minX, box.maxY - box.minY) * 0.05);
  return {
    fontSize,
    box: { minX: box.minX - pad, minY: box.minY - pad, maxX: box.maxX + pad, maxY: box.maxY + pad },
  };
}

// ---------------------------------------------------------------- SVG

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function svgPath(path: PlanePath): string {
  const points = path.pts.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
  return `<${path.closed ? 'polygon' : 'polyline'} points="${points}"/>`;
}

function svgRow(item: PlaneItem, fontSize: number): readonly string[] {
  const out = [
    `<g data-id="${item.row.entry.id.toString()}" data-tool="${item.row.entry.tool}" data-title="${xmlEscape(item.row.build.title)}">`,
  ];
  for (const path of item.paths) out.push(svgPath(path));
  if (item.anchor && item.label !== '') {
    const x = fmt(item.anchor.x + fontSize * 0.4);
    const y = fmt(item.anchor.y - fontSize * 0.4);
    out.push(`<text x="${x}" y="${y}">${xmlEscape(item.label)}</text>`);
  }
  out.push('</g>');
  return out;
}

/**
 * The measurements as an SVG drawn in millimetres on the measured plane (`viewBox` in mm, y down
 * like the photo): dimension geometry from each build's paths (circles are polylines) plus text labels.
 */
export function buildSvg(
  rows: readonly ResultRow[],
  photo: { readonly width: number; readonly height: number },
  cal: PhotoCalibration,
  labels: LabelOptions = DEFAULT_LABELS,
): string {
  const items = toPlane(exportableRows(rows), cal, labels);
  const { box, fontSize } = layoutOf(items, photo, cal);
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const stroke = fmt(fontSize / 12, 3);
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}mm" height="${fmt(h)}mm" viewBox="${fmt(box.minX)} ${fmt(box.minY)} ${fmt(w)} ${fmt(h)}">`,
    `<g fill="none" stroke="#000000" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round" font-family="sans-serif" font-size="${fmt(fontSize, 2)}">`,
  ];
  for (const item of items) out.push(...svgRow(item, fontSize));
  out.push('</g>', '</svg>');
  return `${out.join('\n')}\n`;
}

// ---------------------------------------------------------------- DXF

type DxfPair = readonly [number, string];

const LAYER_NAME = 'MEASURE';

/** DXF text is ASCII only: the degree sign becomes `%%d`, other characters become `?`. */
function dxfText(text: string): string {
  let out = '';
  for (const ch of text.replace(/[\r\n]+/g, ' ')) {
    const code = ch.codePointAt(0) ?? 63;
    if (ch === '\u00b0') out += '%%d';
    else out += code >= 32 && code < 127 ? ch : '?';
  }
  return out;
}

function dxfHeader(): readonly DxfPair[] {
  return [
    [0, 'SECTION'],
    [2, 'HEADER'],
    [9, '$ACADVER'],
    [1, 'AC1009'],
    [9, '$INSUNITS'],
    [70, '4'],
    [0, 'ENDSEC'],
    [0, 'SECTION'],
    [2, 'TABLES'],
    [0, 'TABLE'],
    [2, 'LTYPE'],
    [70, '1'],
    [0, 'LTYPE'],
    [2, 'CONTINUOUS'],
    [70, '0'],
    [3, 'Solid line'],
    [72, '65'],
    [73, '0'],
    [40, '0.0'],
    [0, 'ENDTAB'],
    [0, 'TABLE'],
    [2, 'LAYER'],
    [70, '1'],
    [0, 'LAYER'],
    [2, LAYER_NAME],
    [70, '0'],
    [62, '7'],
    [6, 'CONTINUOUS'],
    [0, 'ENDTAB'],
    [0, 'ENDSEC'],
  ];
}

function dxfVertex(x: number, y: number): readonly DxfPair[] {
  return [
    [0, 'VERTEX'],
    [8, LAYER_NAME],
    [10, fmt(x, 4)],
    [20, fmt(-y, 4)],
    [30, '0.0'],
  ];
}

function dxfPath(path: PlanePath): readonly DxfPair[] {
  const first = path.pts[0];
  const second = path.pts[1];
  if (!first || !second) return [];
  if (path.pts.length === 2 && !path.closed) {
    return [
      [0, 'LINE'],
      [8, LAYER_NAME],
      [10, fmt(first.x, 4)],
      [20, fmt(-first.y, 4)],
      [30, '0.0'],
      [11, fmt(second.x, 4)],
      [21, fmt(-second.y, 4)],
      [31, '0.0'],
    ];
  }
  return [
    [0, 'POLYLINE'],
    [8, LAYER_NAME],
    [66, '1'],
    [10, '0.0'],
    [20, '0.0'],
    [30, '0.0'],
    [70, path.closed ? '1' : '0'],
    ...path.pts.flatMap((p) => dxfVertex(p.x, p.y)),
    [0, 'SEQEND'],
    [8, LAYER_NAME],
  ];
}

function dxfLabel(item: PlaneItem, fontSize: number): readonly DxfPair[] {
  if (!item.anchor || item.label === '') return [];
  return [
    [0, 'TEXT'],
    [8, LAYER_NAME],
    [10, fmt(item.anchor.x + fontSize * 0.4, 4)],
    [20, fmt(-(item.anchor.y - fontSize * 0.4), 4)],
    [30, '0.0'],
    [40, fmt(fontSize, 2)],
    [1, dxfText(item.label)],
  ];
}

/**
 * The measurements as an ASCII DXF (R12 layout, `$INSUNITS` 4 = millimetres): layer `MEASURE`,
 * `LINE` for two-point paths, `POLYLINE`/`VERTEX`/`SEQEND` for longer or closed ones, `TEXT` labels.
 * Y points up (the photo's y is negated).
 */
export function buildDxf(
  rows: readonly ResultRow[],
  cal: PhotoCalibration,
  labels: LabelOptions = DEFAULT_LABELS,
): string {
  const items = toPlane(exportableRows(rows), cal, labels);
  const { fontSize } = layoutOf(items, null, cal);
  const pairs: DxfPair[] = [...dxfHeader(), [0, 'SECTION'], [2, 'ENTITIES']];
  for (const item of items) {
    for (const path of item.paths) pairs.push(...dxfPath(path));
    pairs.push(...dxfLabel(item, fontSize));
  }
  pairs.push([0, 'ENDSEC'], [0, 'EOF']);
  return `${pairs.map(([code, value]) => `${code.toString()}\r\n${value}`).join('\r\n')}\r\n`;
}
