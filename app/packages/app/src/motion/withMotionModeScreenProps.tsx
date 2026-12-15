import type { ReactNode } from 'react';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';

/** Adapts screen props when Motion Mode (Alt+7) is active: Motion rail, pill context and chrome. */
export function withMotionModeScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly activeToolLabel?: string | null | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(
  screenProps: T,
  motionMode: {
    readonly active: boolean;
    readonly previewActive?: boolean;
    readonly activeTool: string | null;
    readonly railActions: readonly LeftRailPartAction[];
    readonly renderChrome: () => ReactNode;
    readonly renderPreviewChrome?: () => ReactNode;
  },
): T {
  if (!motionMode.active) {
    if (!motionMode.previewActive) return screenProps;
    const preview = motionMode.renderPreviewChrome?.();
    if (!preview) return screenProps;
    return {
      ...screenProps,
      viewChrome: (
        <>
          {screenProps.viewChrome}
          {preview}
        </>
      ),
    };
  }
  const chrome = motionMode.renderChrome();
  const toolLabel = motionMode.activeTool
    ? motionMode.activeTool.charAt(0).toUpperCase() + motionMode.activeTool.slice(1)
    : null;
  return {
    ...screenProps,
    uiMode: 'motion',
    contextName: 'Motion',
    modeActions: motionMode.railActions,
    activeToolLabel: toolLabel ?? screenProps.activeToolLabel,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || motionMode.activeTool !== null,
    viewChrome: chrome ? (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="motion-workspace"
          panelLabel="Motion workspace"
          placement="workspace"
          modeLabel="motion"
          onResetPanel={() => {
            resetRegisteredMode('motion');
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
