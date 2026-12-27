import type { BasePlaneName, FeatureHostContext, NodeId, PatternBaseAxis, Vec3Mm } from '@3da/core';
import {
  buildCircularPatternMeshes,
  buildLinearPatternMeshes,
  buildScanCircularPatternCommands,
  buildScanLinearPatternCommands,
  buildScanMirrorCommands,
  mirrorMeshAcrossPlane,
  type ScanAxisChoice,
  type ScanPlaneChoice,
} from './scanMirrorPattern';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import {
  buildMeshShell,
  buildScanShellCommands,
  buildScanSplitCommands,
  splitMeshByPlaneWithCap,
} from './scanShellSplit';
import {
  buildScan3DSweepMesh,
  buildScanPipeMesh,
  buildScanSweepCommands,
  extractFirstClosedProfile2D,
  type ScanPathChoice,
} from './scanSweepPipe';
import type { ScanMeshData } from './scanTypes';
import type { useCarryFormState } from './useScanSolidsP1Form';

export type P1ApplyOutcome =
  { readonly ok: true; readonly status: string } | { readonly ok: false; readonly error: string };

export type CarryApplyArgs = {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly c: ReturnType<typeof useCarryFormState>;
  readonly pathChoices: readonly ScanPathChoice[];
  readonly planeChoices: readonly ScanPlaneChoice[];
  readonly axisChoices: readonly ScanAxisChoice[];
  readonly effectiveSketchId: NodeId | null;
  readonly targetSolidId: NodeId | null;
};

export function getActiveScanMesh(
  bridge: ScanSessionBridge,
  s: { readonly activeScan: ScanSessionUiState['activeScan'] },
): ScanMeshData | null {
  if (!s.activeScan) return null;
  const rec = bridge.getScanRecord(s.activeScan);
  return rec?.cloud.mesh && rec.cloud.mesh.indices.length >= 3 ? rec.cloud.mesh : null;
}

function getSplitPlaneSpec(plane: BasePlaneName, offsetMm: number) {
  if (plane === 'XZ') return { origin: { x: 0, y: offsetMm, z: 0 }, normal: { x: 0, y: 1, z: 0 } };
  if (plane === 'YZ') return { origin: { x: offsetMm, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 } };
  return { origin: { x: 0, y: 0, z: offsetMm }, normal: { x: 0, y: 0, z: 1 } };
}

async function commitMesh(
  bridge: ScanSessionBridge,
  name: string,
  mesh: ScanMeshData,
): Promise<void> {
  if (bridge.commitSurfaceMeshBody) await bridge.commitSurfaceMeshBody(name, mesh);
}

async function applySweepOrPipe(args: CarryApplyArgs): Promise<P1ApplyOutcome> {
  const { host, bridge, s, c, pathChoices, effectiveSketchId, targetSolidId } = args;
  const doc = host.document.getDocument();
  const scanId = s.activeScan?.id ?? null;
  const pathObj = pathChoices.find((p) => p.id === (c.pathSketchId ?? pathChoices[0]?.id));
  if (c.carryKind === 'sweep') {
    if (!pathObj) return { ok: false, error: 'Create a 2D or 3D path sketch first.' };
    if (pathObj.is3D) {
      const prof = effectiveSketchId ? extractFirstClosedProfile2D(doc, effectiveSketchId) : null;
      const built = prof
        ? buildScan3DSweepMesh({
            profile2D: prof,
            pathPointsMm: pathObj.pointsMm,
            twistDeg: c.pipeTwistDeg,
          })
        : buildScanPipeMesh({
            pathPointsMm: pathObj.pointsMm,
            outerDiameterMm: 10,
            innerDiameterMm: 0,
            twistDeg: c.pipeTwistDeg,
          });
      await commitMesh(bridge, 'Scan Sweep (Mesh)', built.mesh);
      return {
        ok: true,
        status: `Created 3D Sweep (Mesh, ${built.watertight ? 'watertight' : 'open'})`,
      };
    }
    if (!effectiveSketchId) return { ok: false, error: 'Select a closed 2D profile sketch first.' };
    const cmd = buildScanSweepCommands(
      doc,
      {
        profileSketchId: effectiveSketchId,
        pathSketchId: pathObj.id,
        operation: c.sweepOp,
        targetBodyId: targetSolidId,
        scanId,
      },
      host.document.nextId,
    );
    host.document.store.dispatchBatch(cmd.name, cmd.commands);
    return { ok: true, status: `Added native ${cmd.name}` };
  }
  const fallbackPts: readonly Vec3Mm[] = s.activeScan
    ? [
        {
          x: (s.activeScan.boundsMm.minX + s.activeScan.boundsMm.maxX) * 0.5,
          y: (s.activeScan.boundsMm.minY + s.activeScan.boundsMm.maxY) * 0.5,
          z: s.activeScan.boundsMm.minZ,
        },
        {
          x: (s.activeScan.boundsMm.minX + s.activeScan.boundsMm.maxX) * 0.5,
          y: (s.activeScan.boundsMm.minY + s.activeScan.boundsMm.maxY) * 0.5,
          z: s.activeScan.boundsMm.maxZ + 10,
        },
      ]
    : [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 24 },
      ];
  const built = buildScanPipeMesh({
    pathPointsMm: pathObj?.pointsMm ?? fallbackPts,
    outerDiameterMm: c.pipeOuterDiaMm,
    innerDiameterMm: c.pipeInnerDiaMm,
    segments: c.pipeSegments,
    twistDeg: c.pipeTwistDeg,
  });
  const label = built.hollow ? 'Scan Pipe (Hollow Mesh)' : 'Scan Pipe (Mesh)';
  await commitMesh(bridge, label, built.mesh);
  return {
    ok: true,
    status: `${label} · ${built.watertight ? 'watertight' : 'check'} · ${built.volumeMm3.toFixed(0)} mm³${built.tightBendWarning ? ` · ${built.tightBendWarning}` : ''}`,
  };
}

