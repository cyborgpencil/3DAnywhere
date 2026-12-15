import type { ProjectDocument } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';
import { isValidTopoSignature, validateSolidExtraFeature } from './validateSolidExtra';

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

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isValidRevolveAxis(axis: unknown): boolean {
  if (!isRecord(axis)) return false;
  if (axis.kind === 'base') {
    return axis.axis === 'x' || axis.axis === 'y' || axis.axis === 'z';
  }
  if (axis.kind === 'axis-node') {
    return isNonEmptyString(axis.axisId);
  }
  return (
    axis.kind === 'line' &&
    isNonEmptyString(axis.entityId) &&
    (axis.sketchId === undefined || isNonEmptyString(axis.sketchId))
  );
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
    feature.operation === 'new-body' ||
    feature.operation === 'join' ||
    feature.operation === 'cut' ||
    feature.operation === 'intersect';
  const targetsOk = feature.targetBodyIds === undefined || isStringArray(feature.targetBodyIds);
  const profilesOk = feature.profileIds === undefined || isStringArray(feature.profileIds);
  if (
    !profilesOk ||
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

const SKETCH_LAYER_INTENTS = new Set(['cut', 'engrave', 'score', 'draw', 'extrude']);

function validateSketchLayers(node: Record<string, unknown>): void {
  if (node.activeLayerId !== undefined && !isNonEmptyString(node.activeLayerId)) {
    throw new ImportSafetyError('corrupt', 'Sketch activeLayerId is invalid.');
  }
  if (node.layers === undefined) return;
  if (!Array.isArray(node.layers)) {
    throw new ImportSafetyError('corrupt', 'Sketch layers must be an array.');
  }
  for (const layer of node.layers) {
    if (
      !isRecord(layer) ||
      !isNonEmptyString(layer.id) ||
      !isNonEmptyString(layer.name) ||
      !isNonEmptyString(layer.color) ||
      typeof layer.intent !== 'string' ||
      !SKETCH_LAYER_INTENTS.has(layer.intent)
    ) {
      throw new ImportSafetyError('corrupt', 'Sketch layer is malformed.');
    }
  }
}

function validateMachineLayerSetting(setting: unknown): boolean {
  if (!isRecord(setting)) return false;
  return (
    typeof setting.enabled === 'boolean' &&
    typeof setting.powerPercent === 'number' &&
    Number.isFinite(setting.powerPercent) &&
    typeof setting.speedMmPerMin === 'number' &&
    Number.isFinite(setting.speedMmPerMin) &&
    typeof setting.passes === 'number' &&
    Number.isFinite(setting.passes)
  );
}

function isFiniteInRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

const CNC_OPERATIONS = new Set(['off', 'profile-outside', 'profile-inside', 'pocket', 'engrave']);
const CNC_TOOLS = new Set(['t1', 't2', 't3']);

function validateCncLayerOp(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  return (
    typeof raw.operation === 'string' &&
    CNC_OPERATIONS.has(raw.operation) &&
    isFiniteInRange(raw.depthMm, 0.05, 130) &&
    typeof raw.tool === 'string' &&
    CNC_TOOLS.has(raw.tool)
  );
}

function validateCncExportSettings(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!isRecord(raw)) return false;
  if (typeof raw.profile !== 'string') return false;
  if (raw.profile !== 'carvera-air') {
    raw.profile = 'carvera-air';
  }
  const rangesOk =
    isFiniteInRange(raw.stockZMm, 0.5, 130) &&
    isFiniteInRange(raw.stockMarginMm, 0, 50) &&
    isFiniteInRange(raw.stepDownMm, 0.05, 20) &&
    isFiniteInRange(raw.stepoverPercent, 5, 90) &&
    typeof raw.climb === 'boolean' &&
    typeof raw.tabsEnabled === 'boolean' &&
    isFiniteInRange(raw.feedMmPerMin, 1, 6000) &&
    isFiniteInRange(raw.plungeMmPerMin, 1, 6000) &&
    isFiniteInRange(raw.spindleRpm, 3000, 13000) &&
    isFiniteInRange(raw.safeZMm, 1, 50);
  const tabCountOk = raw.tabCount === undefined || isFiniteInRange(raw.tabCount, 1, 100);
  const tabWidthOk = raw.tabWidthMm === undefined || isFiniteInRange(raw.tabWidthMm, 0.1, 50);
  const tabHeightOk = raw.tabHeightMm === undefined || isFiniteInRange(raw.tabHeightMm, 0.05, 50);
  const layersOk = isRecord(raw.layers) && Object.values(raw.layers).every(validateCncLayerOp);
  return rangesOk && tabCountOk && tabWidthOk && tabHeightOk && layersOk;
}

function validateOptionalMachineFields(raw: Record<string, unknown>): boolean {
  const kerfOk = raw.kerfMm === undefined || isFiniteInRange(raw.kerfMm, 0, 2);
  if (raw.laserFormat !== undefined) {
    if (typeof raw.laserFormat !== 'string') return false;
    if (raw.laserFormat !== 'gcode' && raw.laserFormat !== 'dxf') {
      raw.laserFormat = 'gcode';
    }
  }
  if (raw.knifeFormat !== undefined) {
    if (typeof raw.knifeFormat !== 'string') return false;
    if (raw.knifeFormat !== 'gcode' && raw.knifeFormat !== 'hpgl' && raw.knifeFormat !== 'dxf') {
      raw.knifeFormat = 'gcode';
    }
  }
  const offsetOk = raw.knifeOffsetMm === undefined || isFiniteInRange(raw.knifeOffsetMm, 0.05, 2);
  const swivelOk = raw.knifeSwivelDeg === undefined || isFiniteInRange(raw.knifeSwivelDeg, 5, 90);
  const downZOk =
    raw.knifeDownZMm === undefined ||
    (typeof raw.knifeDownZMm === 'number' && Number.isFinite(raw.knifeDownZMm));
  const upZOk =
    raw.knifeUpZMm === undefined ||
    (typeof raw.knifeUpZMm === 'number' && Number.isFinite(raw.knifeUpZMm));
  const cncOk = validateCncExportSettings(raw.cnc);
  return kerfOk && offsetOk && swivelOk && downZOk && upZOk && cncOk;
}

function validateMachineExport(raw: unknown): void {
  if (raw === undefined) return;
  if (!isRecord(raw)) {
    throw new ImportSafetyError('corrupt', 'Machine export settings are malformed.');
  }
  const machineOk =
    raw.machine === 'laser' ||
    raw.machine === 'pen-plotter' ||
    raw.machine === 'drag-knife' ||
    raw.machine === 'cnc-router';
  const ctrlOk =
    raw.controller === 'grbl' ||
    raw.controller === 'smoothie' ||
    raw.controller === 'marlin' ||
    raw.controller === 'linuxcnc';
  const powerOk = raw.powerMode === 'm4' || raw.powerMode === 'm3';
  const liftOk = raw.penLiftMode === 'z' || raw.penLiftMode === 'servo';
  const orderOk = raw.order === 'inside-first' || raw.order === 'as-drawn';
  const numsOk =
    typeof raw.penUpZMm === 'number' &&
    Number.isFinite(raw.penUpZMm) &&
    typeof raw.penDownZMm === 'number' &&
    Number.isFinite(raw.penDownZMm) &&
    typeof raw.penUpServo === 'number' &&
    Number.isFinite(raw.penUpServo) &&
    typeof raw.penDownServo === 'number' &&
    Number.isFinite(raw.penDownServo);
  const fileOk = raw.fileName === undefined || typeof raw.fileName === 'string';
  const layersOk =
    isRecord(raw.layers) && Object.values(raw.layers).every(validateMachineLayerSetting);
  if (
    !machineOk ||
    !ctrlOk ||
    !powerOk ||
    !liftOk ||
    !orderOk ||
    !numsOk ||
    !fileOk ||
    !layersOk ||
    !validateOptionalMachineFields(raw)
  ) {
    throw new ImportSafetyError('corrupt', 'Machine export settings contain invalid fields.');
  }
}

function validateSketchEntity(entity: Record<string, unknown>): void {
  if (entity.reference !== undefined && typeof entity.reference !== 'boolean') {
    throw new ImportSafetyError('corrupt', 'Sketch entity has an invalid reference flag.');
  }
  if (entity.layerId !== undefined && !isNonEmptyString(entity.layerId)) {
    throw new ImportSafetyError('corrupt', 'Sketch entity has an invalid layerId.');
  }
  if (entity.kind === 'ellipse') {
    const valid =
      isNonEmptyString(entity.centerPointId) &&
      isFinitePositive(entity.majorRadiusMm) &&
      isFinitePositive(entity.minorRadiusMm) &&
      typeof entity.angleDeg === 'number' &&
      Number.isFinite(entity.angleDeg) &&
      typeof entity.construction === 'boolean';
    if (!valid) {
      throw new ImportSafetyError('corrupt', 'Ellipse sketch entity has invalid fields.');
    }
  }
  validateProjectedFrom(entity.projectedFrom);
}

function validateSketchEntities(node: Record<string, unknown>): void {
  if (!isRecord(node.entities)) {
    throw new ImportSafetyError('corrupt', 'Sketch entities must be a record.');
  }
  validateSketchLayers(node);
  for (const entity of Object.values(node.entities)) {
    if (!isRecord(entity)) {
      throw new ImportSafetyError('corrupt', 'Sketch entity is malformed.');
    }
    validateSketchEntity(entity);
  }
}

/** A linked projection names the body edge it follows (feature id and the two face roles). */
function validateProjectedFrom(value: unknown): void {
  if (value === undefined) return;
  const rec = isRecord(value) ? value : null;
  const ref = rec !== null && isRecord(rec.ref) ? rec.ref : null;
  const stale = rec?.stale;
  const ok =
    ref !== null &&
    isNonEmptyString(ref.featureId) &&
    isNonEmptyString(ref.roleA) &&
    isNonEmptyString(ref.roleB) &&
    isValidTopoSignature(ref.topo) &&
    (stale === undefined || typeof stale === 'boolean');
  if (!ok) {
    throw new ImportSafetyError('corrupt', 'Sketch entity has an invalid projectedFrom.');
  }
}

function validateExtrudeOrCutFeature(feature: Record<string, unknown>): void {
  if (
    (feature.profileIds !== undefined && !isStringArray(feature.profileIds)) ||
    (feature.curveIds !== undefined && !isStringArray(feature.curveIds))
  ) {
    throw new ImportSafetyError(
      'corrupt',
      'Extrude feature has invalid profile or curve selection.',
    );
  }
  if (feature.kind === 'extrude' && feature.operation !== undefined) {
    const validOp =
      feature.operation === 'new-body' ||
      feature.operation === 'join' ||
      feature.operation === 'intersect';
    if (!validOp) {
      throw new ImportSafetyError('corrupt', 'Extrude feature has an invalid operation.');
    }
  }
  if (feature.targetBodyIds !== undefined && !isStringArray(feature.targetBodyIds)) {
    throw new ImportSafetyError('corrupt', 'Extrude feature has invalid targetBodyIds.');
  }
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value));
}

