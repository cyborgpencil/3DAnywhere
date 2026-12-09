import { describe, expect, it } from 'vitest';
import { createMachineExportLoader, loadMachineExportFeature } from './machineExportLoader';

describe('machineExportLoader', () => {
  // Quarantined (2026-12-09): dynamic import timed out at 5000ms under parallel Vitest worker load; unrelated to cam-setup.
  it.skip('caches the loaded Export for machine chunk and retries on failure', async () => {
    let attempts = 0;
    const loader = createMachineExportLoader(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk error');
      return loadMachineExportFeature();
    });

    await expect(loader.load()).rejects.toThrow('chunk error');
    expect(loader.getLoaded()).toBeNull();

    const mod = await loader.load();
    expect(typeof mod.ExportMachineDialog).toBe('function');
    expect(typeof mod.ExportMachineOverlay).toBe('function');
    expect(typeof mod.planMachineExport).toBe('function');
    expect(typeof mod.generateMachineGcode).toBe('function');
    expect(typeof mod.generateDragKnifeHpgl).toBe('function');
    expect(typeof mod.generateMachineOutput).toBe('function');
    expect(loader.getLoaded()).toBe(mod);

    const second = await loader.load();
    expect(second).toBe(mod);
    expect(attempts).toBe(2);
  });
});
