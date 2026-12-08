import { useSyncExternalStore, type ReactElement } from 'react';
import type { UnitSettings } from '@3da/core';
import { MeasureCard } from '@3da/ui';
import { formatMeasureReadout, measurementRowLabel, pendingPrompt } from './measureTwoPoint';
import type { TwoPointStore } from './measureTwoPointStore';

export type MeasureCardHostProps = {
  readonly store: TwoPointStore;
  readonly units?: UnitSettings | undefined;
};

/** Connects the Measure card to the 2-point store (formats the readout and list rows). */
export function MeasureCardHost(props: MeasureCardHostProps): ReactElement {
  const { store, units } = props;
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { pending } = state;
  const readout =
    pending.a !== null && pending.b !== null
      ? formatMeasureReadout(pending.a, pending.b, units)
      : null;
  return (
    <MeasureCard
      mode={state.mode}
      snap={state.snap}
      readout={readout}
      prompt={pendingPrompt(pending)}
      canSave={readout !== null}
      rows={state.saved.items.map((item) => ({
        id: item.id,
        label: measurementRowLabel(item, units),
        visible: item.visible,
      }))}
      onMode={store.setMode}
      onToggleSnap={store.toggleSnapEnabled}
      onToggleChip={store.toggleSnapChip}
      onSave={() => {
        store.save();
      }}
      onToggleRow={store.toggleVisible}
      onDeleteRow={store.remove}
      onClearAll={store.clearAll}
    />
  );
}
