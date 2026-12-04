import type { ProjectDocument } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isValidPoint(pt: unknown): boolean {
  return (
    isRecord(pt) &&
    typeof pt.x === 'number' &&
    Number.isFinite(pt.x) &&
    typeof pt.y === 'number' &&
    Number.isFinite(pt.y)
  );
}

function isValidHoleSubtype(feature: Record<string, unknown>, diameterMm: number): boolean {
  const holeType = feature.holeType;
  if (holeType === 'simple') return true;
  if (holeType === 'counterbore') {
    return (
      isFinitePositive(feature.counterboreDiameterMm) &&
      feature.counterboreDiameterMm > diameterMm &&
      isFinitePositive(feature.counterboreDepthMm)
    );
  }
  if (holeType === 'countersink') {
    return (
      isFinitePositive(feature.countersinkDiameterMm) &&
      feature.countersinkDiameterMm > diameterMm &&
      typeof feature.countersinkAngleDeg === 'number' &&
      Number.isFinite(feature.countersinkAngleDeg) &&
      feature.countersinkAngleDeg > 0 &&
      feature.countersinkAngleDeg < 180
    );
  }
  return false;
}

function isValidHoleFeature(feature: unknown): boolean {
  if (!isRecord(feature)) return false;
  const face = feature.face;
  if (!isRecord(face) || face.kind !== 'face') return false;
  if (!isNonEmptyString(face.featureId) || !isNonEmptyString(face.role)) return false;
  if (feature.targetBodyId !== undefined && !isNonEmptyString(feature.targetBodyId)) return false;
  const pts = feature.pointsMm;
  if (!Array.isArray(pts) || pts.length === 0 || !pts.every(isValidPoint)) {
    return false;
  }
  if (!isFinitePositive(feature.diameterMm)) return false;
  if (feature.depth !== 'through' && !isFinitePositive(feature.depth)) return false;
  return isValidHoleSubtype(feature, feature.diameterMm);
}

/** Validates feature-specific invariants (e.g. Hole features) in an unpacked `.3da` document. */
export function validateDocumentFeatures(document: ProjectDocument): void {
  for (const node of Object.values(document.nodes)) {
    if (!isRecord(node) || node.kind !== 'component') continue;
    if (!Array.isArray(node.features)) {
      throw new ImportSafetyError('corrupt', 'The project document has invalid features.');
    }
    for (const feature of node.features) {
      if (isRecord(feature) && feature.kind === 'hole' && !isValidHoleFeature(feature)) {
        throw new ImportSafetyError(
          'corrupt',
          'The project document contains an invalid Hole feature.',
        );
      }
    }
  }
}
