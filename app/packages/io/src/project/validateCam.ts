import type { CamMaterialRecord, CamOperation, CamStockSetup, CamTool } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

const POST_SET = new Set([
  'carvera-air',
  'grbl',
  'smoothie',
  'linuxcnc',
  'xtool-d1-pro',
  'xtool-d1-pro-ext',
  'diode-laser-grbl',
]);
const TOOL_KINDS = new Set([
  'flat',
  'ball',
  'bull',
  'vbit',
  'engrave',
  'drill',
  'chamfer',
  'tapered',
  'thread',
]);
const WCS_ORIGINS = new Set([
  'stock-top-center',
  'stock-top-front-left',
  'stock-top-front-right',
  'stock-top-back-left',
  'stock-top-back-right',
  'stock-bottom-center',
  'stock-bottom-front-left',
  'stock-bottom-front-right',
  'stock-bottom-back-left',
  'stock-bottom-back-right',
  'part-origin',
  'smw-anchor-1',
  'smw-anchor-2',
]);
const WCS_CODES = new Set(['G54', 'G55', 'G56', 'G57', 'G58', 'G59', 'G59.1', 'G59.2', 'G59.3']);
const OP_KINDS = new Set([
  'parallel-finishing',
  'waterline-finishing',
  'scallop-finishing',
  'pencil-finishing',
  'steep-shallow-finishing',
  'flowline-finishing',
  'pocket-roughing',
  'drilling',
  'contour-3d',
  '3d-relief',
  'facing',
  'contour-2d',
  'pocket-2d',
  'adaptive-2d',
  'rest-2d',
  'chamfer-2d',
  'engrave',
  'v-carve',
  'pcb-isolation',
  'rotary-indexed',
  'rotary-wrap',
  'probe-macro',
  'laser-vector',
  'laser-image',
  'thread-mill',
  'custom-gcode',
]);
const MATERIAL_CATS = new Set(['wood', 'plastic', 'aluminum', 'steel']);
const FIXTURE_PRESETS = new Set(['none', 'smw-plate', 'hobby-mod-vise', 'smw-and-vise']);
const PLATE_GRID_KINDS = new Set(['inch-quarter-20', 'metric-m6']);
const CONTOUR_SIDES = new Set(['inside', 'outside', 'on']);
const POCKET_STRATEGIES = new Set(['offset-in', 'offset-out', 'raster']);
const DRILL_CYCLES = new Set(['G81', 'G82', 'G83', 'G73']);

function fail(message: string): never {
  throw new ImportSafetyError('corrupt', message);
}

function posNum(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
    fail(`CAM ${label} must be a positive number.`);
  }
  return v;
}

function nonNegNum(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
    fail(`CAM ${label} must be a non-negative number.`);
  }
  return v;
}

function validateSetup(raw: unknown): void {
  if (!raw || typeof raw !== 'object') fail('CAM setup must be an object.');
  const s = raw as Partial<CamStockSetup>;
  if (s.mode !== 'bbox-margin' && s.mode !== 'fixed') fail('Invalid CAM stock mode.');
  nonNegNum(s.marginXyMm, 'marginXyMm');
  nonNegNum(s.marginZTopMm, 'marginZTopMm');
  nonNegNum(s.marginZBottomMm, 'marginZBottomMm');
  if (!WCS_ORIGINS.has(String(s.wcsOrigin))) fail('Invalid CAM wcsOrigin.');
  if (!WCS_CODES.has(String(s.wcsCode))) fail('Invalid CAM wcsCode.');
  if (!POST_SET.has(String(s.machine))) fail('Invalid CAM machine post flavor.');
  posNum(s.safeZMm, 'safeZMm');
  const stockShape: unknown = s.stockShape;
  if (stockShape !== undefined && stockShape !== 'box' && stockShape !== 'cylinder') {
    fail('Invalid CAM stockShape.');
  }
  if (s.cylinderDiameterMm !== undefined) posNum(s.cylinderDiameterMm, 'cylinderDiameterMm');
  if (s.cylinderLengthMm !== undefined) posNum(s.cylinderLengthMm, 'cylinderLengthMm');
  if (s.chuckKeepOutMm !== undefined) nonNegNum(s.chuckKeepOutMm, 'chuckKeepOutMm');
  if (s.tailstockKeepOutMm !== undefined) nonNegNum(s.tailstockKeepOutMm, 'tailstockKeepOutMm');
}

