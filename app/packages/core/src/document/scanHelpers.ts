import type {
  ScanBoundsMm,
  ScanNode,
  ScanReFeatureRecord,
  ScanReProjectData,
  ScanSelectionSet,
  ScanSourceFormat,
  ScanTransform,
  ScanUnit,
} from './scanTypes';
import type { DocumentNode, ProjectDocument } from './types';

export const SCAN_MAX_POINTS = 2_000_000;
export const SCAN_WORKING_MAX_POINTS = 2_000_000;
export const SCAN_ORIGINAL_MAX_POINTS = 20_000_000;
export const SCAN_MAX_DISPLAY_POINTS = 500_000;
export const SCAN_MAX_COUNT = 24;
export const SCAN_MAX_BYTES = 128 * 1024 * 1024;
export const SCAN_MAX_SELECTIONS = 128;
export const SCAN_MAX_RE_FEATURES = 256;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SCAN_FORMATS = new Set<ScanSourceFormat>(['ply', 'obj', 'xyz', 'stl']);
const SCAN_UNITS = new Set<ScanUnit>(['mm', 'cm', 'm', 'in']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isScanNode(node: DocumentNode | undefined): node is ScanNode {
  return node?.kind === 'scan';
}

export function getScanNodes(doc: ProjectDocument): readonly ScanNode[] {
  return Object.values(doc.nodes).filter((node): node is ScanNode => node.kind === 'scan');
}

function isFiniteBounds(bounds: unknown): bounds is ScanBoundsMm {
  if (typeof bounds !== 'object' || bounds === null) return false;
  const b = bounds as Record<string, unknown>;
  return (
    typeof b.minX === 'number' &&
    Number.isFinite(b.minX) &&
    typeof b.minY === 'number' &&
    Number.isFinite(b.minY) &&
    typeof b.minZ === 'number' &&
    Number.isFinite(b.minZ) &&
    typeof b.maxX === 'number' &&
    Number.isFinite(b.maxX) &&
    typeof b.maxY === 'number' &&
    Number.isFinite(b.maxY) &&
    typeof b.maxZ === 'number' &&
    Number.isFinite(b.maxZ) &&
    b.minX <= b.maxX &&
    b.minY <= b.maxY &&
    b.minZ <= b.maxZ
  );
}

function isFiniteVec3Obj(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false;
  const rec = v as Record<string, unknown>;
  return (
    typeof rec.x === 'number' &&
    Number.isFinite(rec.x) &&
    typeof rec.y === 'number' &&
    Number.isFinite(rec.y) &&
    typeof rec.z === 'number' &&
    Number.isFinite(rec.z)
  );
}

function isValidScanTransform(t: unknown): t is ScanTransform {
  if (typeof t !== 'object' || t === null) return false;
  const rec = t as Record<string, unknown>;
  return (
    isFiniteVec3Obj(rec.positionMm) &&
    isFiniteVec3Obj(rec.rotationDeg) &&
    isFiniteVec3Obj(rec.scale)
  );
}

function assertValidOptionalScanFields(node: ScanNode): void {
  if (
    node.scaleFactor !== undefined &&
    (typeof node.scaleFactor !== 'number' ||
      !Number.isFinite(node.scaleFactor) ||
      node.scaleFactor <= 0)
  ) {
    throw new Error('Scan node has an invalid scaleFactor.');
  }
  if (
    node.colorHex !== undefined &&
    (typeof node.colorHex !== 'string' || !HEX_COLOR_RE.test(node.colorHex))
  ) {
    throw new Error('Scan node colorHex must be a #rrggbb hex color.');
  }
  if (
    node.opacity !== undefined &&
    (typeof node.opacity !== 'number' ||
      !Number.isFinite(node.opacity) ||
      node.opacity < 0.05 ||
      node.opacity > 1)
  ) {
    throw new Error('Scan node opacity must be between 0.05 and 1.');
  }
  if (node.transform !== undefined && !isValidScanTransform(node.transform)) {
    throw new Error('Scan node has an invalid transform.');
  }
  if (
    node.originalPointCount !== undefined &&
    (!Number.isInteger(node.originalPointCount) ||
      node.originalPointCount < 0 ||
      node.originalPointCount > SCAN_ORIGINAL_MAX_POINTS)
  ) {
    throw new Error('Scan node has an invalid originalPointCount.');
  }
  if (
    node.originalTriangleCount !== undefined &&
    (!Number.isInteger(node.originalTriangleCount) || node.originalTriangleCount < 0)
  ) {
    throw new Error('Scan node has an invalid originalTriangleCount.');
  }
  if (node.originalAttachmentPath !== undefined) {
    const p = node.originalAttachmentPath;
    if (
      typeof p !== 'string' ||
      !p.startsWith('scans/') ||
      p.includes('..') ||
      p.includes('\\') ||
      p.length > 180
    ) {
      throw new Error('Scan node has an invalid originalAttachmentPath.');
    }
  }
  if (node.workingAutoSimplified !== undefined && typeof node.workingAutoSimplified !== 'boolean') {
    throw new Error('Scan node workingAutoSimplified must be a boolean.');
  }
}

/** Validates every persisted field on a ScanNode; throws an Error on corrupt or hostile values. */
export function assertValidScanNode(node: ScanNode): void {
  if (typeof node.id !== 'string' || node.id.length === 0 || FORBIDDEN_KEYS.has(node.id)) {
    throw new Error('Scan node has an invalid id.');
  }
  if (typeof node.name !== 'string' || node.name.length === 0) {
    throw new Error('Scan node has an invalid name.');
  }
  if (typeof node.fileName !== 'string' || node.fileName.length === 0) {
    throw new Error('Scan node has an invalid fileName.');
  }
  if (!SCAN_FORMATS.has(node.format)) {
    throw new Error(`Scan node has unsupported format "${node.format}".`);
  }
  if (!SCAN_UNITS.has(node.sourceUnits)) {
    throw new Error(`Scan node has unsupported unit "${node.sourceUnits}".`);
  }
  if (
    !Number.isInteger(node.pointCount) ||
    node.pointCount < 0 ||
    node.pointCount > SCAN_MAX_POINTS
  ) {
    throw new Error('Scan node has an invalid pointCount.');
  }
  if (
    !Number.isInteger(node.displayedPointCount) ||
    node.displayedPointCount < 0 ||
    node.displayedPointCount > node.pointCount
  ) {
    throw new Error('Scan node has an invalid displayedPointCount.');
  }
  if (
    typeof node.hasNormals !== 'boolean' ||
    typeof node.hasColors !== 'boolean' ||
    typeof node.reconstructed !== 'boolean'
  ) {
    throw new Error('Scan node boolean flags must be booleans.');
  }
  if (!Number.isInteger(node.triangleCount) || node.triangleCount < 0) {
    throw new Error('Scan node has an invalid triangleCount.');
  }
  if (!isFiniteBounds(node.boundsMm)) {
    throw new Error('Scan node has invalid boundsMm.');
  }
  if (node.cropBoxMm !== null && !isFiniteBounds(node.cropBoxMm)) {
    throw new Error('Scan node has an invalid cropBoxMm.');
  }
  if (
    node.outlierSigma !== null &&
    (typeof node.outlierSigma !== 'number' ||
      !Number.isFinite(node.outlierSigma) ||
      node.outlierSigma <= 0)
  ) {
    throw new Error('Scan node has an invalid outlierSigma.');
  }
  if (
    node.decimationTargetFaces !== null &&
    (!Number.isInteger(node.decimationTargetFaces) || node.decimationTargetFaces < 0)
  ) {
    throw new Error('Scan node has an invalid decimationTargetFaces.');
  }
  if (
    !Number.isInteger(node.byteLength) ||
    node.byteLength < 0 ||
    node.byteLength > SCAN_MAX_BYTES
  ) {
    throw new Error('Scan node has an invalid byteLength.');
  }
  if (typeof node.visible !== 'boolean' || typeof node.locked !== 'boolean') {
    throw new Error('Scan node visibility flags must be booleans.');
  }
  assertValidOptionalScanFields(node);
}

function assertValidScanSelectionSet(sel: ScanSelectionSet): void {
  if (typeof sel.id !== 'string' || sel.id.length === 0 || FORBIDDEN_KEYS.has(sel.id)) {
    throw new Error('Scan selection set has an invalid id.');
  }
  if (typeof sel.scanId !== 'string' || sel.scanId.length === 0) {
    throw new Error('Scan selection set has an invalid scanId.');
  }
  if (typeof sel.name !== 'string' || sel.name.length === 0 || sel.name.length > 120) {
    throw new Error('Scan selection set has an invalid name.');
  }
  if (!Number.isInteger(sel.meshRevision) || sel.meshRevision < 0) {
    throw new Error('Scan selection set has an invalid meshRevision.');
  }
  if (
    !Array.isArray(sel.triangleIndices) ||
    sel.triangleIndices.some((i) => !Number.isInteger(i) || i < 0)
  ) {
    throw new Error('Scan selection set has invalid triangleIndices.');
  }
  if (
    sel.colorHex !== undefined &&
    (typeof sel.colorHex !== 'string' || !HEX_COLOR_RE.test(sel.colorHex))
  ) {
    throw new Error('Scan selection set colorHex must be a #rrggbb hex color.');
  }
}

function assertValidScanReFeatureRecord(feat: ScanReFeatureRecord): void {
  if (typeof feat.id !== 'string' || feat.id.length === 0 || FORBIDDEN_KEYS.has(feat.id)) {
    throw new Error('Scan RE feature has an invalid id.');
  }
  if (typeof feat.kind !== 'string' || feat.kind.length === 0) {
    throw new Error('Scan RE feature has an invalid kind.');
  }
  if (typeof feat.name !== 'string' || feat.name.length === 0 || feat.name.length > 120) {
    throw new Error('Scan RE feature has an invalid name.');
  }
  if (typeof feat.scanId !== 'string' || feat.scanId.length === 0) {
    throw new Error('Scan RE feature has an invalid scanId.');
  }
  if (typeof feat.suppressed !== 'boolean') {
    throw new Error('Scan RE feature suppressed must be a boolean.');
  }
  const rawParams: unknown = feat.params;
  if (typeof rawParams !== 'object' || rawParams === null || Array.isArray(rawParams)) {
    throw new Error('Scan RE feature params must be an object.');
  }
}

/** Validates additive `ProjectDocument.scanRe` data (Schema 19). */
export function validateDocumentScanReData(doc: Pick<ProjectDocument, 'scanRe'>): void {
  const data: ScanReProjectData | undefined = doc.scanRe;
  if (data === undefined) return;
  const rawData: unknown = data;
  if (typeof rawData !== 'object' || rawData === null) {
    throw new Error('Project scanRe payload must be an object.');
  }
  if (
    data.referenceVisibleInPart !== undefined &&
    typeof data.referenceVisibleInPart !== 'boolean'
  ) {
    throw new Error('Project scanRe.referenceVisibleInPart must be a boolean.');
  }
  if (data.selections !== undefined) {
    const rawSelections: unknown = data.selections;
    if (!Array.isArray(rawSelections) || rawSelections.length > SCAN_MAX_SELECTIONS) {
      throw new Error('Project scanRe.selections is invalid.');
    }
    for (const sel of data.selections) {
      assertValidScanSelectionSet(sel);
    }
  }
  if (data.features !== undefined) {
    const rawFeatures: unknown = data.features;
    if (!Array.isArray(rawFeatures) || rawFeatures.length > SCAN_MAX_RE_FEATURES) {
      throw new Error('Project scanRe.features is invalid.');
    }
    for (const feat of data.features) {
      assertValidScanReFeatureRecord(feat);
    }
  }
}
