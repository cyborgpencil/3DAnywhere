import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  setScanReferenceVisibilityInPartCommand,
} from '@3da/core';

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const UI_DIR = join(SRC_DIR, 'ui');

function readText(relPath: string): string {
  return readFileSync(join(SRC_DIR, relPath), 'utf8');
}

describe('Scan Mode P1 Sibling Call-Site Regression Audits', () => {
  it('enforces zero raw numeric inputs across draft-buffered and newer scan panels', () => {
    const strictPanels = new Set([
      'ScanAnalysisPanel.tsx',
      'ScanHybridBooleanPanel.tsx',
      'ScanLayersPanel.tsx',
      'ScanMeshOpsPanel.tsx',
      'ScanPrimitivesPanel.tsx',
      'ScanRegisterPanel.tsx',
      'ScanSketchFitPanel.tsx',
      'ScanSolidsJoinSections.tsx',
      'ScanSolidsPanel.tsx',
      'ScanSolidsSections.tsx',
      'ScanSurfacePanel.tsx',
      'ScanValidateExportPanel.tsx',
      // Added in upcoming alignment/sketching work — guarded proactively
      'ScanSymmetrySection.tsx',
      'ScanGlobalRegisterSection.tsx',
      'ScanMultiSectionControls.tsx',
      'ScanPrimitivesConstraintsSection.tsx',
    ]);
    const files = readdirSync(UI_DIR).filter((f) => f.endsWith('.tsx') && strictPanels.has(f));
    expect(files.length).toBeGreaterThanOrEqual(10);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(join(UI_DIR, file), 'utf8');
      if (/type=["']number["']/.test(content)) {
        violations.push(file);
      }
    }
    expect(violations).toEqual([]);
  });

  it('guards shared preview overlay clearing with ownership tracking across overlay hooks', () => {
    const guardedHooks = ['useScanAnalysisActions.ts', 'useScanMeshOpsActions.ts'];
    for (const file of guardedHooks) {
      const text = readText(file);
      expect(text, `${file} must guard setPreviewOverlay(null) with publishedRef`).toContain(
        'publishedRef',
      );
      expect(text, `${file} must check publishedRef.current before clearing`).toMatch(
        /if\s*\(\s*publishedRef\.current\s*\)/,
      );
    }

    // Verify the session-level overlay effect explicitly excludes sibling overlay owners
    const sessionText = readText('useScanModeSession.tsx');
    for (const tool of ['select', 'clean', 'repair', 'analyze', 'mesh-ops']) {
      expect(
        sessionText,
        `useScanModeSession.tsx must preserve overlay owned by '${tool}'`,
      ).toContain(`s.activeTool !== '${tool}'`);
    }
  });

  it('keeps scan reference geometry intact while creating editable native Parts nodes', () => {
    const store = createDocumentStore(createDocument({ name: 'SharedScanParts' }));
    const parentId = store.getDocument().activeComponentId;
    store.dispatchBatch('Import reference scan', [
      addScanNodeCommand({
        id: 'scan_ref_1',
        kind: 'scan',
        name: 'Reference Collar',
        parentId,
        visible: true,
        locked: true,
        fileName: 'reference-collar.stl',
        format: 'stl',
        sourceUnits: 'mm',
        scaleFactor: 1,
        colorHex: '#2ec4c6',
        opacity: 0.7,
        transform: {
          positionMm: { x: 10, y: 0, z: 0 },
          rotationDeg: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
        },
        pointCount: 100,
        displayedPointCount: 100,
        hasNormals: false,
        hasColors: false,
        triangleCount: 128,
        boundsMm: { minX: -15, minY: -15, minZ: 0, maxX: 15, maxY: 15, maxZ: 20 },
        cropBoxMm: null,
        outlierSigma: null,
        decimationTargetFaces: null,
        reconstructed: false,
        byteLength: 6484,
      }),
    ]);

    store.dispatchBatch('Create Parts carry-over geometry', [
      setScanReferenceVisibilityInPartCommand(true),
      addPlaneCommand({
        id: 'pln_sym_1',
        kind: 'plane',
        name: 'Symmetry Plane',
        parentId,
        visible: true,
        locked: false,
        originMm: { x: 10, y: 0, z: 10 },
        normal: { x: 1, y: 0, z: 0 },
        xAxis: { x: 0, y: 1, z: 0 },
        source: { kind: 'free' },
        fixedPlacement: true,
      }),
      addAxisCommand({
        id: 'ax_fit_1',
        kind: 'axis',
        name: 'Fitted Bore Axis',
        parentId,
        visible: true,
        locked: false,
        originMm: { x: 10, y: 0, z: 0 },
        direction: { x: 0, y: 0, z: 1 },
        source: {
          kind: 'two-points',
          pointA: { x: 10, y: 0, z: 0 },
          pointB: { x: 10, y: 0, z: 20 },
        },
      }),
      addPointCommand({
        id: 'pt_fit_1',
        kind: 'point',
        name: 'Fitted Apex',
        parentId,
        visible: true,
        locked: false,
        positionMm: { x: 10, y: 0, z: -5 },
        source: { kind: 'coordinates', positionMm: { x: 10, y: 0, z: -5 } },
      }),
      createSketchCommand({
        id: 'sk_sil_1',
        name: 'Scan Silhouette',
        parentId,
        planeId: 'pln_sym_1',
        activate: false,
      }),
    ]);

    const doc = store.getDocument();
    expect(doc.scanRe?.referenceVisibleInPart).toBe(true);
    const scanNode = doc.nodes['scan_ref_1'];
    expect(scanNode?.kind === 'scan' ? scanNode.locked : false).toBe(true);
    expect(scanNode?.kind === 'scan' ? scanNode.transform?.positionMm.x : null).toBe(10);
    expect(doc.nodes['pln_sym_1']?.kind).toBe('plane');
    expect(doc.nodes['ax_fit_1']?.kind).toBe('axis');
    expect(doc.nodes['pt_fit_1']?.kind).toBe('point');
    expect(doc.nodes['sk_sil_1']?.kind).toBe('sketch');
  });
});
