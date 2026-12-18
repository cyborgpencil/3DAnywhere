import { beforeEach, describe, expect, it } from 'vitest';
import type { CamOperation, CamProjectData } from '@3da/core';
import {
  CURRENT_PRESERVED_SETUP_ID,
  SMW_FIXTURE_PLATE_DEFAULT_STOCK_Z_MM,
  SMW_FIXTURE_PLATE_PRESET,
  SMW_FIXTURE_PLATE_SETUP_ID,
  clearSavedSetupsMemoryCacheForTests,
  deleteSetup,
  duplicateSetup,
  ensureSavedSetupsInitialized,
  getStockTravelInfo,
  persistSavedSetups,
  renameSetup,
  saveActiveSetup,
  saveSetupAs,
  switchActiveSetup,
} from './camSavedSetups';

const fakeStorageMap = new Map<string, string>();
const fakeLocalStorage = {
  getItem: (k: string) => fakeStorageMap.get(k) ?? null,
  setItem: (k: string, v: string) => {
    fakeStorageMap.set(k, v);
  },
  removeItem: (k: string) => {
    fakeStorageMap.delete(k);
  },
  clear: () => {
    fakeStorageMap.clear();
  },
};

const SAMPLE_OP: CamOperation = {
  id: 'op-rough-1',
  name: 'Adaptive Rough',
  suppressed: false,
  kind: 'pocket-roughing',
  toolId: 'tool-flat-6',
  targetBodyIds: [],
  stepoverMm: 2,
  stepdownMm: 3,
  stockToLeaveMm: 0.4,
  climb: true,
  rampLeadIn: false,
};

function makeCam(overrides?: Partial<CamProjectData>): CamProjectData {
  return {
    setup: {
      mode: 'fixed',
      marginXyMm: 0,
      marginZTopMm: 0,
      marginZBottomMm: 0,
      fixedSizeMm: { x: 120, y: 80, z: 24 },
      wcsOrigin: 'stock-top-front-left',
      wcsCode: 'G55',
      machine: 'carvera-air',
      safeZMm: 7,
      stockShape: 'box',
    },
    tools: [],
    operations: [SAMPLE_OP],
    ...overrides,
  };
}

