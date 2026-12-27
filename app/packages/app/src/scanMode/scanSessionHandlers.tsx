import type { ReactNode } from 'react';
import type { NodeId, ProjectDocument, ScanNode } from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { ScanToolId } from './scanModeFeature';

export type ScanModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly showToast: ShowToast;
  readonly onExitToSketch: (sketchId: NodeId) => void;
  readonly onOpenPartsTool?:
    | ((
        tool:
          | 'extrude'
          | 'revolve'
          | 'hole'
          | 'bridge'
          | 'loft'
          | 'fillet'
          | 'boolean'
          | 'sweep'
          | 'shell'
          | 'split'
          | 'mirror-body'
          | 'circular-pattern'
          | 'pattern',
      ) => void)
    | undefined;
};

/** Adapts screen props when Scan Mode (Alt+5) is active. */
export function withScanModeScreenProps<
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
  scanMode: {
    readonly active: boolean;
    readonly activeTool: ScanToolId | null;
    readonly activeScan: ScanNode | null;
    readonly railActions: readonly LeftRailPartAction[];
    readonly renderChrome: () => ReactNode;
  },
): T {
  if (!scanMode.active) return screenProps;
  const chrome = scanMode.renderChrome();
  const toolLabel = scanMode.activeTool
    ? scanMode.activeTool.charAt(0).toUpperCase() + scanMode.activeTool.slice(1)
    : null;
  return {
    ...screenProps,
    uiMode: 'scan',
    contextName: scanMode.activeScan?.name ?? 'Scan 1',
    modeActions: scanMode.railActions,
    activeToolLabel: toolLabel ?? screenProps.activeToolLabel,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || scanMode.activeTool !== null,
    viewChrome: chrome ? (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="scan-workspace"
          panelLabel="Scan workspace"
          placement="workspace"
          modeLabel="scan"
          onResetPanel={() => {
            resetRegisteredMode('scan');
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
