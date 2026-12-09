import type { Vec3Mm } from '@3da/core';
import { CAM_IR_MOVE, type CamToolpathIR, type CamToolpathIrBuilder } from './toolpathIr';

export type CamLinkTier = 'stay-down' | 'retract' | 'clearance';

export type CamLinkConfig = {
  readonly clearanceZMm: number;
  readonly retractZMm: number;
  readonly feedZMm: number;
  readonly stayDownThresholdMm: number;
  readonly safeRapidOverPartZMm?: number | undefined;
};

export type CamRapidSafetyIssue = {
  readonly moveIndex: number;
  readonly zMm: number;
  readonly requiredZMm: number;
};

/** Chooses stay-down, intermediate retract, or full clearance tier between two points. */
export function classifyLinkMove(from: Vec3Mm, to: Vec3Mm, config: CamLinkConfig): CamLinkTier {
  const xyDist = Math.hypot(to.x - from.x, to.y - from.y);
  const sameCutPlane = Math.abs(from.z - to.z) <= 1e-4 && to.z <= config.feedZMm + 1e-4;
  if (sameCutPlane && xyDist <= config.stayDownThresholdMm) {
    return 'stay-down';
  }
  if (xyDist <= config.stayDownThresholdMm * 3 && config.retractZMm <= config.clearanceZMm) {
    return 'retract';
  }
  return 'clearance';
}

/** Appends linked rapid/retract/stay-down transition moves from `from` to `to` into the IR builder. */
export function appendLinkedTransition(
  builder: CamToolpathIrBuilder,
  from: Vec3Mm,
  to: Vec3Mm,
  config: CamLinkConfig,
  feedMmMin: number,
  plungeMmMin: number,
): CamLinkTier {
  const tier = classifyLinkMove(from, to, config);
  if (tier === 'stay-down') {
    builder.appendFeed(to, feedMmMin);
    return tier;
  }

  const minSafe = config.safeRapidOverPartZMm ?? config.retractZMm;
  const linkZ =
    tier === 'clearance'
      ? Math.max(config.clearanceZMm, minSafe)
      : Math.max(config.retractZMm, minSafe);

  if (from.z < linkZ - 1e-4) {
    builder.appendRapid({ x: from.x, y: from.y, z: linkZ });
  }
  if (Math.hypot(to.x - from.x, to.y - from.y) > 1e-4) {
    builder.appendRapid({ x: to.x, y: to.y, z: linkZ });
  }
  const plungeStartZ = Math.max(to.z, Math.min(linkZ, config.feedZMm));
  if (plungeStartZ < linkZ - 1e-4) {
    builder.appendRapid({ x: to.x, y: to.y, z: plungeStartZ });
  }
  if (to.z < plungeStartZ - 1e-4) {
    builder.appendPlunge(to, plungeMmMin);
  }
  return tier;
}

/** Checks that lateral rapid moves stay at or above `safeZMm`. */
export function validateRapidClearance(
  ir: CamToolpathIR,
  safeZMm: number,
): readonly CamRapidSafetyIssue[] {
  const issues: CamRapidSafetyIssue[] = [];
  let cur: Vec3Mm = { ...ir.startXyz };
  for (let idx = 0; idx < ir.moveCount; idx += 1) {
    const kind = ir.moveKinds[idx];
    const end: Vec3Mm = {
      x: ir.endXyz[idx * 3] ?? cur.x,
      y: ir.endXyz[idx * 3 + 1] ?? cur.y,
      z: ir.endXyz[idx * 3 + 2] ?? cur.z,
    };
    const isLateral = Math.hypot(end.x - cur.x, end.y - cur.y) > 1e-4;
    if (kind === CAM_IR_MOVE.RAPID && isLateral && Math.min(cur.z, end.z) < safeZMm - 1e-3) {
      issues.push({
        moveIndex: idx,
        zMm: Math.min(cur.z, end.z),
        requiredZMm: safeZMm,
      });
    }
    cur = end;
  }
  return issues;
}
