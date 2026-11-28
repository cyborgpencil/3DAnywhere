import {
  applyPatches,
  castDraft,
  enablePatches,
  produceWithPatches,
  type Draft,
  type Objectish,
  type Patch,
} from 'immer';

enablePatches();

export type { Draft, Objectish, Patch };
export { castDraft };

/** Runs an Immer recipe and returns the next state alongside forward and inverse patches. */
export function produceStatePatches<T extends Objectish>(
  base: T,
  recipe: (draft: Draft<T>) => void,
): readonly [T, readonly Patch[], readonly Patch[]] {
  const [nextState, patches, inversePatches] = produceWithPatches(base, recipe);
  return [nextState, patches, inversePatches];
}

/** Applies Immer patches (forward or inverse) to produce an updated immutable state. */
export function applyStatePatches<T extends Objectish>(base: T, patches: readonly Patch[]): T {
  return applyPatches(base, patches);
}
