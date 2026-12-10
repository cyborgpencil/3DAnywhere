import type { ScanBoundsMm, ScanNode, ScanSourceFormat, ScanUnit } from './scanTypes';
import type { DocumentNode, ProjectDocument } from './types';

export const SCAN_MAX_POINTS = 2_000_000;
export const SCAN_MAX_DISPLAY_POINTS = 500_000;
export const SCAN_MAX_COUNT = 24;
export const SCAN_MAX_BYTES = 128 * 1024 * 1024;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SCAN_FORMATS = new Set<ScanSourceFormat>(['ply', 'obj', 'xyz']);
const SCAN_UNITS = new Set<ScanUnit>(['mm', 'cm', 'm', 'in']);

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
}
