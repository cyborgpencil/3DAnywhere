import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { FeatureHostContext, NodeId, Vec3Mm } from '@3da/core';
import {
  buildCircularPatternMeshes,
  buildLinearPatternMeshes,
  collectMirrorPlaneChoices,
  collectPatternAxisChoices,
} from './scanMirrorPattern';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import { applyCarryTool, getActiveScanMesh, type P1ApplyOutcome } from './scanSolidsCarryApply';
import type {
  ScanCarryKind,
  ScanPartsHandoffTool,
  ScanSolidTab,
  ScanSolidsP1ChromeSlice,
} from './scanSolidTypes';
import { collectScanPathChoices } from './scanSweepPipe';
import { applyVariableOffsetRelief } from './scanVariableOffset';
import { useCarryFormState, useReliefFormState } from './useScanSolidsP1Form';

function mapCarryToPartsTool(
  carryKind: ScanCarryKind,
  patternMode: 'linear' | 'circular',
): ScanPartsHandoffTool {
  if (carryKind === 'sweep' || carryKind === 'pipe') return 'sweep';
  if (carryKind === 'shell') return 'shell';
  if (carryKind === 'split') return 'split';
  if (carryKind === 'mirror') return 'mirror-body';
  return patternMode === 'circular' ? 'circular-pattern' : 'pattern';
}

function useReliefOverlaySync(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  tab: ScanSolidTab,
  r: ReturnType<typeof useReliefFormState>,
  activeMesh: ReturnType<typeof getActiveScanMesh>,
  reliefResult: ReturnType<typeof applyVariableOffsetRelief> | null,
): void {
  const lastPublishedRef = useRef<{ scanId: string; result: unknown } | null>(null);
  useEffect(() => {
    if (
      !s.active ||
      s.activeTool !== 'solids' ||
      tab !== 'relief' ||
      !r.reliefPreviewEnabled ||
      !reliefResult ||
      !s.activeScan ||
      !activeMesh
    ) {
      if (lastPublishedRef.current !== null) {
        lastPublishedRef.current = null;
        bridge.setPreviewOverlay(null);
      }
      return;
    }
    const scanId = s.activeScan.id;
    if (
      lastPublishedRef.current?.scanId === scanId &&
      lastPublishedRef.current.result === reliefResult
    ) {
      return;
    }
    const vCount = Math.floor(activeMesh.positions.length / 3);
    const colSlice =
      reliefResult.vertexColors.length >= vCount * 3
        ? reliefResult.vertexColors.slice(0, vCount * 3)
        : null;
    if (!colSlice) return;
    lastPublishedRef.current = { scanId, result: reliefResult };
    bridge.setPreviewOverlay({
      scanId,
      heatmapMesh: {
        positions: activeMesh.positions,
        indices: activeMesh.indices,
        normals: activeMesh.normals,
        vertexColors: colSlice,
      },
    });
  }, [
    activeMesh,
    bridge,
    r.reliefPreviewEnabled,
    reliefResult,
    s.active,
    s.activeScan,
    s.activeTool,
    tab,
  ]);
}

