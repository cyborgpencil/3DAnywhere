import type {
  BridgeOperation,
  ExtrudeDirection,
  ExtrudeOperation,
  FeatureHostContext,
  HoleType,
  NodeId,
  RevolveOperation,
} from '@3da/core';
import type { ScanSessionBridge } from './scanSessionBridge';
import {
  buildMountingBossCommands,
  buildMountingHoleCommands,
  buildMountingSlotCommands,
  buildScanBridgeCommands,
  buildScanExtrudeCommands,
  buildScanLoftCommands,
  buildScanRevolveCommands,
} from './scanSolidCommands';
import type {
  ScanBuildKind,
  ScanClosedSketchChoice,
  ScanExactBridgePointChoice,
  ScanJoinKind,
  ScanMountReferenceChoice,
} from './scanSolidTypes';

export type SolidsApplyContext = {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly scanId: NodeId | null;
  readonly buildKind: ScanBuildKind;
  readonly joinKind: ScanJoinKind;
  readonly closedSketches: readonly ScanClosedSketchChoice[];
  readonly effectiveSketchId: NodeId | null;
  readonly mountRefObj: ScanMountReferenceChoice | null;
  readonly targetSolidId: NodeId | null;
  readonly extrudeDepthMm: number;
  readonly extrudeDir: ExtrudeDirection;
  readonly extrudeOp: ExtrudeOperation;
  readonly revolveAngleDeg: number;
  readonly revolveAxisKind: 'base-x' | 'base-y' | 'fitted-axis';
  readonly revolveOp: RevolveOperation;
  readonly holeDiaMm: number;
  readonly holeDepthMm: number;
  readonly holeThroughAll: boolean;
  readonly holeType: HoleType;
  readonly slotLengthMm: number;
  readonly slotWidthMm: number;
  readonly slotDepthMm: number;
  readonly slotAngleDeg: number;
  readonly bossOuterDiaMm: number;
  readonly bossPilotDiaMm: number;
  readonly bossHeightMm: number;
  readonly bossOp: ExtrudeOperation;
  readonly bridgeStartObj: ScanExactBridgePointChoice | null;
  readonly bridgeEndObj: ScanExactBridgePointChoice | null;
  readonly bridgeProfileKind: 'rect' | 'round' | 'sketch';
  readonly bridgeWidthMm: number;
  readonly bridgeThicknessMm: number;
  readonly bridgeDiameterMm: number;
  readonly bridgeCustomSketchId: NodeId | null;
  readonly bridgeOp: BridgeOperation;
  readonly loftSketchIds: readonly NodeId[];
  readonly loftRuled: boolean;
  readonly onExitToParts: () => void;
};

export type ApplyOutcome =
  { readonly ok: true; readonly status: string } | { readonly ok: false; readonly error: string };

function applyBuildMountAction(ctx: SolidsApplyContext): ApplyOutcome {
  if (!ctx.mountRefObj) return { ok: false, error: 'Fit a cylinder axis or plane first.' };
  const doc = ctx.host.document.getDocument();
  const nextId = ctx.host.document.nextId;
  const run = (
    res: {
      readonly commands: Parameters<typeof ctx.host.document.store.dispatchBatch>[1];
      readonly name: string;
    },
    status: string,
  ): ApplyOutcome => {
    ctx.host.document.store.dispatchBatch(res.name, res.commands);
    ctx.host.toast.show(`Created ${res.name}`);
    return { ok: true, status };
  };
  if (ctx.buildKind === 'hole') {
    const res = buildMountingHoleCommands(
      doc,
      {
        mountRef: ctx.mountRefObj,
        diameterMm: ctx.holeDiaMm,
        depthMm: ctx.holeDepthMm,
        throughAll: ctx.holeThroughAll,
        holeType: ctx.holeType,
        targetSolidId: ctx.targetSolidId,
        scanId: ctx.scanId,
      },
      nextId,
    );
    return run(res, `Added ${res.name} (Ø${String(ctx.holeDiaMm)} mm)`);
  }
  if (ctx.buildKind === 'slot') {
    const res = buildMountingSlotCommands(
      doc,
      {
        mountRef: ctx.mountRefObj,
        slotLengthMm: ctx.slotLengthMm,
        widthMm: ctx.slotWidthMm,
        depthMm: ctx.slotDepthMm,
        angleDeg: ctx.slotAngleDeg,
        targetSolidId: ctx.targetSolidId,
        scanId: ctx.scanId,
      },
      nextId,
    );
    return run(
      res,
      `Added ${res.name} (${String(ctx.slotLengthMm)}×${String(ctx.slotWidthMm)} mm)`,
    );
  }
  const res = buildMountingBossCommands(
    doc,
    {
      mountRef: ctx.mountRefObj,
      outerDiaMm: ctx.bossOuterDiaMm,
      pilotHoleDiaMm: ctx.bossPilotDiaMm,
      heightMm: ctx.bossHeightMm,
      operation: ctx.bossOp,
      targetSolidId: ctx.targetSolidId,
      scanId: ctx.scanId,
    },
    nextId,
  );
  return run(
    res,
    `Added ${res.name} (Ø${String(ctx.bossOuterDiaMm)} mm × ${String(ctx.bossHeightMm)} mm)`,
  );
}

