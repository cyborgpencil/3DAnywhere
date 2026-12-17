import { beforeEach, describe, expect, it } from 'vitest';
import {
  BUILT_IN_CALIBRATION_KITS,
  PHOTO_TRACE_KITS_STORAGE_KEY,
  buildFiducialLayoutForKit,
  deleteCalibrationKit,
  loadCalibrationKits,
  saveCalibrationKit,
} from './photoTraceCalibrationKits';

describe('photoTraceCalibrationKits', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
  });

  it('loads built-ins, saves caliper-verified custom kits cleanly, persists reload, and deletes custom kits', () => {
    const initial = loadCalibrationKits();
    expect(initial.length).toBe(BUILT_IN_CALIBRATION_KITS.length);
    expect(initial.some((k) => k.kind === 'scale-bar')).toBe(true);
    expect(initial.some((k) => k.kind === 'corner-tiles')).toBe(true);
    expect(initial.some((k) => k.kind === 'multi-shot-grid')).toBe(true);

    localStorage.setItem(PHOTO_TRACE_KITS_STORAGE_KEY, '{corrupt');
    expect(loadCalibrationKits().length).toBe(BUILT_IN_CALIBRATION_KITS.length);

    const { saved } = saveCalibrationKit({
      id: 'kit-caliper-test',
      name: 'Caliper Bar 150.25 mm',
      kind: 'scale-bar',
      barLengthMm: 150.25,
      markerSizeMm: 22,
    });
    expect(saved.builtIn).toBe(false);
    expect(saved.barLengthMm).toBe(150.25);
    expect(loadCalibrationKits().some((k) => k.id === 'kit-caliper-test')).toBe(true);

    const afterDelete = deleteCalibrationKit('kit-caliper-test');
    expect(afterDelete.some((k) => k.id === 'kit-caliper-test')).toBe(false);
  });

  it('builds consistent FiducialLayout coordinates for scale-bar, corner-tiles, and 3x2 multi-shot grids', () => {
    const mat = BUILT_IN_CALIBRATION_KITS.find((k) => k.kind === 'multi-shot-grid');
    if (!mat) throw new Error('missing multi-shot mat built-in');
    const matLayout = buildFiducialLayoutForKit(mat);
    expect(matLayout.widthMm).toBe(360);
    expect(matLayout.heightMm).toBe(200);
    expect(matLayout.layout.markers.length).toBe(6);
    expect(matLayout.layout.markers[0]?.id).toBe(0);
    expect(matLayout.layout.markers[5]?.id).toBe(5);

    const corners = BUILT_IN_CALIBRATION_KITS.find((k) => k.kind === 'corner-tiles');
    if (!corners) throw new Error('missing corner tiles built-in');
    const cornersLayout = buildFiducialLayoutForKit(corners);
    expect(cornersLayout.layout.markers.length).toBe(4);
    expect(cornersLayout.layout.markers[2]?.cornersMm[2].x).toBeCloseTo(240 - 15, 2);
  });
});
