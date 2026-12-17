import type { DocumentMeasureEntry, DocumentMeasureSet, DocumentParameter } from './measureTypes';
import type { ProjectDocument } from './types';

export const MEASURE_PARAMETER_MAX_COUNT = 256;
export const MEASURE_SET_MAX_COUNT = 64;
export const MEASURE_ENTRY_MAX_COUNT = 512;

const PARAM_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;
const TOOL_IDS: ReadonlySet<string> = new Set([
  'p2p',
  'polyline',
  'circle',
  'hole2hole',
  'bolt',
  'angle',
  'area',
  'box',
  'arc',
  'fillet',
  'count',
  'note',
]);
const UNITS: ReadonlySet<string> = new Set(['mm', 'in', 'frac']);
const SNAPS: ReadonlySet<string> = new Set(['off', '0.1mm', '0.5mm', '1/64in']);
const CALIBRATION_KINDS: ReadonlySet<string> = new Set(['scale', 'homography']);

function assertFinitePositive(value: unknown, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a finite positive number.`);
  }
}

function assertArrayUnderLimit(value: unknown, max: number, msg: string): void {
  if (!Array.isArray(value) || value.length > max) {
    throw new Error(msg);
  }
}

export function assertValidDocumentParameter(param: DocumentParameter): void {
  if (typeof param.name !== 'string' || !PARAM_NAME_RE.test(param.name)) {
    throw new Error('Project parameter has an invalid name.');
  }
  assertFinitePositive(param.valueMm, `Project parameter "${param.name}"`);
}

function assertValidMeasureEntry(entry: DocumentMeasureEntry): void {
  if (typeof entry.id !== 'number' || !Number.isInteger(entry.id) || entry.id < 0) {
    throw new Error('Measurement entry has an invalid id.');
  }
  if (!TOOL_IDS.has(entry.tool)) {
    throw new Error('Measurement entry has unsupported tool.');
  }
  assertArrayUnderLimit(entry.points, 512, 'Measurement entry points are invalid.');
  for (const pt of entry.points) {
    if (
      typeof pt.x !== 'number' ||
      !Number.isFinite(pt.x) ||
      typeof pt.y !== 'number' ||
      !Number.isFinite(pt.y)
    ) {
      throw new Error('Measurement entry point coordinates must be finite numbers.');
    }
  }
  if (entry.text !== undefined && (typeof entry.text !== 'string' || entry.text.length > 256)) {
    throw new Error('Measurement entry text is invalid.');
  }
}

function assertValidCalibration(cal: NonNullable<DocumentMeasureSet['calibration']>): void {
  if (!CALIBRATION_KINDS.has(cal.kind)) {
    throw new Error('Measurement set calibration has an invalid kind.');
  }
  assertFinitePositive(cal.mmPerPx, 'Measurement set calibration mmPerPx');
  if (
    typeof cal.confidenceMm !== 'number' ||
    !Number.isFinite(cal.confidenceMm) ||
    cal.confidenceMm < 0
  ) {
    throw new Error('Measurement set calibration confidenceMm is invalid.');
  }
  if (cal.imageToPlane !== null) {
    assertArrayUnderLimit(
      cal.imageToPlane,
      9,
      'Measurement set calibration homography must have 9 finite numbers.',
    );
    if (
      cal.imageToPlane.length !== 9 ||
      cal.imageToPlane.some((v) => typeof v !== 'number' || !Number.isFinite(v))
    ) {
      throw new Error('Measurement set calibration homography must have 9 finite numbers.');
    }
  }
}

export function assertValidDocumentMeasureSet(set: DocumentMeasureSet): void {
  if (typeof set.id !== 'string' || set.id.trim().length === 0) {
    throw new Error('Measurement set has an invalid id.');
  }
  if (typeof set.name !== 'string' || set.name.trim().length === 0 || set.name.length > 120) {
    throw new Error('Measurement set has an invalid name.');
  }
  if (typeof set.photoLabel !== 'string' || set.photoLabel.length > 256) {
    throw new Error('Measurement set has an invalid photoLabel.');
  }
  if (
    set.imageId !== null &&
    (typeof set.imageId !== 'string' || set.imageId.trim().length === 0)
  ) {
    throw new Error('Measurement set has an invalid imageId.');
  }
  if (
    typeof set.photoWidth !== 'number' ||
    !Number.isInteger(set.photoWidth) ||
    set.photoWidth <= 0 ||
    typeof set.photoHeight !== 'number' ||
    !Number.isInteger(set.photoHeight) ||
    set.photoHeight <= 0
  ) {
    throw new Error('Measurement set photo dimensions must be positive integers.');
  }
  if (!UNITS.has(set.unit) || !SNAPS.has(set.snap)) {
    throw new Error('Measurement set has invalid unit or snap settings.');
  }
  if (set.calibration !== null) assertValidCalibration(set.calibration);
  assertArrayUnderLimit(
    set.entries,
    MEASURE_ENTRY_MAX_COUNT,
    'Measurement set entries exceed limit.',
  );
  for (const entry of set.entries) assertValidMeasureEntry(entry);
}

/** Validates optional Schema 17 `parameters` and `measureSets` arrays on a project document. */
export function validateDocumentMeasureData(doc: ProjectDocument): void {
  if (doc.parameters !== undefined) {
    assertArrayUnderLimit(
      doc.parameters,
      MEASURE_PARAMETER_MAX_COUNT,
      `Project exceeds the ${String(MEASURE_PARAMETER_MAX_COUNT)}-parameter limit.`,
    );
    for (const param of doc.parameters) assertValidDocumentParameter(param);
  }
  if (doc.measureSets !== undefined) {
    assertArrayUnderLimit(
      doc.measureSets,
      MEASURE_SET_MAX_COUNT,
      `Project exceeds the ${String(MEASURE_SET_MAX_COUNT)}-measurement-set limit.`,
    );
    for (const set of doc.measureSets) assertValidDocumentMeasureSet(set);
  }
}
