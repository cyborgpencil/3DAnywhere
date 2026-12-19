import type { ReactNode } from 'react';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';

/** Adapts screen props when Render Mode (`Alt+0`) is active: Render rail, context pill, and lazy panels. */
export function withRenderModeScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(
  screenProps: T,
  renderMode: {
    readonly active: boolean;
    readonly panel: 'lighting' | 'material' | 'stage' | null;
    readonly cleanView: boolean;
    readonly railActions: readonly LeftRailPartAction[];
    readonly renderChrome: () => ReactNode;
  },
): T {
  if (!renderMode.active) return screenProps;
  const chrome = renderMode.renderChrome();
  return {
    ...screenProps,
    uiMode: 'render',
    contextName: 'Render',
    modeActions: renderMode.railActions,
    toolPanelOpen:
      Boolean(screenProps.toolPanelOpen) || (!renderMode.cleanView && renderMode.panel !== null),
    viewChrome: chrome ? (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="render-workspace"
          panelLabel="Render Mode"
          placement="workspace"
          modeLabel="render"
          onResetPanel={() => {
            resetRegisteredMode('render');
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
