export type SketchSpace = '2d' | '3d';

export type Sketch3DConstraintKind = 'along-x' | 'along-y' | 'along-z' | 'on-plane';

export type Sketch3DDimensionKind = 'distance-z';

/** True when a sketch is a full 3D off-plane sketch (`space === '3d'`). */
export function is3DSketch(
  sketch: { readonly space?: SketchSpace | undefined } | undefined,
): boolean {
  return sketch?.space === '3d';
}
