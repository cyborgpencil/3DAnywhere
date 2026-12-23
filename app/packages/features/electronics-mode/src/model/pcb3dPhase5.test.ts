import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData, type NodeId } from '@3da/core';
import {
  buildEnclosureShellMesh,
  buildPopulatedPcbStepRequests,
  buildPopulatedPcbStlMeshes,
} from './pcb3dExport';
import { runEnclosureClearanceCheck } from './pcb3dClearance';
import {
  buildPcb3dComponents,
  buildPcb3dOverlaySpec,
  DEFAULT_UNMAPPED_3D_BODY,
  PCB_SOLDER_MASK_PRESETS,
} from './pcb3dModel';
import {
  buildMechanicalSketchEntitiesFromPcb2d,
  pullPcb3dTo2d,
  pushPcb2dTo3d,
  toggleLinkedEnclosureBody,
  updatePcb3dSettings,
} from './pcb3dSync';
import { placePartOnSheet } from './schematicOps';
import { recomputeUnifiedModel } from './netlistSync';

function makeBoardWithParts() {
  let data = createDefaultElectronicsProjectData();
  const r = placePartOnSheet(data, 'r-0805', 20, 20, 0);
  if (!r) throw new Error('Missing r-0805');
  data = r.data;
  const c = placePartOnSheet(data, 'c-rad-8mm', 50, 20, 0);
  if (!c) throw new Error('Missing c-rad-8mm');
  data = c.data;
  data = recomputeUnifiedModel(data);
  const fps = data.pcb2d.footprints.map((fp, i) =>
    i === 0
      ? { ...fp, xMm: 16, yMm: 20, rotationDeg: 90 as const, side: 'bottom' as const, locked: true }
      : { ...fp, xMm: 36, yMm: 20, side: 'top' as const },
  );
  data = {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      footprints: fps,
      mountingHoles: [
        {
          id: 'mh-1',
          name: 'MH1',
          xMm: 5,
          yMm: 5,
          drillMm: 3.2,
          plated: true,
          locked: true,
        },
      ],
    },
  };
  return data;
}

describe('Electronics Mode Phase 5 (3D PCB, sync, clearance, STL/STEP)', () => {
  it('computes top, bottom, rotated, and unmapped fallback 3D component bounds', () => {
    let data = makeBoardWithParts();
    data = {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        footprints: [
          ...data.pcb2d.footprints,
          {
            id: 'fp-unmapped',
            partId: 'part-missing',
            refDes: 'X1',
            value: 'Custom',
            footprintId: 'CUSTOM',
            xMm: 48,
            yMm: 30,
            rotationDeg: 0,
            side: 'top',
            locked: false,
          },
        ],
      },
    };
    data = updatePcb3dSettings(data, {
      solderMaskColor: PCB_SOLDER_MASK_PRESETS[1]?.hex ?? '#1d2126',
      boardOffsetZMm: 2,
    });
    const comps = buildPcb3dComponents(data);
    const bot = comps.find((c) => c.side === 'bottom');
    const top = comps.find((c) => c.side === 'top' && c.refDes !== 'X1');
    const unmapped = comps.find((c) => c.refDes === 'X1');
    expect(bot?.maxMm.z).toBeCloseTo(2, 2);
    expect(top?.minMm.z).toBeCloseTo(3.6, 2);
    expect(unmapped?.wMm).toBe(DEFAULT_UNMAPPED_3D_BODY.wMm);
    expect(unmapped?.dMm).toBe(DEFAULT_UNMAPPED_3D_BODY.dMm);
    expect(unmapped?.hMm).toBe(DEFAULT_UNMAPPED_3D_BODY.hMm);
    const spec = buildPcb3dOverlaySpec(data, null);
    expect(spec.solderMaskColor).toBe('#1d2126');
    expect(spec.holes.length).toBe(1);
  });

  it('supports bidirectional Push 2D->3D and Pull 3D->2D for outline, locked connector, and hole', () => {
    let data = makeBoardWithParts();
    data = pushPcb2dTo3d(data, 12345);
    expect(data.pcb3d.syncedAt).toBe(12345);
    const entities = buildMechanicalSketchEntitiesFromPcb2d(data.pcb2d);
    expect(Object.keys(entities).length).toBeGreaterThanOrEqual(8);

    const lockedFp = data.pcb2d.footprints[0];
    expect(lockedFp?.locked).toBe(true);
    const pulled = pullPcb3dTo2d(data, {
      linkedSketch: null,
      lockedFootprintOverrides: lockedFp ? [{ id: lockedFp.id, xMm: 22.5, yMm: 18 }] : [],
      lockedHoleOverrides: [{ id: 'mh-1', xMm: 6.5, yMm: 6.5 }],
      nowMs: 22345,
    });
    expect(pulled.pcb2d.footprints[0]?.xMm).toBe(22.5);
    expect(pulled.pcb2d.mountingHoles?.[0]?.xMm).toBe(6.5);
    expect(pulled.pcb3d.syncedAt).toBe(22345);
  });

  it('detects ENCLOSURE_CLASH, ENCLOSURE_CLEARANCE warnings, and clear enclosures', () => {
    let data = makeBoardWithParts();
    const encId = 'body-enc-1' as NodeId;
    data = toggleLinkedEnclosureBody(data, encId);
    data = updatePcb3dSettings(data, { minClearanceMm: 1.5 });
    const comps = buildPcb3dComponents(data);
    const tallestTop = Math.max(...comps.map((c) => c.maxMm.z - data.pcb3d.thicknessMm));

    const tightShell = buildEnclosureShellMesh(data, {
      lidHeightAboveBoardMm: Math.max(0.5, tallestTop - 1),
    });
    const clashReport = runEnclosureClearanceCheck(data, [
      { id: encId, name: 'Enclosure', ...tightShell },
    ]);
    expect(clashReport.clashCount).toBeGreaterThan(0);
    expect(clashReport.findings.some((f) => f.code === 'ENCLOSURE_CLASH')).toBe(true);

    const nearShell = buildEnclosureShellMesh(data, {
      lidHeightAboveBoardMm: tallestTop + 0.6,
    });
    const warnReport = runEnclosureClearanceCheck(data, [
      { id: encId, name: 'Enclosure', ...nearShell },
    ]);
    expect(warnReport.clashCount).toBe(0);
    expect(warnReport.warningCount).toBeGreaterThan(0);
    expect(warnReport.findings.some((f) => f.code === 'ENCLOSURE_CLEARANCE')).toBe(true);

    const clearShell = buildEnclosureShellMesh(data, {
      lidHeightAboveBoardMm: tallestTop + 10,
    });
    const clearReport = runEnclosureClearanceCheck(data, [
      { id: encId, name: 'Enclosure', ...clearShell },
    ]);
    expect(clearReport.findings.length).toBe(0);
  });

  it('builds watertight STL meshes and STEP ExtrudeRequests for populated PCB', () => {
    const data = makeBoardWithParts();
    const stlMeshes = buildPopulatedPcbStlMeshes(data);
    expect(stlMeshes.length).toBe(1 + data.pcb2d.footprints.length);
    for (const m of stlMeshes) {
      expect(m.triangleCount).toBeGreaterThanOrEqual(12);
    }
    const stepReqs = buildPopulatedPcbStepRequests(data);
    expect(stepReqs.length).toBe(1 + data.pcb2d.footprints.length);
    expect(stepReqs[0]?.distanceMm).toBe(data.pcb3d.thicknessMm);
  });
});