export function applyBuildSolidAction(ctx: SolidsApplyContext): ApplyOutcome {
  const doc = ctx.host.document.getDocument();
  if (ctx.buildKind === 'extrude') {
    if (!ctx.effectiveSketchId) return { ok: false, error: 'Create or fit a closed sketch first.' };
    const res = buildScanExtrudeCommands(
      doc,
      {
        sketchId: ctx.effectiveSketchId,
        distanceMm: ctx.extrudeDepthMm,
        direction: ctx.extrudeDir,
        operation: ctx.extrudeOp,
        targetBodyId: ctx.targetSolidId,
        scanId: ctx.scanId,
      },
      ctx.host.document.nextId,
    );
    ctx.host.document.store.dispatchBatch(res.name, res.commands);
    ctx.host.toast.show(`Created ${res.name} in Parts Timeline`);
    return { ok: true, status: `Added ${res.name} (${String(ctx.extrudeDepthMm)} mm)` };
  }
  if (ctx.buildKind === 'revolve') {
    if (!ctx.effectiveSketchId) return { ok: false, error: 'Create or fit a closed sketch first.' };
    const res = buildScanRevolveCommands(
      doc,
      {
        sketchId: ctx.effectiveSketchId,
        angleDeg: ctx.revolveAngleDeg,
        axisKind: ctx.revolveAxisKind,
        fittedAxisId: ctx.mountRefObj?.kind === 'axis' ? ctx.mountRefObj.id : null,
        operation: ctx.revolveOp,
        targetBodyId: ctx.targetSolidId,
        scanId: ctx.scanId,
      },
      ctx.host.document.nextId,
    );
    ctx.host.document.store.dispatchBatch(res.name, res.commands);
    ctx.host.toast.show(`Created ${res.name} in Parts Timeline`);
    return { ok: true, status: `Added ${res.name} (${String(ctx.revolveAngleDeg)}°)` };
  }
  return applyBuildMountAction(ctx);
}

export function applyJoinSolidAction(ctx: SolidsApplyContext): ApplyOutcome {
  const doc = ctx.host.document.getDocument();
  if (ctx.joinKind === 'bridge') {
    if (
      !ctx.bridgeStartObj ||
      !ctx.bridgeEndObj ||
      ctx.bridgeStartObj.key === ctx.bridgeEndObj.key
    ) {
      return { ok: false, error: 'Pick two distinct exact sketch points (P1 and P2).' };
    }
    const profile =
      ctx.bridgeProfileKind === 'rect'
        ? {
            kind: 'rect' as const,
            widthMm: ctx.bridgeWidthMm,
            thicknessMm: ctx.bridgeThicknessMm,
          }
        : ctx.bridgeProfileKind === 'round'
          ? { kind: 'round' as const, diameterMm: ctx.bridgeDiameterMm }
          : {
              kind: 'sketch' as const,
              sketchId:
                ctx.bridgeCustomSketchId ??
                ctx.closedSketches[0]?.id ??
                ctx.bridgeStartObj.sketchId,
            };
    const res = buildScanBridgeCommands(
      doc,
      {
        start: { sketchId: ctx.bridgeStartObj.sketchId, pointId: ctx.bridgeStartObj.pointId },
        end: { sketchId: ctx.bridgeEndObj.sketchId, pointId: ctx.bridgeEndObj.pointId },
        profile,
        operation: ctx.bridgeOp,
        targetBodyId: ctx.targetSolidId,
        scanId: ctx.scanId,
      },
      ctx.host.document.nextId,
    );
    ctx.host.document.store.dispatchBatch(res.name, res.commands);
    ctx.host.toast.show(`Created ${res.name}`);
    return { ok: true, status: `Added exact-point ${res.name}` };
  }
  if (ctx.joinKind === 'loft') {
    const res = buildScanLoftCommands(
      doc,
      {
        profileSketchIds: ctx.loftSketchIds,
        ruled: ctx.loftRuled,
        targetBodyId: ctx.targetSolidId,
        scanId: ctx.scanId,
      },
      ctx.host.document.nextId,
    );
    if (!res) return { ok: false, error: 'Pick at least 2 distinct closed sketches for Loft.' };
    ctx.host.document.store.dispatchBatch(res.name, res.commands);
    ctx.host.toast.show(`Created ${res.name}`);
    return { ok: true, status: `Added ${res.name} (${String(ctx.loftSketchIds.length)} profiles)` };
  }
  ctx.onExitToParts();
  ctx.bridge.openPartsTool?.('fillet');
  return {
    ok: true,
    status: 'Opening Fillet/Chamfer in Parts mode (previous solid retained on radius failure).',
  };
}
