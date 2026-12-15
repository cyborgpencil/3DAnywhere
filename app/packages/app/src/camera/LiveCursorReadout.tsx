import { useSyncExternalStore, type ReactElement } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { AppRuntime } from '../runtime';
import { formatCursorReadout } from '../useRailAndViewChrome';

/** Isolated bottom-bar cursor readout so view/hover telemetry never re-renders the App root. */
export function LiveCursorReadout(props: {
  readonly runtime: AppRuntime;
  readonly units: ProjectDocument['units'];
  readonly hidden: boolean;
}): ReactElement | null {
  const lastHoverMm = useSyncExternalStore(
    props.runtime.subscribeCounts,
    () => props.runtime.getHarnessCounts().lastHoverMm,
  );
  const device = useSyncExternalStore(
    props.runtime.subscribeInputDevice,
    props.runtime.getLastInputDevice,
  );
  const text = formatCursorReadout(device, lastHoverMm, props.units, props.hidden);
  return text ? (
    <span className="bottom-tabs__cursor" data-testid="cursor-readout">
      {text}
    </span>
  ) : null;
}
