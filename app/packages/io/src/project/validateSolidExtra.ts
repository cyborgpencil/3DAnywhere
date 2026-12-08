import { ImportSafetyError } from '../safety/caps';

function isRec(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function isPosNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function isNonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

function isFaceRef(v: unknown): boolean {
  return isRec(v) && v.kind === 'face' && isNonEmptyStr(v.featureId) && isNonEmptyStr(v.role);
}

function validateShellDraft(raw: Record<string, unknown>): boolean {
  if (raw.kind === 'shell') {
    return (
      isNonEmptyStr(raw.bodyId) &&
      isPosNum(raw.thicknessMm) &&
      (raw.direction === 'inside' || raw.direction === 'outside') &&
      Array.isArray(raw.openFaces) &&
      raw.openFaces.every(isFaceRef)
    );
  }
  return (
    isNonEmptyStr(raw.bodyId) &&
    typeof raw.angleDeg === 'number' &&
    Number.isFinite(raw.angleDeg) &&
    Math.abs(raw.angleDeg) < 89 &&
    isNonEmptyStr(raw.neutralPlane) &&
    Array.isArray(raw.faces) &&
    raw.faces.every(isFaceRef)
  );
}

function validateSweepLoft(raw: Record<string, unknown>): boolean {
  const validOp =
    raw.operation === 'new-body' || raw.operation === 'join' || raw.operation === 'cut';
  if (!validOp) return false;
  if (raw.kind === 'sweep') {
    return isNonEmptyStr(raw.profileSketchId) && isNonEmptyStr(raw.pathSketchId);
  }
  return (
    Array.isArray(raw.profileSketchIds) &&
    raw.profileSketchIds.length >= 2 &&
    raw.profileSketchIds.every(isNonEmptyStr) &&
    typeof raw.ruled === 'boolean'
  );
}

function validateCircMirrorDirect(raw: Record<string, unknown>): boolean {
  if (raw.kind === 'circular-pattern') {
    return (
      isNonEmptyStr(raw.bodyId) &&
      isRec(raw.axis) &&
      (raw.axis.kind === 'base' || raw.axis.kind === 'axis-node') &&
      typeof raw.count === 'number' &&
      Number.isInteger(raw.count) &&
      raw.count >= 2 &&
      raw.count <= 200 &&
      isPosNum(raw.totalAngleDeg) &&
      raw.totalAngleDeg <= 360 &&
      (raw.result === 'join' || raw.result === 'new-bodies')
    );
  }
  if (raw.kind === 'mirror-body') {
    return (
      isNonEmptyStr(raw.bodyId) &&
      isRec(raw.plane) &&
      (raw.plane.kind === 'base' || raw.plane.kind === 'plane-node') &&
      (raw.result === 'join' || raw.result === 'new-body')
    );
  }
  return (
    isNonEmptyStr(raw.bodyId) &&
    (raw.mode === 'push-pull' || raw.mode === 'move-face') &&
    isFaceRef(raw.face) &&
    typeof raw.distanceMm === 'number' &&
    Number.isFinite(raw.distanceMm)
  );
}

/** Validates Schema 7 solid/direct-edit timeline features (`Shell`, `Draft`, `Sweep`, `Loft`, `CircularPattern`, `MirrorBody`, `DirectEdit`). */
export function validateSolidExtraFeature(raw: Record<string, unknown>): void {
  const k = raw.kind;
  let ok = true;
  if (k === 'shell' || k === 'draft') ok = validateShellDraft(raw);
  else if (k === 'sweep' || k === 'loft') ok = validateSweepLoft(raw);
  else if (k === 'circular-pattern' || k === 'mirror-body' || k === 'direct-edit') {
    ok = validateCircMirrorDirect(raw);
  }
  if (!ok) {
    throw new ImportSafetyError(
      'corrupt',
      `The project document contains an invalid ${String(k)} feature.`,
    );
  }
}
