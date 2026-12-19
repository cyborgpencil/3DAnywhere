import {
  resolveCncLayerTool,
  type CamStockBox,
  type CamTool,
  type CncExportSettings,
  type CncLayerOperation,
} from '@3da/core';
import type { Cam2dLoopsResult } from '../../../features/cam-mode/src/cam25dLoops';
import type { Cam25dInput, Cam25dKind } from '../../../features/cam-mode/src/cam25dOps';

function mapCncOpKind(op: CncLayerOperation['operation']): Cam25dKind | null {
  if (op === 'profile-outside' || op === 'profile-inside') return 'contour-2d';
  if (op === 'pocket') return 'pocket-2d';
  if (op === 'engrave') return 'engrave';
  return null;
}

function toCamToolFromCnc(settings: CncExportSettings, layerOp: CncLayerOperation): CamTool {
  const spec = resolveCncLayerTool(layerOp);
  const diameterMm = Math.max(0.2, spec.diameterMm || 0.2);
  const kind: CamTool['kind'] =
    spec.kind === 'v-bit' ? 'vbit' : spec.kind === 'flat-end-mill' ? 'flat' : spec.kind;
  return {
    id: `svg-${spec.id}`,
    name: spec.label,
    kind,
    toolNumber: spec.number,
    diameterMm,
    fluteLengthMm: 12,
    tipAngleDeg: kind === 'tapered' ? undefined : spec.angleDeg,
    taperAngleDeg: kind === 'tapered' ? spec.angleDeg : undefined,
    tipDiameterMm: spec.tipDiameterMm,
    cornerRadiusMm: spec.cornerRadiusMm,
    flutes: spec.flutes ?? (kind === 'vbit' ? 1 : 2),
    spindleRpm: Math.min(13_000, Math.max(1_000, Math.round(settings.spindleRpm))),
    feedMmMin: Math.max(50, Math.round(settings.feedMmPerMin)),
    plungeMmMin: Math.max(30, Math.round(settings.plungeMmPerMin)),
  };
}

/** Converts an SVG Mode CNC layer operation + extracted 2D loops into unified CAM 2.5D input. */
export function buildCam25dInputFromSvgCncLayer(args: {
  readonly settings: CncExportSettings;
  readonly layerOp: CncLayerOperation;
  readonly loops: Cam2dLoopsResult;
  readonly stock: CamStockBox;
}): Cam25dInput | null {
  const kind = mapCncOpKind(args.layerOp.operation);
  if (!kind) return null;
  const tool = toCamToolFromCnc(args.settings, args.layerOp);
  const stepoverPct = Math.max(10, Math.min(90, args.settings.stepoverPercent));
  const stepoverMm = Number(Math.max(0.2, (tool.diameterMm * stepoverPct) / 100).toFixed(3));
  return {
    kind,
    loops: args.loops,
    stock: args.stock,
    tool,
    cutDepthMm: Math.max(0.1, args.layerOp.depthMm),
    startZMm: args.stock.max.z,
    stepdownMm: Math.max(0.1, args.settings.stepDownMm),
    stepoverMm,
    side:
      args.layerOp.operation === 'profile-inside'
        ? 'inside'
        : args.layerOp.operation === 'profile-outside'
          ? 'outside'
          : 'on',
    climb: args.settings.climb,
    tabsEnabled: args.settings.tabsEnabled,
    tabCount: args.settings.tabCount,
    tabWidthMm: args.settings.tabWidthMm,
    tabHeightMm: args.settings.tabHeightMm,
    pocketStrategy: 'offset-in',
  };
}
