import type { CamOperationKind } from '@3da/core';

const ROUGHING_KINDS: ReadonlySet<CamOperationKind> = new Set([
  'facing',
  'pocket-roughing',
  'adaptive-2d',
  'pocket-2d',
  'rest-2d',
]);

const FINISHING_KINDS: ReadonlySet<CamOperationKind> = new Set([
  'parallel-finishing',
  'waterline-finishing',
  'scallop-finishing',
  'pencil-finishing',
  'steep-shallow-finishing',
  'flowline-finishing',
  'contour-3d',
  'v-carve',
  'engrave',
  'chamfer-2d',
  'pcb-isolation',
]);

/** Stage order for multi-op G-code output: roughing (0), semi-finish (1), finishing (2), other (3). */
export function camOperationStageOrder(kind: CamOperationKind): number {
  if (ROUGHING_KINDS.has(kind)) return 0;
  if (kind === '3d-relief') return 1;
  if (FINISHING_KINDS.has(kind)) return 2;
  return 3;
}

/** Stable-sorts multi-op entries into roughing → semi-finish → finishing → other order. */
export function orderMultiOpEntries<
  T extends { readonly operation: { readonly kind: CamOperationKind } },
>(entries: readonly T[]): T[] {
  return entries
    .map((entry, idx) => ({ entry, idx, stage: camOperationStageOrder(entry.operation.kind) }))
    .sort((a, b) => (a.stage !== b.stage ? a.stage - b.stage : a.idx - b.idx))
    .map((item) => item.entry);
}
