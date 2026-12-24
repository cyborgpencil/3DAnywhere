import type { ScreenProjection } from './LBracketGhostOverlay';

/** Clamps a projected badge anchor into the visible viewport (clear of the inner-screen panel column). */
export function clampBadgePos(
  proj: ScreenProjection | null,
  viewport: { readonly width: number; readonly height: number },
  fallbackLeft: number,
  fallbackTop: number,
): { readonly left: number; readonly top: number } {
  const minLeft = viewport.width < 1000 && viewport.width >= 560 ? 382 : 8;
  const maxLeft = Math.max(minLeft, viewport.width - 180);
  const maxTop = Math.max(12, viewport.height - 44);
  const rawX = proj && proj.visible ? proj.x : fallbackLeft;
  const rawY = proj && proj.visible ? proj.y : fallbackTop;
  return {
    left: Math.min(Math.max(minLeft, rawX), maxLeft),
    top: Math.min(Math.max(12, rawY), maxTop),
  };
}
