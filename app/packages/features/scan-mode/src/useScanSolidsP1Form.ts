import { useMemo, useState } from 'react';
import type { BasePlaneName, NodeId } from '@3da/core';
import type { ShellOpenFacesMode } from './scanShellSplit';
import type { ScanCarryKind } from './scanSolidTypes';
import type { ScanReliefZone } from './scanVariableOffset';

function useCarryMirrorPatternState() {
  const [mirrorPlaneId, setMirrorPlaneId] = useState('base:YZ');
  const [mirrorResult, setMirrorResult] = useState<'new-body' | 'join'>('new-body');
  const [patternMode, setPatternMode] = useState<'linear' | 'circular'>('linear');
  const [patternCount, setPatternCount] = useState(3);
  const [patternSpacingMm, setPatternSpacingMm] = useState(25);
  const [patternAngleDeg, setPatternAngleDeg] = useState(360);
  const [patternLinearDir, setPatternLinearDir] = useState<'X' | 'Y' | 'Z'>('X');
  const [patternAxisId, setPatternAxisId] = useState('base:Z');
  return useMemo(
    () => ({
      mirrorPlaneId,
      setMirrorPlaneId,
      mirrorResult,
      setMirrorResult,
      patternMode,
      setPatternMode,
      patternCount,
      setPatternCount,
      patternSpacingMm,
      setPatternSpacingMm,
      patternAngleDeg,
      setPatternAngleDeg,
      patternLinearDir,
      setPatternLinearDir,
      patternAxisId,
      setPatternAxisId,
    }),
    [
      mirrorPlaneId,
      mirrorResult,
      patternMode,
      patternCount,
      patternSpacingMm,
      patternAngleDeg,
      patternLinearDir,
      patternAxisId,
    ],
  );
}

export function useCarryFormState() {
  const [carryKind, setCarryKind] = useState<ScanCarryKind>('pipe');
  const [pathSketchId, setPathSketchId] = useState<NodeId | null>(null);
  const [sweepOp, setSweepOp] = useState<'new-body' | 'join' | 'cut'>('new-body');
  const [pipeOuterDiaMm, setPipeOuterDiaMm] = useState(16);
  const [pipeInnerDiaMm, setPipeInnerDiaMm] = useState(10);
  const [pipeTwistDeg, setPipeTwistDeg] = useState(0);
  const [pipeSegments, setPipeSegments] = useState(24);
  const [shellThicknessMm, setShellThicknessMm] = useState(2);
  const [shellDirection, setShellDirection] = useState<'inside' | 'outside'>('inside');
  const [shellOpenFaces, setShellOpenFaces] = useState<ShellOpenFacesMode>('both');
  const [splitPlane, setSplitPlane] = useState<BasePlaneName>('XY');
  const [splitOffsetMm, setSplitOffsetMm] = useState(9);
  const [splitKeep, setSplitKeep] = useState<'both' | 'a' | 'b'>('both');
  const mp = useCarryMirrorPatternState();
  return useMemo(
    () => ({
      carryKind,
      setCarryKind,
      pathSketchId,
      setPathSketchId,
      sweepOp,
      setSweepOp,
      pipeOuterDiaMm,
      setPipeOuterDiaMm,
      pipeInnerDiaMm,
      setPipeInnerDiaMm,
      pipeTwistDeg,
      setPipeTwistDeg,
      pipeSegments,
      setPipeSegments,
      shellThicknessMm,
      setShellThicknessMm,
      shellDirection,
      setShellDirection,
      shellOpenFaces,
      setShellOpenFaces,
      splitPlane,
      setSplitPlane,
      splitOffsetMm,
      setSplitOffsetMm,
      splitKeep,
      setSplitKeep,
      ...mp,
    }),
    [
      carryKind,
      pathSketchId,
      sweepOp,
      pipeOuterDiaMm,
      pipeInnerDiaMm,
      pipeTwistDeg,
      pipeSegments,
      shellThicknessMm,
      shellDirection,
      shellOpenFaces,
      splitPlane,
      splitOffsetMm,
      splitKeep,
      mp,
    ],
  );
}

export function useReliefFormState() {
  const [reliefBrushActive, setReliefBrushActive] = useState(false);
  const [reliefMode, setReliefMode] = useState<'gap' | 'thickness'>('gap');
  const [reliefRadiusMm, setReliefRadiusMm] = useState(8);
  const [reliefDeltaMm, setReliefDeltaMm] = useState(0.6);
  const [reliefUsePressure, setReliefUsePressure] = useState(true);
  const [reliefBaseOffsetMm, setReliefBaseOffsetMm] = useState(0.2);
  const [reliefBaseThicknessMm, setReliefBaseThicknessMm] = useState(2.0);
  const [reliefMinThicknessMm, setReliefMinThicknessMm] = useState(0.8);
  const [reliefSmoothIters, setReliefSmoothIters] = useState(4);
  const [reliefDirection, setReliefDirection] = useState<'outside' | 'inside' | 'both'>('outside');
  const [reliefZones, setReliefZones] = useState<readonly ScanReliefZone[]>([]);
  const [reliefPreviewEnabled, setReliefPreviewEnabled] = useState(true);
  return useMemo(
    () => ({
      reliefBrushActive,
      setReliefBrushActive,
      reliefMode,
      setReliefMode,
      reliefRadiusMm,
      setReliefRadiusMm,
      reliefDeltaMm,
      setReliefDeltaMm,
      reliefUsePressure,
      setReliefUsePressure,
      reliefBaseOffsetMm,
      setReliefBaseOffsetMm,
      reliefBaseThicknessMm,
      setReliefBaseThicknessMm,
      reliefMinThicknessMm,
      setReliefMinThicknessMm,
      reliefSmoothIters,
      setReliefSmoothIters,
      reliefDirection,
      setReliefDirection,
      reliefZones,
      setReliefZones,
      reliefPreviewEnabled,
      setReliefPreviewEnabled,
    }),
    [
      reliefBrushActive,
      reliefMode,
      reliefRadiusMm,
      reliefDeltaMm,
      reliefUsePressure,
      reliefBaseOffsetMm,
      reliefBaseThicknessMm,
      reliefMinThicknessMm,
      reliefSmoothIters,
      reliefDirection,
      reliefZones,
      reliefPreviewEnabled,
    ],
  );
}