function buildCarrySlice(
  c: ReturnType<typeof useCarryFormState>,
  pathChoices: ReturnType<typeof collectScanPathChoices>,
  planeChoices: ReturnType<typeof collectMirrorPlaneChoices>,
  axisChoices: ReturnType<typeof collectPatternAxisChoices>,
) {
  return {
    carryKind: c.carryKind,
    onChangeCarryKind: c.setCarryKind,
    pathChoices: pathChoices.map((p) => ({
      id: p.id,
      name: p.name,
      is3D: p.is3D,
      pointCount: p.pointCount,
    })),
    pathSketchId: c.pathSketchId ?? pathChoices[0]?.id ?? null,
    onChangePathSketchId: c.setPathSketchId,
    sweepOp: c.sweepOp,
    onChangeSweepOp: c.setSweepOp,
    pipeOuterDiaMm: c.pipeOuterDiaMm,
    onChangePipeOuterDia: c.setPipeOuterDiaMm,
    pipeInnerDiaMm: c.pipeInnerDiaMm,
    onChangePipeInnerDia: c.setPipeInnerDiaMm,
    pipeTwistDeg: c.pipeTwistDeg,
    onChangePipeTwist: c.setPipeTwistDeg,
    pipeSegments: c.pipeSegments,
    onChangePipeSegments: c.setPipeSegments,
    shellThicknessMm: c.shellThicknessMm,
    onChangeShellThickness: c.setShellThicknessMm,
    shellDirection: c.shellDirection,
    onChangeShellDirection: c.setShellDirection,
    shellOpenFaces: c.shellOpenFaces,
    onChangeShellOpenFaces: c.setShellOpenFaces,
    splitPlane: c.splitPlane,
    onChangeSplitPlane: c.setSplitPlane,
    splitOffsetMm: c.splitOffsetMm,
    onChangeSplitOffset: c.setSplitOffsetMm,
    splitKeep: c.splitKeep,
    onChangeSplitKeep: c.setSplitKeep,
    planeChoices: planeChoices.map((p) => ({ id: p.id, label: p.label })),
    mirrorPlaneId: c.mirrorPlaneId,
    onChangeMirrorPlaneId: c.setMirrorPlaneId,
    mirrorResult: c.mirrorResult,
    onChangeMirrorResult: c.setMirrorResult,
    patternMode: c.patternMode,
    onChangePatternMode: c.setPatternMode,
    patternCount: c.patternCount,
    onChangePatternCount: c.setPatternCount,
    patternSpacingMm: c.patternSpacingMm,
    onChangePatternSpacing: c.setPatternSpacingMm,
    patternAngleDeg: c.patternAngleDeg,
    onChangePatternAngle: c.setPatternAngleDeg,
    patternLinearDir: c.patternLinearDir,
    onChangePatternLinearDir: c.setPatternLinearDir,
    axisChoices: axisChoices.map((a) => ({ id: a.id, label: a.label })),
    patternAxisId: c.patternAxisId,
    onChangePatternAxisId: c.setPatternAxisId,
  };
}

function buildReliefSlice(
  r: ReturnType<typeof useReliefFormState>,
  reliefResult: ReturnType<typeof applyVariableOffsetRelief> | null,
  onAddCenterReliefZone: () => void,
) {
  return {
    reliefBrushActive: r.reliefBrushActive,
    onToggleReliefBrush: () => {
      r.setReliefBrushActive((v) => !v);
    },
    reliefMode: r.reliefMode,
    onChangeReliefMode: r.setReliefMode,
    reliefRadiusMm: r.reliefRadiusMm,
    onChangeReliefRadius: r.setReliefRadiusMm,
    reliefDeltaMm: r.reliefDeltaMm,
    onChangeReliefDelta: r.setReliefDeltaMm,
    reliefUsePressure: r.reliefUsePressure,
    onChangeReliefUsePressure: r.setReliefUsePressure,
    reliefBaseOffsetMm: r.reliefBaseOffsetMm,
    onChangeReliefBaseOffset: r.setReliefBaseOffsetMm,
    reliefBaseThicknessMm: r.reliefBaseThicknessMm,
    onChangeReliefBaseThickness: r.setReliefBaseThicknessMm,
    reliefMinThicknessMm: r.reliefMinThicknessMm,
    onChangeReliefMinThickness: r.setReliefMinThicknessMm,
    reliefSmoothIters: r.reliefSmoothIters,
    onChangeReliefSmoothIters: r.setReliefSmoothIters,
    reliefDirection: r.reliefDirection,
    onChangeReliefDirection: r.setReliefDirection,
    reliefZones: r.reliefZones.map((z) => ({
      id: z.id,
      mode: z.mode,
      radiusMm: z.radiusMm,
      deltaMm: z.deltaMm,
    })),
    onAddCenterReliefZone,
    onRemoveReliefZone: (id: string) => {
      r.setReliefZones((cur) => cur.filter((z) => z.id !== id));
    },
    onClearReliefZones: () => {
      r.setReliefZones([]);
    },
    reliefPreviewStats: reliefResult
      ? `Gap ${reliefResult.minLocalGapMm.toFixed(2)}–${reliefResult.maxLocalGapMm.toFixed(2)} · Wall ${reliefResult.minLocalThicknessMm.toFixed(2)}–${reliefResult.maxLocalThicknessMm.toFixed(2)} mm · ${reliefResult.watertight ? 'Watertight' : 'Check'}`
      : null,
    reliefLegendStops: reliefResult?.legendStops ?? [],
    reliefPreviewEnabled: r.reliefPreviewEnabled,
    onToggleReliefPreview: () => {
      r.setReliefPreviewEnabled((v) => !v);
    },
  };
}

