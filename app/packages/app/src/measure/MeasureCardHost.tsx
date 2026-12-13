import { useSyncExternalStore, type ReactElement } from 'react';
import {
  DEFAULT_DISPLAY_UNIT,
  DEFAULT_PRECISION_BY_UNIT,
  formatLength,
  type UnitSettings,
} from '@3da/core';
import { MeasureCard, type MeasureCardHoverTarget } from '@3da/ui';
import { useRefSnapMatch } from '../snap/refSnapStore';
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
  const snapMatch = useRefSnapMatch();
  const { pending } = state;
  const readout =
    pending.a !== null && pending.b !== null
      ? formatMeasureReadout(pending.a, pending.b, units)
      : null;
  const allowHover = state.mode !== 'two-point' || state.snap.enabled;
  const activeUnit = snapMatch?.unit ?? units?.displayUnit ?? DEFAULT_DISPLAY_UNIT;
  const activePrec =
    snapMatch?.precision ?? units?.precision ?? DEFAULT_PRECISION_BY_UNIT[activeUnit];
  const hoverTarget: MeasureCardHoverTarget | null =
    allowHover && snapMatch
      ? {
          label: snapMatch.target.label,
          coords: `${formatLength(snapMatch.target.worldMm.x, activeUnit, { precision: activePrec, includeUnit: false })}, ${formatLength(snapMatch.target.worldMm.y, activeUnit, { precision: activePrec, includeUnit: false })}, ${formatLength(snapMatch.target.worldMm.z, activeUnit, { precision: activePrec, includeUnit: false })} ${activeUnit}`,
        }
      : null;
  return (
    <MeasureCard
      mode={state.mode}
      snap={state.snap}
      readout={readout}
      prompt={pendingPrompt(pending)}
      hoverTarget={hoverTarget}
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
