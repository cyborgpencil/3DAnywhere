import { useSyncExternalStore, type ReactElement } from 'react';
import { LazyPickChipView } from '../panels/LazyPanels';
import type { AppRuntime } from '../runtime';

/** The label that follows the pointer (or sits above a held finger) over a lit element. */
export function PickChipLayer({ runtime }: { readonly runtime: AppRuntime }): ReactElement | null {
  const chip = useSyncExternalStore(
    runtime.pickState.subscribe,
    runtime.pickState.getSnapshot,
  ).chip;
  return chip ? <LazyPickChipView x={chip.x} y={chip.y} text={chip.text} /> : null;
}
