import type { CamOperation, CamStockSetup, CamTool } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

const POST_SET = new Set(['carvera-air', 'grbl', 'linuxcnc']);
const TOOL_KINDS = new Set(['flat', 'ball', 'vbit', 'drill']);
const WCS_ORIGINS = new Set(['stock-top-center', 'stock-top-front-left', 'part-origin']);
const WCS_CODES = new Set(['G54', 'G55', 'G56']);
const OP_KINDS = new Set([
  'parallel-finishing',
  'waterline-finishing',
  'pocket-roughing',
  'drilling',
  'contour-3d',
]);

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
}

/** Validates optional `ProjectDocument.cam` payload in schema 8 archives. */
export function validateCamProjectData(cam: unknown): void {
  if (cam === undefined) return;
  if (!cam || typeof cam !== 'object') fail('CAM section must be an object.');
  const data = cam as { setup?: unknown; tools?: unknown; operations?: unknown };
  validateSetup(data.setup);
  if (!Array.isArray(data.tools)) fail('CAM tools must be an array.');
  for (const tool of data.tools) validateTool(tool);
  if (!Array.isArray(data.operations)) fail('CAM operations must be an array.');
  for (const op of data.operations) validateOperation(op);
}
