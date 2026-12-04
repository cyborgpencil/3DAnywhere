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

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isValidRevolveAxis(axis: unknown): boolean {
  if (!isRecord(axis)) return false;
  if (axis.kind === 'base') {
    return axis.axis === 'x' || axis.axis === 'y' || axis.axis === 'z';
  }
  return axis.kind === 'line' && isNonEmptyString(axis.entityId);
}

function validateRevolveFeature(feature: Record<string, unknown>): void {
  if (!isNonEmptyString(feature.sketchId)) {
    throw new ImportSafetyError('corrupt', 'Revolve feature is missing a sketchId.');
  }
  if (feature.profileId !== null && typeof feature.profileId !== 'string') {
    throw new ImportSafetyError('corrupt', 'Revolve feature has an invalid profileId.');
  }
  if (!isValidRevolveAxis(feature.axis)) {
    throw new ImportSafetyError('corrupt', 'Revolve feature has an invalid axis.');
  }
  const modeValid =
    feature.angleMode === 'full' ||
    feature.angleMode === 'one-side' ||
    feature.angleMode === 'two-sides';
  const angleOk =
    typeof feature.angleDeg === 'number' &&
    Number.isFinite(feature.angleDeg) &&
    feature.angleDeg > 0 &&
    feature.angleDeg <= 360;
  const angle2Ok =
    feature.angle2Deg === undefined ||
    (typeof feature.angle2Deg === 'number' &&
      Number.isFinite(feature.angle2Deg) &&
      feature.angle2Deg >= 0 &&
      feature.angle2Deg <= 360);
  const opValid =
    feature.operation === 'new-body' || feature.operation === 'join' || feature.operation === 'cut';
  const targetsOk = feature.targetBodyIds === undefined || isStringArray(feature.targetBodyIds);
  if (
    !modeValid ||
    !angleOk ||
    !angle2Ok ||
    typeof feature.flip !== 'boolean' ||
    !opValid ||
    !targetsOk
  ) {
    throw new ImportSafetyError('corrupt', 'Revolve feature has invalid parameters.');
  }
}

function validateSketchEntities(node: Record<string, unknown>): void {
  if (!isRecord(node.entities)) {
    throw new ImportSafetyError('corrupt', 'Sketch entities must be a record.');
  }
  for (const entity of Object.values(node.entities)) {
    if (!isRecord(entity)) {
      throw new ImportSafetyError('corrupt', 'Sketch entity is malformed.');
    }
    if (entity.reference !== undefined && typeof entity.reference !== 'boolean') {
      throw new ImportSafetyError('corrupt', 'Sketch entity has an invalid reference flag.');
    }
  }
}

/** Validates feature-specific invariants (e.g. Hole, Revolve, sketch reference flags) in an unpacked `.3da` document. */
export function validateDocumentFeatures(document: ProjectDocument): void {
  for (const node of Object.values(document.nodes)) {
    if (isRecord(node) && node.kind === 'sketch') {
      validateSketchEntities(node);
      continue;
    }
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
      if (isRecord(feature) && feature.kind === 'revolve') {
        validateRevolveFeature(feature);
      }
    }
  }
}