function useReliefDerived(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  tab: ScanSolidTab,
  r: ReturnType<typeof useReliefFormState>,
  activeMesh: ReturnType<typeof getActiveScanMesh>,
) {
  const reliefResult = useMemo(() => {
    if (!activeMesh || tab !== 'relief') return null;
    try {
      return applyVariableOffsetRelief(activeMesh, {
        baseOffsetMm: r.reliefBaseOffsetMm,
        baseThicknessMm: r.reliefBaseThicknessMm,
        minThicknessMm: r.reliefMinThicknessMm,
        direction: r.reliefDirection,
        laplacianIters: r.reliefSmoothIters,
        zones: r.reliefZones,
        legendMode: r.reliefMode,
      });
    } catch {
      return null;
    }
  }, [activeMesh, r, tab]);
  useReliefOverlaySync(bridge, s, tab, r, activeMesh, reliefResult);
  const reliefPins = useMemo(
    () =>
      s.active && s.activeTool === 'solids' && tab === 'relief'
        ? r.reliefZones.map((z, i) => ({
            id: z.id,
            label: `R${String(i + 1)} ${z.deltaMm >= 0 ? '+' : ''}${z.deltaMm.toFixed(1)}`,
            positionMm: z.centerMm,
          }))
        : [],
    [r.reliefZones, s.active, s.activeTool, tab],
  );
  const handleReliefBrushPick = useCallback(
    (pt: Vec3Mm, pressure = 1): boolean => {
      if (s.activeTool !== 'solids' || tab !== 'relief' || !r.reliefBrushActive) return false;
      r.setReliefZones((cur) => [
        ...cur,
        {
          id: `rel-${String(cur.length + 1)}`,
          centerMm: pt,
          radiusMm: r.reliefRadiusMm,
          deltaMm: r.reliefDeltaMm,
          pressure: r.reliefUsePressure ? pressure : 1,
          mode: r.reliefMode,
        },
      ]);
      return true;
    },
    [r, s.activeTool, tab],
  );
  const onAddCenterReliefZone = useCallback(() => {
    const b = s.activeScan?.boundsMm;
    const center: Vec3Mm = b
      ? { x: (b.minX + b.maxX) * 0.5, y: (b.minY + b.maxY) * 0.5, z: (b.minZ + b.maxZ) * 0.5 }
      : { x: 0, y: 0, z: 0 };
    r.setReliefZones((cur) => [
      ...cur,
      {
        id: `rel-${String(cur.length + 1)}`,
        centerMm: center,
        radiusMm: r.reliefRadiusMm,
        deltaMm: r.reliefDeltaMm,
        pressure: 1,
        mode: r.reliefMode,
      },
    ]);
  }, [r, s.activeScan]);
  return { reliefResult, reliefPins, handleReliefBrushPick, onAddCenterReliefZone };
}

