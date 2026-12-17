import type { ReactElement } from 'react';
import type { MeasureHostPorts } from '../hostPorts';
import type { MeasureStore } from '../measureStore';
import type { MeasureState } from '../measureTypes';
import { FloorHeightSection } from './FloorHeightSection';
import { LaserMeterSection } from './LaserMeterSection';
import { LiveArSection } from './LiveArSection';
import { MultiPhotoCheckSection } from './MultiPhotoCheckSection';

export type MeasureExtrasSectionProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly lastMeasureMm: number | null;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

/** Phase 3 extras container: Live AR, Multi-photo scale check, Floor height, and BLE laser meter. */
export function MeasureExtrasSection(props: MeasureExtrasSectionProps): ReactElement {
  const { store, state, lastMeasureMm, ports, onToast } = props;
  return (
    <>
      <h3 className="meas-step">4 AR &amp; Extras</h3>
      <LiveArSection store={store} ports={ports} onToast={onToast} />
      <MultiPhotoCheckSection
        store={store}
        state={state}
        lastMeasureMm={lastMeasureMm}
        ports={ports}
        onToast={onToast}
      />
      <FloorHeightSection store={store} state={state} ports={ports} onToast={onToast} />
      <LaserMeterSection store={store} ports={ports} onToast={onToast} />
    </>
  );
}
