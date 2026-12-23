import type { ReactNode } from 'react';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';

/** Adapts screen props when Electronics Mode is active: Electronics rail, pill context, and schematic workspace. */
export function withElectronicsModeScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly activeToolLabel?: string | null | undefined;
    readonly viewChrome: ReactNode;
  },
>(
  screenProps: T,
  electronicsMode: {
    readonly active: boolean;
    readonly activeToolLabel: string | null;
    readonly railActions: readonly LeftRailPartAction[];
    readonly renderChrome: () => ReactNode;
  },
): T {
  if (!electronicsMode.active) return screenProps;
  const chrome = electronicsMode.renderChrome();
  return {
    ...screenProps,
    uiMode: 'electronics',
    contextName: 'Electronics',
    modeActions: electronicsMode.railActions,
    activeToolLabel: electronicsMode.activeToolLabel ?? screenProps.activeToolLabel,
    viewChrome: chrome ? (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="electronics-workspace"
          panelLabel="Electronics workspace"
          placement="workspace"
          modeLabel="electronics"
          onResetPanel={() => {
            resetRegisteredMode('electronics');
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