function validateTool(raw: unknown): void {
  if (!raw || typeof raw !== 'object') fail('CAM tool must be an object.');
  const t = raw as Partial<CamTool>;
  if (typeof t.id !== 'string' || !t.id) fail('CAM tool is missing id.');
  if (typeof t.name !== 'string' || !t.name) fail('CAM tool is missing name.');
  if (!TOOL_KINDS.has(String(t.kind))) fail('Invalid CAM tool kind.');
  posNum(t.toolNumber, 'toolNumber');
  posNum(t.diameterMm, 'diameterMm');
  posNum(t.fluteLengthMm, 'fluteLengthMm');
  posNum(t.spindleRpm, 'spindleRpm');
  posNum(t.feedMmMin, 'feedMmMin');
  posNum(t.plungeMmMin, 'plungeMmMin');
  if (t.enabled !== undefined && typeof t.enabled !== 'boolean')
    fail('Invalid CAM tool enabled flag.');
  if (t.taperAngleDeg !== undefined) nonNegNum(t.taperAngleDeg, 'taperAngleDeg');
  if (t.holder !== undefined) {
    const holder = t.holder as Record<string, unknown> | null;
    if (!holder || typeof holder !== 'object') fail('Invalid CAM tool holder.');
    if (holder.gaugeLengthMm !== undefined) nonNegNum(holder.gaugeLengthMm, 'gaugeLengthMm');
    if (holder.colletMm !== undefined) posNum(holder.colletMm, 'colletMm');
  }
}

function validateOperation(raw: unknown): void {
  if (!raw || typeof raw !== 'object') fail('CAM operation must be an object.');
  const op = raw as Partial<CamOperation>;
  if (typeof op.id !== 'string' || !op.id) fail('CAM operation is missing id.');
  if (!OP_KINDS.has(String(op.kind))) fail('Invalid CAM operation kind.');
  if (typeof op.toolId !== 'string' || !op.toolId) fail('CAM operation is missing toolId.');
  if (!Array.isArray(op.targetBodyIds)) fail('CAM operation targetBodyIds must be an array.');
  posNum(op.stepoverMm, 'stepoverMm');
  posNum(op.stepdownMm, 'stepdownMm');
  nonNegNum(op.stockToLeaveMm, 'stockToLeaveMm');
  if (op.side !== undefined && !CONTOUR_SIDES.has(op.side)) {
    fail('Invalid CAM operation side.');
  }
  if (op.pocketStrategy !== undefined && !POCKET_STRATEGIES.has(op.pocketStrategy)) {
    fail('Invalid CAM operation pocketStrategy.');
  }
  if (op.drillCycle !== undefined && !DRILL_CYCLES.has(op.drillCycle)) {
    fail('Invalid CAM operation drillCycle.');
  }
  if (op.optimalLoadPct !== undefined) posNum(op.optimalLoadPct, 'optimalLoadPct');
  if (op.restPriorToolDiaMm !== undefined) posNum(op.restPriorToolDiaMm, 'restPriorToolDiaMm');
  if (op.chamferWidthMm !== undefined) posNum(op.chamferWidthMm, 'chamferWidthMm');
  if (op.chamferBottomClearanceMm !== undefined)
    nonNegNum(op.chamferBottomClearanceMm, 'chamferBottomClearanceMm');
  if (op.reliefMaxDepthMm !== undefined) posNum(op.reliefMaxDepthMm, 'reliefMaxDepthMm');
  const roughStrategy: unknown = op.roughingStrategy;
  if (roughStrategy !== undefined && roughStrategy !== 'raster' && roughStrategy !== 'z-level') {
    fail('Invalid CAM operation roughingStrategy.');
  }
  if (op.steepShallowDeg !== undefined) nonNegNum(op.steepShallowDeg, 'steepShallowDeg');
  if (op.scallopCuspMm !== undefined) posNum(op.scallopCuspMm, 'scallopCuspMm');
  const threadKind: unknown = op.threadKind;
  if (threadKind !== undefined && threadKind !== 'internal' && threadKind !== 'external') {
    fail('Invalid CAM operation threadKind.');
  }
  if (op.threadMajorDiaMm !== undefined) posNum(op.threadMajorDiaMm, 'threadMajorDiaMm');
  if (op.threadPitchMm !== undefined) posNum(op.threadPitchMm, 'threadPitchMm');
  if (op.threadDepthMm !== undefined) posNum(op.threadDepthMm, 'threadDepthMm');
  if (op.threadPasses !== undefined) posNum(op.threadPasses, 'threadPasses');
  if (
    op.threadEndZMm !== undefined &&
    (typeof op.threadEndZMm !== 'number' || !Number.isFinite(op.threadEndZMm))
  ) {
    fail('CAM threadEndZMm must be a finite number.');
  }
  if (
    op.threadCenterXMm !== undefined &&
    (typeof op.threadCenterXMm !== 'number' || !Number.isFinite(op.threadCenterXMm))
  ) {
    fail('CAM threadCenterXMm must be a finite number.');
  }
  if (
    op.threadCenterYMm !== undefined &&
    (typeof op.threadCenterYMm !== 'number' || !Number.isFinite(op.threadCenterYMm))
  ) {
    fail('CAM threadCenterYMm must be a finite number.');
  }
  const flowDir: unknown = op.flowlineDirection;
  if (flowDir !== undefined && flowDir !== 'along' && flowDir !== 'across') {
    fail('Invalid CAM operation flowlineDirection.');
  }
  if (op.flowlineFaceIds !== undefined) {
    if (
      !Array.isArray(op.flowlineFaceIds) ||
      op.flowlineFaceIds.some((id) => typeof id !== 'number' || !Number.isInteger(id) || id < 0)
    ) {
      fail('CAM operation flowlineFaceIds must be non-negative integers.');
    }
  }
  const rotaryMode: unknown = op.rotaryMode;
  if (rotaryMode !== undefined && rotaryMode !== '3plus1' && rotaryMode !== 'wrap-g93') {
    fail('Invalid CAM operation rotaryMode.');
  }
}