function validateSplitFeature(feature: Record<string, unknown>): void {
  const keepOk = feature.keep === 'both' || feature.keep === 'a' || feature.keep === 'b';
  const tool = isRecord(feature.tool) ? feature.tool : null;
  if (!isNonEmptyString(feature.bodyId) || !keepOk || tool === null) {
    throw new ImportSafetyError('corrupt', 'Split feature has invalid parameters.');
  }
  const kind = tool.kind;
  const ok =
    (kind === 'plane' &&
      (tool.plane === 'XY' || tool.plane === 'XZ' || tool.plane === 'YZ') &&
      typeof tool.offsetMm === 'number' &&
      Number.isFinite(tool.offsetMm) &&
      isOptionalFiniteNumber(tool.tiltUDeg) &&
      isOptionalFiniteNumber(tool.tiltVDeg)) ||
    (kind === 'face' &&
      isRecord(tool.face) &&
      tool.face.kind === 'face' &&
      isNonEmptyString(tool.face.featureId) &&
      isNonEmptyString(tool.face.role) &&
      isValidTopoSignature(tool.face.topo) &&
      typeof tool.offsetMm === 'number' &&
      Number.isFinite(tool.offsetMm) &&
      isOptionalFiniteNumber(tool.tiltUDeg) &&
      isOptionalFiniteNumber(tool.tiltVDeg)) ||
    (kind === 'body' && isNonEmptyString(tool.toolBodyId)) ||
    (kind === 'sketch' &&
      isNonEmptyString(tool.sketchId) &&
      (tool.profileIds === undefined || isStringArray(tool.profileIds)));
  if (!ok) {
    throw new ImportSafetyError('corrupt', 'Split feature tool is malformed.');
  }
}