describe('camSavedSetups', () => {
  beforeEach(() => {
    clearSavedSetupsMemoryCacheForTests();
    fakeStorageMap.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      value: fakeLocalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('auto-migrates existing active CAM setup into Current Setup and includes built-in SMW preset', () => {
    const cam = makeCam();
    const init = ensureSavedSetupsInitialized({ projectId: 'proj-a', cam });
    expect(init.migrated).toBe(true);
    expect(init.activeSetupId).toBe(CURRENT_PRESERVED_SETUP_ID);
    const preserved = init.setups.find((s) => s.id === CURRENT_PRESERVED_SETUP_ID);
    expect(preserved?.name).toBe('Current Setup');
    expect(preserved?.autoPreserved).toBe(true);
    expect(preserved?.setup.wcsCode).toBe('G55');
    expect(preserved?.setup.fixedSizeMm).toEqual({ x: 120, y: 80, z: 24 });
    expect(preserved?.operations).toHaveLength(1);

    const smw = init.setups.find((s) => s.id === SMW_FIXTURE_PLATE_SETUP_ID);
    expect(smw).toBeDefined();
    expect(smw?.builtIn).toBe(true);
    expect(smw?.name).toBe('SMW Fixture Plate');
    expect(smw?.setup.fixedSizeMm).toEqual({
      x: 306,
      y: 222,
      z: SMW_FIXTURE_PLATE_DEFAULT_STOCK_Z_MM,
    });
    expect(smw?.fixturePreset).toBe('smw-plate');
    expect(smw?.plateGridKind).toBe('inch-quarter-20');
  });

  it('supports Save, Save As, Duplicate, Rename, Switch, and Delete while keeping SMW built-in immutable', () => {
    const cam = makeCam();
    const init = ensureSavedSetupsInitialized({ projectId: 'proj-b', cam });

    // Switch to SMW built-in preset: cannot save, rename, or delete it directly.
    const sw = switchActiveSetup(init, SMW_FIXTURE_PLATE_SETUP_ID);
    expect(sw.ok).toBe(true);
    if (!sw.ok) return;
    expect(saveActiveSetup(sw.state, { setup: SMW_FIXTURE_PLATE_PRESET.setup }).ok).toBe(false);
    expect(renameSetup(sw.state, SMW_FIXTURE_PLATE_SETUP_ID, 'Nope').ok).toBe(false);
    expect(deleteSetup(sw.state, SMW_FIXTURE_PLATE_SETUP_ID).ok).toBe(false);

    // Save As custom copy with editable Z = 12 mm and metric M6 grid.
    const saved = saveSetupAs(sw.state, 'Oak Relief Plate', {
      setup: {
        ...SMW_FIXTURE_PLATE_PRESET.setup,
        fixedSizeMm: { x: 306, y: 222, z: 12 },
      },
      materialId: 'wood-hard',
      fixturePreset: 'smw-plate',
      showPlateGrid: true,
      plateGridKind: 'metric-m6',
      clamps: '4 edge clamps',
      notes: 'Metric plate',
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.target.name).toBe('Oak Relief Plate');
    expect(saved.target.setup.fixedSizeMm?.z).toBe(12);

    // Duplicate & Rename.
    const dup = duplicateSetup(saved.state, saved.target.id);
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    expect(dup.target.name).toBe('Oak Relief Plate (Copy)');

    const ren = renameSetup(dup.state, dup.target.id, 'Walnut Plate');
    expect(ren.ok).toBe(true);
    if (!ren.ok) return;
    expect(ren.target.name).toBe('Walnut Plate');

    // Update active setup in place via Save.
    const upd = saveActiveSetup(ren.state, {
      setup: { ...ren.target.setup, safeZMm: 9 },
      notes: 'Updated note',
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;
    expect(upd.target.setup.safeZMm).toBe(9);
    expect(upd.target.notes).toBe('Updated note');

    // Persist and reload cleanly.
    persistSavedSetups('proj-b', upd.state);
    clearSavedSetupsMemoryCacheForTests();
    const reloaded = ensureSavedSetupsInitialized({ projectId: 'proj-b', cam });
    expect(reloaded.migrated).toBe(false);
    expect(reloaded.activeSetupId).toBe(upd.target.id);
    expect(reloaded.setups.some((s) => s.name === 'Walnut Plate')).toBe(true);
    expect(reloaded.setups.some((s) => s.id === SMW_FIXTURE_PLATE_SETUP_ID)).toBe(true);

    // Delete user setup.
    const del = deleteSetup(reloaded, upd.target.id);
    expect(del.ok).toBe(true);
    if (!del.ok) return;
    expect(del.state.setups.some((s) => s.id === upd.target.id)).toBe(false);
  });

  it('reports SMW 306 x 222 mm exceeding Carvera Air 300 x 200 travel as informational only', () => {
    const info = getStockTravelInfo(
      {
        min: { x: -153, y: -111, z: 0 },
        max: { x: 153, y: 111, z: 18 },
        wcsOriginMm: { x: 0, y: 0, z: 18 },
      },
      'carvera-air',
    );
    expect(info.exceeds).toBe(true);
    expect(info.stockX).toBe(306);
    expect(info.stockY).toBe(222);
    expect(info.travelX).toBe(300);
    expect(info.travelY).toBe(200);
  });

  it('keeps working via memory fallback when localStorage throws', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
      configurable: true,
      writable: true,
    });
    const cam = makeCam();
    const init = ensureSavedSetupsInitialized({ projectId: 'proj-mem', cam });
    expect(init.migrated).toBe(true);
    const reloaded = ensureSavedSetupsInitialized({ projectId: 'proj-mem', cam });
    expect(reloaded.migrated).toBe(false);
    expect(reloaded.activeSetupId).toBe(CURRENT_PRESERVED_SETUP_ID);
  });
});
