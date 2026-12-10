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
});
