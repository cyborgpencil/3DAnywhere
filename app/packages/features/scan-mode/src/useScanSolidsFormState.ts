import { useState } from 'react';
import type {
  BridgeOperation,
  ExtrudeDirection,
  ExtrudeOperation,
  FilletMode,
  HoleType,
  NodeId,
  RevolveOperation,
} from '@3da/core';
import { HOLE_METRIC_CLEARANCE_MM } from './scanSolidCommands';
import type {
  ScanBuildKind,
  ScanClosedSketchChoice,
  ScanExactBridgePointChoice,
  ScanJoinKind,
  ScanMountReferenceChoice,
  ScanSolidTab,
  ScanSolidsChromeProps,
  ScanTargetSolidChoice,
} from './scanSolidTypes';

export function useBuildFormState() {
  const [buildKind, setBuildKind] = useState<ScanBuildKind>('extrude');
  const [sketchId, setSketchId] = useState<NodeId | null>(null);
  const [targetSolidId, setTargetSolidId] = useState<NodeId | null>(null);
  const [extrudeDepthMm, setExtrudeDepthMm] = useState(10);
  const [extrudeDir, setExtrudeDir] = useState<ExtrudeDirection>('positive');
  const [extrudeOp, setExtrudeOp] = useState<ExtrudeOperation>('new-body');
  const [revolveAngleDeg, setRevolveAngleDeg] = useState(360);
  const [revolveAxisKind, setRevolveAxisKind] = useState<'base-x' | 'base-y' | 'fitted-axis'>(
    'base-x',
  );
  const [revolveOp, setRevolveOp] = useState<RevolveOperation>('new-body');
  const [mountRefId, setMountRefId] = useState<NodeId | null>(null);
  const [holePreset, setHolePreset] = useState<'M3' | 'M4' | 'M5' | 'M6' | 'custom'>('M4');
  const [holeType, setHoleType] = useState<HoleType>('simple');
  const [holeDiaMm, setHoleDiaMm] = useState(HOLE_METRIC_CLEARANCE_MM.M4);
  const [holeDepthMm, setHoleDepthMm] = useState(12);
  const [holeThroughAll, setHoleThroughAll] = useState(true);
  const [slotLengthMm, setSlotLengthMm] = useState(10);
  const [slotWidthMm, setSlotWidthMm] = useState(4.3);
  const [slotDepthMm, setSlotDepthMm] = useState(8);
  const [slotAngleDeg, setSlotAngleDeg] = useState(0);
  const [bossOuterDiaMm, setBossOuterDiaMm] = useState(10);
  const [bossPilotDiaMm, setBossPilotDiaMm] = useState(3.2);
  const [bossHeightMm, setBossHeightMm] = useState(8);
  const [bossOp, setBossOp] = useState<ExtrudeOperation>('new-body');
  return {
    buildKind,
    setBuildKind,
    sketchId,
    setSketchId,
    targetSolidId,
    setTargetSolidId,
    extrudeDepthMm,
    setExtrudeDepthMm,
    extrudeDir,
    setExtrudeDir,
    extrudeOp,
    setExtrudeOp,
    revolveAngleDeg,
    setRevolveAngleDeg,
    revolveAxisKind,
    setRevolveAxisKind,
    revolveOp,
    setRevolveOp,
    mountRefId,
    setMountRefId,
    holePreset,
    setHolePreset,
    holeType,
    setHoleType,
    holeDiaMm,
    setHoleDiaMm,
    holeDepthMm,
    setHoleDepthMm,
    holeThroughAll,
    setHoleThroughAll,
    slotLengthMm,
    setSlotLengthMm,
    slotWidthMm,
    setSlotWidthMm,
    slotDepthMm,
    setSlotDepthMm,
    slotAngleDeg,
    setSlotAngleDeg,
    bossOuterDiaMm,
    setBossOuterDiaMm,
    bossPilotDiaMm,
    setBossPilotDiaMm,
    bossHeightMm,
    setBossHeightMm,
    bossOp,
    setBossOp,
  };
}

