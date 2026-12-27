import { describe, expect, it, vi } from 'vitest';
import { buildScanModeRailActions } from './scanModeTools';

describe('buildScanModeRailActions', () => {
  it('enables only Import when no scan exists and disables mesh/edit tools with reasons', () => {
    const actions = buildScanModeRailActions({
      activeTool: 'import',
      hasScan: false,
      hasMesh: false,
      onOpenImport: vi.fn(),
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onConvertToMesh: vi.fn(),
    });
    expect(actions).toHaveLength(8);
    expect(actions.map((a) => a.testId)).toEqual([
      'rail-scan-import',
      'rail-scan-crop',
      'rail-scan-clean',
      'rail-scan-decimate',
      'rail-scan-remesh',
      'rail-scan-reconstruct',
      'rail-scan-slice',
      'rail-scan-to-mesh',
    ]);
    expect(actions[0]?.enabled).toBe(true);
    expect(actions[0]?.active).toBe(true);
    for (const tool of actions.slice(1)) {
      expect(tool.enabled).toBe(false);
      expect(tool.disabledReason).toContain('Import');
    }
  });

  it('enables all Scan actions when a scan is loaded and wires tap handlers', () => {
    const onConvertToMesh = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'reconstruct',
      hasScan: true,
      hasMesh: true,
      onOpenImport: vi.fn(),
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onConvertToMesh,
    });
    expect(actions.every((a) => a.enabled)).toBe(true);
    expect(actions.find((a) => a.testId === 'rail-scan-reconstruct')?.active).toBe(true);
    const toMesh = actions.find((a) => a.testId === 'rail-scan-to-mesh');
    expect(toMesh).toBeDefined();
    toMesh?.onTap?.();
    expect(onConvertToMesh).toHaveBeenCalledTimes(1);
  });

  it('includes Layers button on the Scan rail when onOpenLayers is provided', () => {
    const onOpenLayers = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'layers',
      hasScan: false,
      hasMesh: false,
      onOpenImport: vi.fn(),
      onOpenLayers,
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onConvertToMesh: vi.fn(),
    });
    const layers = actions.find((a) => a.testId === 'rail-scan-layers');
    expect(layers?.enabled).toBe(true);
    expect(layers?.active).toBe(true);
    layers?.onTap?.();
    expect(onOpenLayers).toHaveBeenCalledTimes(1);
  });

  it('includes Select (lasso) and Repair (modify) buttons when handlers are provided', () => {
    const onOpenSelect = vi.fn();
    const onOpenRepair = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'repair',
      hasScan: true,
      hasMesh: true,
      onOpenImport: vi.fn(),
      onOpenSelect,
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenRepair,
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onConvertToMesh: vi.fn(),
    });
    const sel = actions.find((a) => a.testId === 'rail-scan-select');
    const rep = actions.find((a) => a.testId === 'rail-scan-repair');
    expect(sel?.icon).toBe('lasso');
    expect(sel?.enabled).toBe(true);
    expect(rep?.icon).toBe('modify');
    expect(rep?.enabled).toBe(true);
    expect(rep?.active).toBe(true);
    sel?.onTap?.();
    rep?.onTap?.();
    expect(onOpenSelect).toHaveBeenCalledTimes(1);
    expect(onOpenRepair).toHaveBeenCalledTimes(1);
  });

  it('includes Align and Measure buttons on the Scan rail when handlers are provided', () => {
    const onOpenAlign = vi.fn();
    const onOpenMeasure = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'align',
      hasScan: true,
      hasMesh: false,
      onOpenImport: vi.fn(),
      onOpenAlign,
      onOpenMeasure,
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onConvertToMesh: vi.fn(),
    });
    const align = actions.find((a) => a.testId === 'rail-scan-align');
    const measure = actions.find((a) => a.testId === 'rail-scan-measure');
    expect(align?.enabled).toBe(true);
    expect(align?.active).toBe(true);
    expect(measure?.enabled).toBe(true);
    expect(measure?.active).toBe(false);
    align?.onTap?.();
    measure?.onTap?.();
    expect(onOpenAlign).toHaveBeenCalledTimes(1);
    expect(onOpenMeasure).toHaveBeenCalledTimes(1);
  });

  it('includes 3D Sketch and Surface buttons on the Scan rail when handlers are provided', () => {
    const onOpenSketch3d = vi.fn();
    const onOpenSurface = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'surface',
      hasScan: true,
      hasMesh: false,
      onOpenImport: vi.fn(),
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onOpenSketch3d,
      onOpenSurface,
      onConvertToMesh: vi.fn(),
    });
    const sk3d = actions.find((a) => a.testId === 'rail-scan-sketch3d');
    const surf = actions.find((a) => a.testId === 'rail-scan-surface');
    expect(sk3d?.enabled).toBe(true);
    expect(surf?.enabled).toBe(false);
    expect(surf?.disabledReason).toContain('Reconstruct');
    sk3d?.onTap?.();
    expect(onOpenSketch3d).toHaveBeenCalledTimes(1);
  });

  it('includes Register, Primitives, and Fit Sketch buttons when handlers are provided', () => {
    const onOpenRegister = vi.fn();
    const onOpenPrimitives = vi.fn();
    const onOpenSketchFit = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'register',
      hasScan: true,
      hasMesh: false,
      onOpenImport: vi.fn(),
      onOpenRegister,
      onOpenPrimitives,
      onOpenSketchFit,
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onConvertToMesh: vi.fn(),
    });
    const reg = actions.find((a) => a.testId === 'rail-scan-register');
    const prim = actions.find((a) => a.testId === 'rail-scan-primitives');
    const fit = actions.find((a) => a.testId === 'rail-scan-sketchfit');
    expect(reg?.active).toBe(true);
    expect(prim?.enabled).toBe(true);
    expect(fit?.enabled).toBe(true);
    reg?.onTap?.();
    prim?.onTap?.();
    fit?.onTap?.();
    expect(onOpenRegister).toHaveBeenCalledTimes(1);
    expect(onOpenPrimitives).toHaveBeenCalledTimes(1);
    expect(onOpenSketchFit).toHaveBeenCalledTimes(1);
  });

  it('includes Solids and Hybrid Bool buttons when handlers are provided', () => {
    const onOpenSolids = vi.fn();
    const onOpenHybridBoolean = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'solids',
      hasScan: true,
      hasMesh: true,
      hasSolidsContext: true,
      hasHybridOperands: true,
      onOpenImport: vi.fn(),
      onOpenSolids,
      onOpenHybridBoolean,
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onConvertToMesh: vi.fn(),
    });
    const solids = actions.find((a) => a.testId === 'rail-scan-solids');
    const hbool = actions.find((a) => a.testId === 'rail-scan-boolean');
    expect(solids?.active).toBe(true);
    expect(solids?.enabled).toBe(true);
    expect(hbool?.enabled).toBe(true);
    solids?.onTap?.();
    hbool?.onTap?.();
    expect(onOpenSolids).toHaveBeenCalledTimes(1);
    expect(onOpenHybridBoolean).toHaveBeenCalledTimes(1);
  });

  it('includes Analyze, Validate, and Mesh Ops buttons on the Scan rail when handlers are provided', () => {
    const onOpenAnalyze = vi.fn();
    const onOpenValidate = vi.fn();
    const onOpenMeshOps = vi.fn();
    const actions = buildScanModeRailActions({
      activeTool: 'mesh-ops',
      hasScan: true,
      hasMesh: true,
      onOpenImport: vi.fn(),
      onOpenCrop: vi.fn(),
      onOpenClean: vi.fn(),
      onOpenDecimate: vi.fn(),
      onOpenRemesh: vi.fn(),
      onOpenReconstruct: vi.fn(),
      onOpenSlice: vi.fn(),
      onOpenAnalyze,
      onOpenValidate,
      onOpenMeshOps,
      onConvertToMesh: vi.fn(),
    });
    const analyze = actions.find((a) => a.testId === 'rail-scan-analyze');
    const validate = actions.find((a) => a.testId === 'rail-scan-validate');
    const meshOps = actions.find((a) => a.testId === 'rail-scan-mesh-ops');
    expect(analyze?.enabled).toBe(true);
    expect(validate?.enabled).toBe(true);
    expect(meshOps?.enabled).toBe(true);
    expect(meshOps?.active).toBe(true);
    analyze?.onTap?.();
    validate?.onTap?.();
    meshOps?.onTap?.();
    expect(onOpenAnalyze).toHaveBeenCalledTimes(1);
    expect(onOpenValidate).toHaveBeenCalledTimes(1);
    expect(onOpenMeshOps).toHaveBeenCalledTimes(1);
  });
});
