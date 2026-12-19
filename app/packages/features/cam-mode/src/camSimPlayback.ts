/** Playback speed model shared by the 3D stock simulation and the 4th-axis cylinder simulation. */

/** Speed presets shown as pills (multiples of the 1x reference speed). */
export const SIM_SPEED_PRESETS: readonly number[] = [0.1, 0.25, 0.5, 1, 2, 4];

export const SIM_SPEED_MIN = 0.05;
export const SIM_SPEED_MAX = 4;
export const SIM_SPEED_DEFAULT = 1;

/** A full 0 to 100 percent playback lasts this long at 1x. */
export const SIM_BASE_FULL_PLAY_MS = 5000;

/** Wall-clock gap between playback ticks (small steps keep slow playback smooth). */
export const SIM_TICK_MS = 100;

/** A restart after reaching the end begins here (matches the older Play behaviour). */
export const SIM_RESTART_PROGRESS01 = 0;

const SESSION_KEY = '3da.cam.simSpeed';

export function clampSimSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return SIM_SPEED_DEFAULT;
  return Math.min(SIM_SPEED_MAX, Math.max(SIM_SPEED_MIN, speed));
}

/** Slider position 0..100 on a log scale from `SIM_SPEED_MIN` to `SIM_SPEED_MAX`. */
export function simSpeedToSlider(speed: number): number {
  const s = clampSimSpeed(speed);
  const t = Math.log(s / SIM_SPEED_MIN) / Math.log(SIM_SPEED_MAX / SIM_SPEED_MIN);
  return Math.round(t * 100);
}

/** Inverse of `simSpeedToSlider`; snaps to a preset when within a few percent. */
export function simSliderToSpeed(slider: number): number {
  const t = Math.min(100, Math.max(0, slider)) / 100;
  const raw = SIM_SPEED_MIN * Math.pow(SIM_SPEED_MAX / SIM_SPEED_MIN, t);
  for (const p of SIM_SPEED_PRESETS) {
    if (Math.abs(raw - p) / p < 0.03) return p;
  }
  return clampSimSpeed(Number(raw.toFixed(3)));
}

export function formatSimSpeed(speed: number): string {
  const s = clampSimSpeed(speed);
  const text = s >= 1 ? String(Number(s.toFixed(2))) : String(Number(s.toFixed(3)));
  return `${text}x`;
}

/** Duration of one full 0 to 100 percent playback at the given speed. */
export function fullPlayDurationMs(speed: number): number {
  return SIM_BASE_FULL_PLAY_MS / clampSimSpeed(speed);
}

export function formatFullPlay(speed: number): string {
  const sec = fullPlayDurationMs(speed) / 1000;
  return sec >= 10 ? `about ${String(Math.round(sec))} s` : `about ${sec.toFixed(1)} s`;
}

/** Progress after `dtMs` of wall-clock time at `speed`. Starts over when already at the end. */
export function advanceSimProgress(
  cur01: number,
  dtMs: number,
  speed: number,
): { readonly next01: number; readonly done: boolean } {
  const start = cur01 >= 1 ? SIM_RESTART_PROGRESS01 : Math.max(0, cur01);
  const step = (Math.max(0, dtMs) / SIM_BASE_FULL_PLAY_MS) * clampSimSpeed(speed);
  const next01 = Math.min(1, Number((start + step).toFixed(5)));
  return { next01, done: next01 >= 1 };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function sessionStore(): StorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Speed remembered for this browser session (default 1x). */
export function loadSimSpeed(store: StorageLike | null = sessionStore()): number {
  if (!store) return SIM_SPEED_DEFAULT;
  try {
    const raw = store.getItem(SESSION_KEY);
    return raw === null ? SIM_SPEED_DEFAULT : clampSimSpeed(Number(raw));
  } catch {
    return SIM_SPEED_DEFAULT;
  }
}

export function saveSimSpeed(speed: number, store: StorageLike | null = sessionStore()): void {
  if (!store) return;
  try {
    store.setItem(SESSION_KEY, String(clampSimSpeed(speed)));
  } catch {
    // Storage may be blocked; the in-memory speed still applies.
  }
}

export const CAM_SHOW_MILL_HEAD_STORAGE_KEY = '3da.cam.showMillHeadAndHolder.v1';

function localStore(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Whether to show the spindle head, nose, carriage, and tool holder in CAM sim (default true). */
export function readShowMillHeadPref(store: StorageLike | null = localStore()): boolean {
  if (!store) return true;
  try {
    const raw = store.getItem(CAM_SHOW_MILL_HEAD_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function writeShowMillHeadPref(
  show: boolean,
  store: StorageLike | null = localStore(),
): void {
  if (!store) return;
  try {
    store.setItem(CAM_SHOW_MILL_HEAD_STORAGE_KEY, show ? '1' : '0');
  } catch {
    // Storage may be blocked; in-memory preference still applies.
  }
}
