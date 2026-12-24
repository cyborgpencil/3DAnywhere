import { useRef } from 'react';
import type { ParametricObjectDefinition, ParametricValues } from '@3da/core';

export type LastValidGhostValues = {
  readonly lBracket: ParametricValues | null;
  readonly hook: ParametricValues | null;
  readonly hoseAdapter: ParametricValues | null;
  readonly tophat: ParametricValues | null;
};

/** Remembers the last values that produced a valid plan so overlays stay on the visible ghost. */
export function useLastValidGhostValues(
  def: ParametricObjectDefinition,
  values: ParametricValues,
  valid: boolean,
): LastValidGhostValues {
  const lBracket = useRef<ParametricValues | null>(null);
  const hook = useRef<ParametricValues | null>(null);
  const hoseAdapter = useRef<ParametricValues | null>(null);
  const tophat = useRef<ParametricValues | null>(null);
  if (valid) {
    if (def.generator === 'l-bracket') lBracket.current = values;
    if (def.generator === 'hook') hook.current = values;
    if (def.generator === 'vevor-hose-adapter-6in') hoseAdapter.current = values;
    if (def.generator === 'tophat-bracket') tophat.current = values;
  }
  return {
    lBracket: lBracket.current,
    hook: hook.current,
    hoseAdapter: hoseAdapter.current,
    tophat: tophat.current,
  };
}
