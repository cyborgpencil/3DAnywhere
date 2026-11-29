/** Places the cluster just below the top rail, right of the fold and left of the right rail. */
export function getViewCubeLayout(viewport: { readonly width: number; readonly height: number }): {
  readonly cubeX: number;
  readonly cubeY: number;
} {
  const rightRailLeft = Math.max(12, viewport.width - 12 - 64);
  const cubeX = Math.min(618, Math.max(376 + 8, rightRailLeft - 8 - 52));
  const cubeY = 48;
  return { cubeX, cubeY };
}

export function px(value: number): string {
  return `${String(value)}px`;
}
