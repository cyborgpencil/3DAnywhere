import type { Page } from '@playwright/test';
import type { CameraState } from '@3da/core';

export type CameraFrame = { readonly t: number; readonly camera: CameraState };

type FrameRecorder = { frames: CameraFrame[]; running: boolean };

/**
 * Records the harness camera on every animation frame while `action` runs and for `afterMs` more.
 * Sampling inside the page keeps short (200 ms) snaps measurable on slow CI runners.
 */
export async function recordCameraFrames(
  page: Page,
  action: () => Promise<void>,
  afterMs = 600,
): Promise<readonly CameraFrame[]> {
  const state = await page.getByTestId('test-harness-state').elementHandle();
  try {
    await page.evaluate((el) => {
      const host = window as unknown as { __3daCameraFrames?: FrameRecorder };
      const recorder: FrameRecorder = { frames: [], running: true };
      host.__3daCameraFrames = recorder;
      const sample = (t: number): void => {
        const text = el.textContent;
        if (text !== '') {
          const parsed = JSON.parse(text) as { camera: CameraState };
          recorder.frames.push({ t, camera: parsed.camera });
        }
      };
      // Baseline before the action, so an instant jump still shows up as one change.
      sample(performance.now());
      const tick = (t: number): void => {
        if (!recorder.running) return;
        sample(t);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, state);
    await action();
    await page.waitForTimeout(afterMs);
  } finally {
    await state.dispose();
  }
  return page.evaluate(() => {
    const host = window as unknown as { __3daCameraFrames?: FrameRecorder };
    const recorder = host.__3daCameraFrames;
    if (!recorder) return [];
    recorder.running = false;
    return recorder.frames;
  });
}

/** Polls the harness until the camera stops moving (a running snap has finished). */
export async function settledCamera(
  read: () => Promise<{ readonly camera: CameraState }>,
  timeoutMs = 3000,
): Promise<CameraState> {
  const started = Date.now();
  let previous = (await read()).camera;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 60));
    const current = (await read()).camera;
    if (JSON.stringify(current) === JSON.stringify(previous)) return current;
    if (Date.now() - started > timeoutMs) throw new Error('Camera did not settle.');
    previous = current;
  }
}

function samePosition(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x === b.position.x && a.position.y === b.position.y && a.position.z === b.position.z
  );
}

/** Frames where the camera position differs from the previous frame. */
export function changedFrames(frames: readonly CameraFrame[]): readonly CameraFrame[] {
  return frames.filter((frame, index) => {
    const previous = frames[index - 1];
    return previous !== undefined && !samePosition(previous.camera, frame.camera);
  });
}

/** Straight-line distance between two camera positions. */
export function positionDistance(a: CameraState, b: CameraState): number {
  return Math.hypot(
    a.position.x - b.position.x,
    a.position.y - b.position.y,
    a.position.z - b.position.z,
  );
}