function validateMoveFeature(feature: Record<string, unknown>): void {
  if (feature.rotationDeg !== undefined && !isFiniteVec3Record(feature.rotationDeg)) {
    throw new ImportSafetyError('corrupt', 'Move feature has invalid rotationDeg.');
  }
  if (feature.scale !== undefined) {
    if (!isFiniteVec3Record(feature.scale)) {
      throw new ImportSafetyError('corrupt', 'Move feature has invalid scale.');
    }
    const sc = feature.scale as { x: number; y: number; z: number };
    if (sc.x <= 0 || sc.y <= 0 || sc.z <= 0) {
      throw new ImportSafetyError('corrupt', 'Move feature has invalid scale.');
    }
  }
  if (feature.pivotMm !== undefined && !isFiniteVec3Record(feature.pivotMm)) {
    throw new ImportSafetyError('corrupt', 'Move feature has invalid pivotMm.');
  }
}

function isFiniteVec3Record(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y) &&
    typeof value.z === 'number' &&
    Number.isFinite(value.z)
  );
}

function validateConstructionNode(node: Record<string, unknown>): void {
  if (node.kind === 'plane') {
    const src = node.source;
    if (!isRecord(src) || typeof src.kind !== 'string') {
      throw new ImportSafetyError('corrupt', 'Plane node has an invalid source.');
    }
    if (
      (src.kind === 'offset' &&
        (typeof src.offsetMm !== 'number' || !Number.isFinite(src.offsetMm))) ||
      (src.kind === 'angle' &&
        (typeof src.angleDeg !== 'number' ||
          !Number.isFinite(src.angleDeg) ||
          !isRecord(src.hinge)))
    ) {
      throw new ImportSafetyError('corrupt', 'Plane node has invalid offset or angle source.');
    }
  }
  if (node.kind === 'axis') {
    if (!isFiniteVec3Record(node.originMm) || !isFiniteVec3Record(node.direction)) {
      throw new ImportSafetyError('corrupt', 'Construction axis has invalid geometry.');
    }
  }
  if (node.kind === 'point' && !isFiniteVec3Record(node.positionMm)) {
    throw new ImportSafetyError('corrupt', 'Construction point has invalid coordinates.');
  }
}

