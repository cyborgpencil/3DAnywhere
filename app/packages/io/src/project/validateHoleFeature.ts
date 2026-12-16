import { isValidTopoSignature } from './validateSolidExtra';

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

function isValidHoleThreadSpec(ts: unknown): boolean {
  if (!isRecord(ts)) return false;
  if (!isFinitePositive(ts.majorDiaMm) || !isFinitePositive(ts.minorDiaMm)) return false;
  if (ts.minorDiaMm >= ts.majorDiaMm) return false;
  if (!isFinitePositive(ts.pitchMm) || !isFinitePositive(ts.leadMm)) return false;
  if (
    typeof ts.starts !== 'number' ||
    !Number.isInteger(ts.starts) ||
    ts.starts < 1 ||
    ts.starts > 8
  ) {
    return false;
  }
  if (
    typeof ts.flankAngleDeg !== 'number' ||
    !Number.isFinite(ts.flankAngleDeg) ||
    ts.flankAngleDeg <= 0 ||
    ts.flankAngleDeg >= 180
  ) {
    return false;
  }
  if (typeof ts.leftHand !== 'boolean') return false;
  if (ts.cylinderAxis !== undefined) {
    if (
      !isRecord(ts.cylinderAxis) ||
      !isFinitePositive(ts.cylinderAxis.radiusMm) ||
      !isFinitePositive(ts.cylinderAxis.lengthMm)
    ) {
      return false;
    }
  }
  return isNonEmptyString(ts.system) && isNonEmptyString(ts.sizeLabel);
}

function isValidAngle(angle: unknown): boolean {
  return typeof angle === 'number' && Number.isFinite(angle) && angle > 0 && angle < 180;
}

function isValidHoleSubtype(feature: Record<string, unknown>, diameterMm: number): boolean {
  const holeType = feature.holeType;
  if (holeType === 'simple') return true;
  if (holeType === 'counterbore' || holeType === 'counterdrill') {
    const cbOk =
      isFinitePositive(feature.counterboreDiameterMm) &&
      feature.counterboreDiameterMm > diameterMm &&
      isFinitePositive(feature.counterboreDepthMm);
    return holeType === 'counterbore' ? cbOk : cbOk && isValidAngle(feature.countersinkAngleDeg);
  }
  if (holeType === 'countersink') {
    return (
      isFinitePositive(feature.countersinkDiameterMm) &&
      feature.countersinkDiameterMm > diameterMm &&
      isValidAngle(feature.countersinkAngleDeg)
    );
  }
  if (holeType === 'threaded' || holeType === 'external-thread') {
    return isValidHoleThreadSpec(feature.threadSpec);
  }
  return false;
}

/** Validates a Schema 13 HoleFeature (including optional threaded / external-thread spec). */
export function isValidHoleFeature(feature: unknown): boolean {
  if (!isRecord(feature)) return false;
  const face = feature.face;
  if (!isRecord(face) || face.kind !== 'face') return false;
  if (!isNonEmptyString(face.featureId) || !isNonEmptyString(face.role)) return false;
  if (!isValidTopoSignature(face.topo)) return false;
  if (feature.targetBodyId !== undefined && !isNonEmptyString(feature.targetBodyId)) return false;
  const pts = feature.pointsMm;
  if (!Array.isArray(pts) || pts.length === 0 || !pts.every(isValidPoint)) {
    return false;
  }
  if (!isFinitePositive(feature.diameterMm)) return false;
  if (feature.depth !== 'through' && !isFinitePositive(feature.depth)) return false;
  return isValidHoleSubtype(feature, feature.diameterMm);
}
