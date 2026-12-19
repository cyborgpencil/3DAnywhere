import { describe, expect, it } from 'vitest';
import {
  CAM_SHOW_MILL_HEAD_STORAGE_KEY,
  SIM_SPEED_MAX,
  SIM_SPEED_MIN,
  SIM_SPEED_PRESETS,
  SIM_TICK_MS,
  advanceSimProgress,
  clampSimSpeed,
  formatFullPlay,
  formatSimSpeed,
  fullPlayDurationMs,
  loadSimSpeed,
  readShowMillHeadPref,
  saveSimSpeed,
  simSliderToSpeed,
  simSpeedToSlider,
  writeShowMillHeadPref,
} from './camSimPlayback';

function memoryStore(): {
  getItem: (k: string) => string | null;
  setItem: (k: string, v: string) => void;
} {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, v);
    },
  };
}

describe('camSimPlayback', () => {
  it('clamps speed to 0.05x..4x and rejects non-finite input', () => {
    expect(clampSimSpeed(0.001)).toBe(SIM_SPEED_MIN);
    expect(clampSimSpeed(99)).toBe(SIM_SPEED_MAX);
    expect(clampSimSpeed(Number.NaN)).toBe(1);
  });

  it('maps every preset through the log slider and back unchanged', () => {
    for (const p of SIM_SPEED_PRESETS) {
      expect(simSliderToSpeed(simSpeedToSlider(p))).toBe(p);
    }
    expect(simSpeedToSlider(SIM_SPEED_MIN)).toBe(0);
    expect(simSpeedToSlider(SIM_SPEED_MAX)).toBe(100);
    expect(simSliderToSpeed(0)).toBe(SIM_SPEED_MIN);
  });

  it('full play at the slowest speed lasts at least 10 seconds', () => {
    expect(fullPlayDurationMs(SIM_SPEED_MIN)).toBeGreaterThanOrEqual(10_000);
    expect(fullPlayDurationMs(0.1)).toBeGreaterThanOrEqual(10_000);
    expect(fullPlayDurationMs(1)).toBeLessThan(fullPlayDurationMs(0.5));
  });

  it('advances in small steps and reaches the end after the full duration', () => {
    let p = 0;
    let ticks = 0;
    let done = false;
    while (!done && ticks < 100_000) {
      const r = advanceSimProgress(p, SIM_TICK_MS, SIM_SPEED_MIN);
      expect(r.next01 - p).toBeLessThan(0.01);
      p = r.next01;
      done = r.done;
      ticks += 1;
    }
    expect(done).toBe(true);
    expect(ticks * SIM_TICK_MS).toBeGreaterThanOrEqual(10_000);
  });

  it('restarts from the beginning when played at 100 percent', () => {
    const r = advanceSimProgress(1, SIM_TICK_MS, 1);
    expect(r.next01).toBeLessThan(0.05);
    expect(r.done).toBe(false);
  });

  it('formats speed and duration labels', () => {
    expect(formatSimSpeed(0.25)).toBe('0.25x');
    expect(formatSimSpeed(4)).toBe('4x');
    expect(formatFullPlay(0.25)).toBe('about 20 s');
    expect(formatFullPlay(2)).toBe('about 2.5 s');
  });

  it('remembers the speed for the session and tolerates bad stored values', () => {
    const store = memoryStore();
    expect(loadSimSpeed(store)).toBe(1);
    saveSimSpeed(0.25, store);
    expect(loadSimSpeed(store)).toBe(0.25);
    store.setItem('3da.cam.simSpeed', 'banana');
    expect(loadSimSpeed(store)).toBe(1);
    expect(loadSimSpeed(null)).toBe(1);
  });

  it('defaults show mill head and holder preference to true and persists false', () => {
    const store = memoryStore();
    expect(CAM_SHOW_MILL_HEAD_STORAGE_KEY).toBe('3da.cam.showMillHeadAndHolder.v1');
    expect(readShowMillHeadPref(store)).toBe(true);
    writeShowMillHeadPref(false, store);
    expect(readShowMillHeadPref(store)).toBe(false);
    writeShowMillHeadPref(true, store);
    expect(readShowMillHeadPref(store)).toBe(true);
    expect(readShowMillHeadPref(null)).toBe(true);
  });
});