async function applyShellOrSplit(args: CarryApplyArgs): Promise<P1ApplyOutcome> {
  const { host, bridge, s, c, targetSolidId } = args;
  const doc = host.document.getDocument();
  const scanId = s.activeScan?.id ?? null;
  const mesh = getActiveScanMesh(bridge, s);
  if (c.carryKind === 'shell') {
    if (targetSolidId) {
      const cmd = buildScanShellCommands(
        doc,
        {
          bodyFeatureId: targetSolidId,
          thicknessMm: c.shellThicknessMm,
          direction: c.shellDirection,
          openFacesMode: c.shellOpenFaces,
          scanId,
        },
        host.document.nextId,
      );
      host.document.store.dispatchBatch(cmd.name, cmd.commands);
      return { ok: true, status: `Added native ${cmd.name}` };
    }
    if (!mesh) return { ok: false, error: 'Select a target solid or scan mesh first.' };
    const shelled = buildMeshShell(mesh, {
      thicknessMm: c.shellThicknessMm,
      direction: c.shellDirection,
      openFacesMode: c.shellOpenFaces,
    });
    await commitMesh(bridge, 'Scan Shell (Mesh)', shelled.mesh);
    return {
      ok: true,
      status: `Scan Shell (Mesh) · ${shelled.watertight ? 'watertight' : 'open'} · ${shelled.volumeMm3.toFixed(0)} mm³`,
    };
  }
  if (targetSolidId) {
    const cmd = buildScanSplitCommands(
      doc,
      {
        bodyFeatureId: targetSolidId,
        plane: c.splitPlane,
        offsetMm: c.splitOffsetMm,
        keep: c.splitKeep,
        scanId,
      },
      host.document.nextId,
    );
    host.document.store.dispatchBatch(cmd.name, cmd.commands);
    return { ok: true, status: `Added native ${cmd.name}` };
  }
  if (!mesh) return { ok: false, error: 'Select a target solid or scan mesh first.' };
  const sp = getSplitPlaneSpec(c.splitPlane, c.splitOffsetMm);
  const res = splitMeshByPlaneWithCap(mesh, sp.origin, sp.normal);
  let created = 0;
  if ((c.splitKeep === 'both' || c.splitKeep === 'a') && res.positive) {
    await commitMesh(bridge, 'Split Half A (Mesh)', res.positive.mesh);
    created += 1;
  }
  if ((c.splitKeep === 'both' || c.splitKeep === 'b') && res.negative) {
    await commitMesh(bridge, 'Split Half B (Mesh)', res.negative.mesh);
    created += 1;
  }
  return created > 0
    ? {
        ok: true,
        status: `Created ${String(created)} capped split ${created === 1 ? 'half' : 'halves'} (${String(res.cutSegmentCount)} cut segs)`,
      }
    : { ok: false, error: 'Split plane missed the mesh.' };
}