function usePatternGhosts(
  s: ScanSessionUiState,
  tab: ScanSolidTab,
  c: ReturnType<typeof useCarryFormState>,
  activeMesh: ReturnType<typeof getActiveScanMesh>,
  axisChoices: ReturnType<typeof collectPatternAxisChoices>,
) {
  return useMemo(() => {
    if (
      !s.active ||
      s.activeTool !== 'solids' ||
      tab !== 'carry' ||
      c.carryKind !== 'pattern' ||
      !activeMesh
    )
      return [];
    const axis = axisChoices.find((a) => a.id === c.patternAxisId) ?? axisChoices[0];
    const dir =
      c.patternLinearDir === 'X'
        ? { x: 1, y: 0, z: 0 }
        : c.patternLinearDir === 'Y'
          ? { x: 0, y: 1, z: 0 }
          : { x: 0, y: 0, z: 1 };
    const res =
      c.patternMode === 'linear'
        ? buildLinearPatternMeshes(activeMesh, dir, c.patternCount, c.patternSpacingMm)
        : axis
          ? buildCircularPatternMeshes(
              activeMesh,
              axis.originMm,
              axis.dir,
              c.patternCount,
              c.patternAngleDeg,
            )
          : { ghostCentroidsMm: [] };
    return res.ghostCentroidsMm.map((pt, i) => ({
      id: `ghost-${String(i + 2)}`,
      label: `#${String(i + 2)}`,
      positionMm: pt,
    }));
  }, [activeMesh, axisChoices, c, s.active, s.activeTool, tab]);
}

/** Feature hook backing Scan Solids Phase 7 P1 tabs: `Parts+` (F5.7–F5.9) and `Relief` (F5.3). */
export function useScanSolidsP1Actions(deps: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly tab: ScanSolidTab;
  readonly effectiveSketchId: NodeId | null;
  readonly targetSolidId: NodeId | null;
}) {
  const { host, bridge, s, tab, effectiveSketchId, targetSolidId } = deps;
  const c = useCarryFormState();
  const r = useReliefFormState();
  const doc = host.document.getDocument();
  const pathChoices = useMemo(() => collectScanPathChoices(doc), [doc]);
  const planeChoices = useMemo(() => collectMirrorPlaneChoices(doc), [doc]);
  const axisChoices = useMemo(() => collectPatternAxisChoices(doc), [doc]);
  const activeScan = s.activeScan;
  const activeMesh = useMemo(
    () =>
      s.active && s.activeTool === 'solids' ? getActiveScanMesh(bridge, { activeScan }) : null,
    [activeScan, bridge, s.active, s.activeTool],
  );
  const rd = useReliefDerived(bridge, s, tab, r, activeMesh);
  const patternGhosts = usePatternGhosts(s, tab, c, activeMesh, axisChoices);
  const applyP1Action = useCallback(async (): Promise<P1ApplyOutcome> => {
    try {
      if (tab === 'relief') {
        if (!rd.reliefResult || !bridge.commitSurfaceMeshBody)
          return { ok: false, error: 'Import or reconstruct a scan mesh first.' };
        await bridge.commitSurfaceMeshBody('Relief Solid (Mesh)', rd.reliefResult.mesh);
        return {
          ok: true,
          status: `Relief Solid (Mesh) · wall ${rd.reliefResult.minLocalThicknessMm.toFixed(1)}–${rd.reliefResult.maxLocalThicknessMm.toFixed(1)} mm · ${rd.reliefResult.watertight ? 'watertight' : 'check'}`,
        };
      }
      return await applyCarryTool({
        host,
        bridge,
        s,
        c,
        pathChoices,
        planeChoices,
        axisChoices,
        effectiveSketchId,
        targetSolidId,
      });
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : 'Operation failed.' };
    }
  }, [
    axisChoices,
    bridge,
    c,
    effectiveSketchId,
    host,
    pathChoices,
    planeChoices,
    rd.reliefResult,
    s,
    tab,
    targetSolidId,
  ]);
  const p1Slice: ScanSolidsP1ChromeSlice = {
    ...buildCarrySlice(c, pathChoices, planeChoices, axisChoices),
    ...buildReliefSlice(r, rd.reliefResult, rd.onAddCenterReliefZone),
  };
  return {
    p1Slice,
    reliefPins: rd.reliefPins,
    patternGhosts,
    reliefBrushActive: tab === 'relief' && r.reliefBrushActive,
    handleReliefBrushPick: rd.handleReliefBrushPick,
    applyP1Action,
    partsHandoffTool: mapCarryToPartsTool(c.carryKind, c.patternMode),
  };
}