export function useJoinFormState() {
  const [joinKind, setJoinKind] = useState<ScanJoinKind>('bridge');
  const [bridgeStartKey, setBridgeStartKey] = useState<string | null>(null);
  const [bridgeEndKey, setBridgeEndKey] = useState<string | null>(null);
  const [bridgeProfileKind, setBridgeProfileKind] = useState<'rect' | 'round' | 'sketch'>('rect');
  const [bridgeWidthMm, setBridgeWidthMm] = useState(10);
  const [bridgeThicknessMm, setBridgeThicknessMm] = useState(6);
  const [bridgeDiameterMm, setBridgeDiameterMm] = useState(8);
  const [bridgeCustomSketchId, setBridgeCustomSketchId] = useState<NodeId | null>(null);
  const [bridgeOp, setBridgeOp] = useState<BridgeOperation>('new-body');
  const [loftSketchIds, setLoftSketchIds] = useState<readonly NodeId[]>([]);
  const [loftRuled, setLoftRuled] = useState(false);
  const [filletMode, setFilletMode] = useState<FilletMode>('fillet');
  const [filletRadiusMm, setFilletRadiusMm] = useState(1.0);
  return {
    joinKind,
    setJoinKind,
    bridgeStartKey,
    setBridgeStartKey,
    bridgeEndKey,
    setBridgeEndKey,
    bridgeProfileKind,
    setBridgeProfileKind,
    bridgeWidthMm,
    setBridgeWidthMm,
    bridgeThicknessMm,
    setBridgeThicknessMm,
    bridgeDiameterMm,
    setBridgeDiameterMm,
    bridgeCustomSketchId,
    setBridgeCustomSketchId,
    bridgeOp,
    setBridgeOp,
    loftSketchIds,
    setLoftSketchIds,
    loftRuled,
    setLoftRuled,
    filletMode,
    setFilletMode,
    filletRadiusMm,
    setFilletRadiusMm,
  };
}

function buildBuildSectionProps(
  b: ReturnType<typeof useBuildFormState>,
  effectiveSketchId: NodeId | null,
  effectiveMountRefId: NodeId | null,
) {
  return {
    buildKind: b.buildKind,
    sketchId: effectiveSketchId,
    targetSolidId: b.targetSolidId,
    extrudeDepthMm: b.extrudeDepthMm,
    extrudeDir: b.extrudeDir,
    extrudeOp: b.extrudeOp,
    revolveAngleDeg: b.revolveAngleDeg,
    revolveAxisKind: b.revolveAxisKind,
    revolveOp: b.revolveOp,
    mountRefId: effectiveMountRefId,
    holePreset: b.holePreset,
    holeType: b.holeType,
    holeDiaMm: b.holeDiaMm,
    holeDepthMm: b.holeDepthMm,
    holeThroughAll: b.holeThroughAll,
    slotLengthMm: b.slotLengthMm,
    slotWidthMm: b.slotWidthMm,
    slotDepthMm: b.slotDepthMm,
    slotAngleDeg: b.slotAngleDeg,
    bossOuterDiaMm: b.bossOuterDiaMm,
    bossPilotDiaMm: b.bossPilotDiaMm,
    bossHeightMm: b.bossHeightMm,
    bossOp: b.bossOp,
    onChangeBuildKind: b.setBuildKind,
    onChangeSketchId: b.setSketchId,
    onChangeTargetSolidId: b.setTargetSolidId,
    onChangeExtrudeDepth: b.setExtrudeDepthMm,
    onChangeExtrudeDir: b.setExtrudeDir,
    onChangeExtrudeOp: b.setExtrudeOp,
    onChangeRevolveAngle: b.setRevolveAngleDeg,
    onChangeRevolveAxisKind: b.setRevolveAxisKind,
    onChangeRevolveOp: b.setRevolveOp,
    onChangeMountRefId: b.setMountRefId,
    onChangeHolePreset: (p: 'M3' | 'M4' | 'M5' | 'M6' | 'custom') => {
      b.setHolePreset(p);
      if (p !== 'custom') b.setHoleDiaMm(HOLE_METRIC_CLEARANCE_MM[p]);
    },
    onChangeHoleType: b.setHoleType,
    onChangeHoleDia: (v: number) => {
      b.setHolePreset('custom');
      b.setHoleDiaMm(v);
    },
    onChangeHoleDepth: b.setHoleDepthMm,
    onChangeHoleThroughAll: b.setHoleThroughAll,
    onChangeSlotLength: b.setSlotLengthMm,
    onChangeSlotWidth: b.setSlotWidthMm,
    onChangeSlotDepth: b.setSlotDepthMm,
    onChangeSlotAngle: b.setSlotAngleDeg,
    onChangeBossOuterDia: b.setBossOuterDiaMm,
    onChangeBossPilotDia: b.setBossPilotDiaMm,
    onChangeBossHeight: b.setBossHeightMm,
    onChangeBossOp: b.setBossOp,
  };
}