function validateOptionalVec3(raw: unknown, label: string): void {
  if (raw === undefined) return;
  if (!raw || typeof raw !== 'object') fail(`CAM ${label} must be an object.`);
  const v = raw as Record<string, unknown>;
  for (const axis of ['x', 'y', 'z'] as const) {
    if (typeof v[axis] !== 'number' || !Number.isFinite(v[axis])) {
      fail(`CAM ${label}.${axis} must be a finite number.`);
    }
  }
}

function validateSetupRecordExtras(rec: Record<string, unknown>): void {
  if (rec.operations !== undefined) {
    if (!Array.isArray(rec.operations)) fail('CAM setup record operations must be an array.');
    for (const op of rec.operations) validateOperation(op);
  }
  for (const key of ['clamps', 'notes', 'updatedAtIso'] as const) {
    if (rec[key] !== undefined && typeof rec[key] !== 'string') {
      fail(`CAM setup record ${key} must be a string.`);
    }
  }
  for (const key of ['showPlateGrid', 'builtIn', 'autoPreserved'] as const) {
    if (rec[key] !== undefined && typeof rec[key] !== 'boolean') {
      fail(`CAM setup record ${key} must be a boolean.`);
    }
  }
  if (
    rec.plateGridKind !== undefined &&
    (typeof rec.plateGridKind !== 'string' || !PLATE_GRID_KINDS.has(rec.plateGridKind))
  ) {
    fail('Invalid CAM plateGridKind.');
  }
  validateOptionalVec3(rec.workOffsetMm, 'workOffsetMm');
}

function validateSetupRecord(raw: unknown): void {
  if (!raw || typeof raw !== 'object') fail('CAM setup record must be an object.');
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== 'string' || !rec.id) fail('CAM setup record is missing id.');
  if (typeof rec.name !== 'string' || !rec.name) fail('CAM setup record is missing name.');
  validateSetup(rec.setup);
  if (!Array.isArray(rec.operationIds)) fail('CAM setup record operationIds must be an array.');
  if (
    rec.fixturePreset !== undefined &&
    (typeof rec.fixturePreset !== 'string' || !FIXTURE_PRESETS.has(rec.fixturePreset))
  ) {
    fail('Invalid CAM fixture preset.');
  }
  if (rec.flipAxis !== undefined && rec.flipAxis !== 'x' && rec.flipAxis !== 'y') {
    fail('Invalid CAM flip axis.');
  }
  validateSetupRecordExtras(rec);
}

function validateMaterialRecord(raw: unknown): void {
  if (!raw || typeof raw !== 'object') fail('CAM material must be an object.');
  const mat = raw as Partial<CamMaterialRecord>;
  if (typeof mat.id !== 'string' || !mat.id) fail('CAM material is missing id.');
  if (typeof mat.name !== 'string' || !mat.name) fail('CAM material is missing name.');
  if (!MATERIAL_CATS.has(String(mat.category))) fail('Invalid CAM material category.');
  if (typeof mat.hardnessClass !== 'string' || !mat.hardnessClass) {
    fail('CAM material is missing hardnessClass.');
  }
}

/** Validates optional `ProjectDocument.cam` payload in schema 8+ archives. */
export function validateCamProjectData(cam: unknown): void {
  if (cam === undefined) return;
  if (!cam || typeof cam !== 'object') fail('CAM section must be an object.');
  const data = cam as {
    setup?: unknown;
    tools?: unknown;
    operations?: unknown;
    setups?: unknown;
    materials?: unknown;
    machineProfileId?: unknown;
  };
  validateSetup(data.setup);
  if (!Array.isArray(data.tools)) fail('CAM tools must be an array.');
  for (const tool of data.tools) validateTool(tool);
  if (!Array.isArray(data.operations)) fail('CAM operations must be an array.');
  for (const op of data.operations) validateOperation(op);
  if (data.setups !== undefined) {
    if (!Array.isArray(data.setups)) fail('CAM setups must be an array.');
    for (const s of data.setups) validateSetupRecord(s);
  }
  if (data.materials !== undefined) {
    if (!Array.isArray(data.materials)) fail('CAM materials must be an array.');
    for (const m of data.materials) validateMaterialRecord(m);
  }
  if (
    data.machineProfileId !== undefined &&
    (typeof data.machineProfileId !== 'string' || !POST_SET.has(data.machineProfileId))
  ) {
    fail('Invalid CAM machineProfileId.');
  }
}