function validateFilletEdges(feature: Record<string, unknown>): void {
  if (!Array.isArray(feature.edges)) return;
  for (const edge of feature.edges) {
    if (
      !isRecord(edge) ||
      !isNonEmptyString(edge.featureId) ||
      !isNonEmptyString(edge.roleA) ||
      !isNonEmptyString(edge.roleB) ||
      !isValidTopoSignature(edge.topo)
    ) {
      throw new ImportSafetyError('corrupt', 'Fillet feature has an invalid edge reference.');
    }
  }
}

/** Validates feature-specific invariants (e.g. Hole, Revolve, Extrude, Move, construction nodes & layers) in an unpacked `.3da` document. */
export function validateDocumentFeatures(document: ProjectDocument): void {
  validateMachineExport((document as Record<string, unknown>).machineExport);
  for (const node of Object.values(document.nodes)) {
    if (
      isRecord(node) &&
      (node.kind === 'plane' || node.kind === 'axis' || node.kind === 'point')
    ) {
      validateConstructionNode(node);
      continue;
    }
    if (isRecord(node) && node.kind === 'sketch') {
      validateSketchEntities(node);
      continue;
    }
    if (!isRecord(node) || node.kind !== 'component') continue;
    if (!Array.isArray(node.features)) {
      throw new ImportSafetyError('corrupt', 'The project document has invalid features.');
    }
    for (const feature of node.features) {
      if (!isRecord(feature)) continue;
      if (feature.kind === 'hole' && !isValidHoleFeature(feature)) {
        throw new ImportSafetyError(
          'corrupt',
          'The project document contains an invalid Hole feature.',
        );
      }
      if (feature.kind === 'revolve') validateRevolveFeature(feature);
      if (feature.kind === 'extrude' || feature.kind === 'cut')
        validateExtrudeOrCutFeature(feature);
      if (feature.kind === 'split') validateSplitFeature(feature);
      if (feature.kind === 'move') validateMoveFeature(feature);
      if (feature.kind === 'fillet') validateFilletEdges(feature);
      validateSolidExtraFeature(feature);
    }
  }
}