function buildJoinSectionProps(j: ReturnType<typeof useJoinFormState>) {
  return {
    joinKind: j.joinKind,
    bridgeStartKey: j.bridgeStartKey,
    bridgeEndKey: j.bridgeEndKey,
    bridgeProfileKind: j.bridgeProfileKind,
    bridgeWidthMm: j.bridgeWidthMm,
    bridgeThicknessMm: j.bridgeThicknessMm,
    bridgeDiameterMm: j.bridgeDiameterMm,
    bridgeCustomSketchId: j.bridgeCustomSketchId,
    bridgeOp: j.bridgeOp,
    loftSketchIds: j.loftSketchIds,
    loftRuled: j.loftRuled,
    filletMode: j.filletMode,
    filletRadiusMm: j.filletRadiusMm,
    onChangeJoinKind: j.setJoinKind,
    onChangeBridgeStart: j.setBridgeStartKey,
    onChangeBridgeEnd: j.setBridgeEndKey,
    onChangeBridgeProfileKind: j.setBridgeProfileKind,
    onChangeBridgeWidth: j.setBridgeWidthMm,
    onChangeBridgeThickness: j.setBridgeThicknessMm,
    onChangeBridgeDiameter: j.setBridgeDiameterMm,
    onChangeBridgeCustomSketch: j.setBridgeCustomSketchId,
    onChangeBridgeOp: j.setBridgeOp,
    onToggleLoftSketch: (id: NodeId) => {
      j.setLoftSketchIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    },
    onChangeLoftRuled: j.setLoftRuled,
    onChangeFilletMode: j.setFilletMode,
    onChangeFilletRadius: j.setFilletRadiusMm,
  };
}

export function buildSolidsProps(args: {
  readonly tab: ScanSolidTab;
  readonly setTab: (t: ScanSolidTab) => void;
  readonly b: ReturnType<typeof useBuildFormState>;
  readonly j: ReturnType<typeof useJoinFormState>;
  readonly closedSketches: readonly ScanClosedSketchChoice[];
  readonly mountRefs: readonly ScanMountReferenceChoice[];
  readonly bridgePoints: readonly ScanExactBridgePointChoice[];
  readonly solidTargets: readonly ScanTargetSolidChoice[];
  readonly effectiveSketchId: NodeId | null;
  readonly effectiveMountRefId: NodeId | null;
  readonly lastStatus: string | null;
  readonly lastError: string | null;
  readonly busy: boolean;
  readonly onApply: () => void;
  readonly onOpenInParts: ScanSolidsChromeProps['onOpenInParts'];
  readonly onClose: () => void;
}): ScanSolidsChromeProps {
  return {
    tab: args.tab,
    closedSketches: args.closedSketches,
    mountRefs: args.mountRefs,
    bridgePoints: args.bridgePoints,
    solidTargets: args.solidTargets,
    lastStatus: args.lastStatus,
    lastError: args.lastError,
    busy: args.busy,
    onChangeTab: args.setTab,
    onApply: args.onApply,
    onOpenInParts: args.onOpenInParts,
    onClose: args.onClose,
    ...buildBuildSectionProps(args.b, args.effectiveSketchId, args.effectiveMountRefId),
    ...buildJoinSectionProps(args.j),
  };
}
