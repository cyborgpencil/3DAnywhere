import type { SketchNode } from './types';

export type SketchSpace = '2d' | '3d';

export type Sketch3DConstraintKind = 'along-x' | 'along-y' | 'along-z' | 'on-plane';

export type Sketch3DDimensionKind = 'distance-z';

/** True when a document node or sketch is a full 3D off-plane sketch (`space === '3d'`). */
export function is3DSketch(
  node: { readonly kind?: string; readonly space?: SketchSpace | undefined } | null | undefined,
): node is SketchNode & { readonly space: '3d' } {
  return node != null && (node.kind === undefined || node.kind === 'sketch') && node.space === '3d';
}
