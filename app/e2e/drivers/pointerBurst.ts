import type { Locator } from '@playwright/test';

/** Dispatches a single-frame burst of 30 orbit pointer moves directly on a canvas element. */
export async function dispatchOrbitPointerBurst(
  canvas: Locator,
  center: { readonly x: number; readonly y: number },
  kind: 'mouse' | 'touch',
): Promise<void> {
  await canvas.evaluate(
    (el, opts) => {
      const dispatch = (type: string, x: number, y: number, buttons: number) => {
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: opts.kind,
            isPrimary: true,
            button: opts.kind === 'mouse' ? 1 : 0,
            buttons,
            clientX: x,
            clientY: y,
          }),
        );
      };
      dispatch('pointerdown', opts.x, opts.y, opts.kind === 'mouse' ? 4 : 1);
      for (let i = 1; i <= 30; i += 1) {
        dispatch(
          'pointermove',
          opts.x + i * 3,
          opts.y + Math.round(Math.sin(i / 4) * 15),
          opts.kind === 'mouse' ? 4 : 1,
        );
      }
      dispatch('pointerup', opts.x + 90, opts.y, 0);
    },
    { x: center.x, y: center.y, kind },
  );
}
