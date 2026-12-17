import type { ReactNode } from 'react';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';

/** Adapts screen props when Measure Mode (Alt+9) is active: Measure rail, pill context and photo workspace. */
export function withMeasureModeScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly activeToolLabel?: string | null | undefined;
    readonly viewChrome: ReactNode;
  },
>(
  screenProps: T,
  measureMode: {
    readonly active: boolean;
    readonly activeTool: string | null;
    readonly railActions: readonly LeftRailPartAction[];
    readonly renderChrome: () => ReactNode;
  },
): T {
  if (!measureMode.active) return screenProps;
  const chrome = measureMode.renderChrome();
  return {
    ...screenProps,
    uiMode: 'measure',
    contextName: 'Measure',
    modeActions: measureMode.railActions,
    activeToolLabel: measureMode.activeTool ?? screenProps.activeToolLabel,
    viewChrome: chrome ? (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="measure-workspace"
          panelLabel="Measure workspace"
          placement="workspace"
          modeLabel="measure"
          onResetPanel={() => {
            resetRegisteredMode('measure');
          }}
        >
          {chrome}
        </PanelErrorBoundary>
      </>
    ) : (
      screenProps.viewChrome
    ),
  };
}
