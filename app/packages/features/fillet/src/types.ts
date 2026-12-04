import type { ChamferType, EdgeRef, FilletMode } from '@3da/core';

export type FilletFieldKey =
  'fillet-radius' | 'fillet-distance' | 'fillet-distance2' | 'fillet-angle';

export type FilletDraft = {
  readonly mode: FilletMode;
  readonly edges: readonly EdgeRef[];
  readonly radiusMm: number;
  readonly chamferType: ChamferType;
  readonly distanceMm: number;
  readonly distance2Mm: number;
  readonly angleDeg: number;
  readonly tangentChain: boolean;
};
