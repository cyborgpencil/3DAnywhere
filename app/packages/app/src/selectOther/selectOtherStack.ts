import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { SelectOtherRow } from '@3da/ui';
import { solidRefLabel } from './labels';

/** What picking a Select other row does. */
export type SelectOtherTarget =
  | { readonly type: 'solid'; readonly ref: ModelSelectionRef }
  | { readonly type: 'ghost-sketch'; readonly sketchId: string }
  | { readonly type: 'sketch-entity'; readonly entityId: string };

export type SelectOtherEntry = SelectOtherRow & { readonly target: SelectOtherTarget };

/** The pieces the stack is built from; the caller does the hit-testing. */
export type SelectOtherHits = {
  readonly uiMode: 'sketch' | 'part';
  /** Bodies under the pointer, front to back, from `pickWorldSolidStack` (ghosts included). */
  readonly solidHits: readonly ModelSelectionRef[];
  readonly solids: readonly WorldSolidMesh[];
  /** Ghost sketches under the pointer, nearest first (Part mode). */
  readonly ghostSketchIds: readonly string[];
  /** The open sketch's entity under the pointer (Sketch mode), if any. */
  readonly sketchEntity: { readonly id: string; readonly label: string } | null;
  readonly bodyName: (solid: WorldSolidMesh) => string;
  readonly sketchName: (sketchId: string) => string;
};

/**
 * The Select other list (frame `mt-13`): objects in the active mode first, then ghosts front to
 * back. Part mode: bodies, then ghost sketches. Sketch mode: the open sketch's entity, then
 * the ghost bodies. Hidden objects never appear: they are not in the hit lists at all.
 */
export function buildSelectOtherStack(hits: SelectOtherHits): SelectOtherEntry[] {
  const solidEntries = hits.solidHits.map((ref, index): SelectOtherEntry => {
    const solid = hits.solids.find((item) => item.handleId === ref.handleId);
    return {
      key: `solid-${String(index)}`,
      label: solidRefLabel(ref, hits.solids, hits.bodyName),
      tag: solid?.ghost ? 'ghost' : undefined,
      target: { type: 'solid', ref },
    };
  });
  const ghostSketches = hits.ghostSketchIds.map((id): SelectOtherEntry => ({
    key: `ghost-sketch-${id}`,
    label: `${hits.sketchName(id)} · sketch`,
    tag: 'ghost',
    target: { type: 'ghost-sketch', sketchId: id },
  }));
  if (hits.uiMode === 'part') return [...solidEntries, ...ghostSketches];
  const entity: SelectOtherEntry[] = hits.sketchEntity
    ? [
        {
          key: `entity-${hits.sketchEntity.id}`,
          label: hits.sketchEntity.label,
          tag: 'editing',
          target: { type: 'sketch-entity', entityId: hits.sketchEntity.id },
        },
      ]
    : [];
  return [...entity, ...solidEntries];
}
