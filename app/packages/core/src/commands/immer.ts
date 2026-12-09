import {
  applyPatches,
  castDraft,
  enablePatches,
  produceWithPatches,
  type Draft,
  type Objectish,
  type Patch,
} from 'immer';

let patchesEnabled = false;

function ensurePatches(): void {
  if (!patchesEnabled) {
    enablePatches();
    patchesEnabled = true;
  }
}

export type { Draft, Objectish, Patch };
export { castDraft };

/** Runs an Immer recipe and returns the next state alongside forward and inverse patches. */
export function produceStatePatches<T extends Objectish>(
  base: T,
  recipe: (draft: Draft<T>) => void,
): readonly [T, readonly Patch[], readonly Patch[]] {
  ensurePatches();
  const [nextState, patches, inversePatches] = produceWithPatches(base, recipe);
  return [nextState, patches, inversePatches];
}

/** Applies Immer patches (forward or inverse) to produce an updated immutable state. */
export function applyStatePatches<T extends Objectish>(base: T, patches: readonly Patch[]): T {
  ensurePatches();
  return applyPatches(base, patches);
}