async function applyMirror(args: CarryApplyArgs): Promise<P1ApplyOutcome> {
  const { host, bridge, s, c, planeChoices, targetSolidId } = args;
  const doc = host.document.getDocument();
  const scanId = s.activeScan?.id ?? null;
  const mesh = getActiveScanMesh(bridge, s);
  const plane = planeChoices.find((p) => p.id === c.mirrorPlaneId) ?? planeChoices[0];
  if (!plane) return { ok: false, error: 'No mirror plane available.' };
  if (targetSolidId) {
    const cmd = buildScanMirrorCommands(
      doc,
      { bodyFeatureId: targetSolidId, plane: plane.mirrorPlane, result: c.mirrorResult, scanId },
      host.document.nextId,
    );
    host.document.store.dispatchBatch(cmd.name, cmd.commands);
    return { ok: true, status: `Added native ${cmd.name} across ${plane.label}` };
  }
  if (!mesh) return { ok: false, error: 'Select a target solid or scan mesh first.' };
  const mir = mirrorMeshAcrossPlane(mesh, plane.originMm, plane.normal);
  await commitMesh(bridge, 'Mirror Body (Mesh)', mir.mesh);
  return {
    ok: true,
    status: `Mirrored across ${plane.label} · ${mir.volumeMm3.toFixed(0)} mm³ (outward normals)`,
  };
}

async function applyPattern(args: CarryApplyArgs): Promise<P1ApplyOutcome> {
  const { host, bridge, s, c, axisChoices, targetSolidId } = args;
  const doc = host.document.getDocument();
  const scanId = s.activeScan?.id ?? null;
  const mesh = getActiveScanMesh(bridge, s);
  if (c.patternMode === 'linear') {
    const baseAxis = c.patternLinearDir.toLowerCase() as PatternBaseAxis;
    if (targetSolidId) {
      const cmd = buildScanLinearPatternCommands(
        doc,
        {
          bodyFeatureId: targetSolidId,
          direction: { kind: 'base', axis: baseAxis },
          count: c.patternCount,
          spacingMm: c.patternSpacingMm,
          result: 'new-bodies',
          scanId,
        },
        host.document.nextId,
      );
      host.document.store.dispatchBatch(cmd.name, cmd.commands);
      return { ok: true, status: `Added native ${cmd.name} (${String(c.patternCount)}×)` };
    }
    if (!mesh) return { ok: false, error: 'Select a target solid or scan mesh first.' };
    const dir =
      c.patternLinearDir === 'X'
        ? { x: 1, y: 0, z: 0 }
        : c.patternLinearDir === 'Y'
          ? { x: 0, y: 1, z: 0 }
          : { x: 0, y: 0, z: 1 };
    const pat = buildLinearPatternMeshes(mesh, dir, c.patternCount, c.patternSpacingMm);
    for (let i = 0; i < pat.meshes.length; i += 1) {
      const copy = pat.meshes[i];
      if (copy) await commitMesh(bridge, `Linear Copy ${String(i + 2)} (Mesh)`, copy);
    }
    return { ok: true, status: `Created ${String(pat.meshes.length)} linear pattern copies` };
  }
  const axis = axisChoices.find((a) => a.id === c.patternAxisId) ?? axisChoices[0];
  if (!axis) return { ok: false, error: 'No pattern axis available.' };
  if (targetSolidId) {
    const cmd = buildScanCircularPatternCommands(
      doc,
      {
        bodyFeatureId: targetSolidId,
        axis: axis.circularAxis,
        count: c.patternCount,
        totalAngleDeg: c.patternAngleDeg,
        result: 'new-bodies',
        scanId,
      },
      host.document.nextId,
    );
    host.document.store.dispatchBatch(cmd.name, cmd.commands);
    return { ok: true, status: `Added native ${cmd.name} around ${axis.label}` };
  }
  if (!mesh) return { ok: false, error: 'Select a target solid or scan mesh first.' };
  const pat = buildCircularPatternMeshes(
    mesh,
    axis.originMm,
    axis.dir,
    c.patternCount,
    c.patternAngleDeg,
  );
  for (let i = 0; i < pat.meshes.length; i += 1) {
    const copy = pat.meshes[i];
    if (copy) await commitMesh(bridge, `Circular Copy ${String(i + 2)} (Mesh)`, copy);
  }
  return {
    ok: true,
    status: `Created ${String(pat.meshes.length)} circular copies around ${axis.label}`,
  };
}

/** Dispatches F5.7–F5.9 carry-over solid tools from Scan Mode `Parts+`. */
export async function applyCarryTool(args: CarryApplyArgs): Promise<P1ApplyOutcome> {
  if (args.c.carryKind === 'sweep' || args.c.carryKind === 'pipe') return applySweepOrPipe(args);
  if (args.c.carryKind === 'shell' || args.c.carryKind === 'split') return applyShellOrSplit(args);
  return args.c.carryKind === 'mirror' ? applyMirror(args) : applyPattern(args);
}
