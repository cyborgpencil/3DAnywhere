import {
  Component,
  Fragment,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactElement,
  type ReactNode,
} from 'react';
import { isFeatureEnabled } from '@3da/core';
import { scrubCrashText } from '@3da/io';
import { PanelErrorCard, type PanelErrorPlacement } from '@3da/ui';
import {
  copyCrashErrorReport,
  flushRegisteredAutosave,
  recordBoundaryCrash,
} from './crashLogService';
import {
  clearForcedPanelCrash,
  getForcedPanelCrash,
  subscribePanelCrashTriggers,
} from './panelCrashTrigger';

export type PanelErrorBoundaryProps = {
  readonly boundaryId: string;
  readonly panelLabel: string;
  readonly placement?: PanelErrorPlacement | undefined;
  readonly onFlushAutosave?: (() => Promise<void> | void) | undefined;
  readonly onResetPanel?: (() => void) | undefined;
  readonly modeLabel?: string | undefined;
  readonly children: ReactNode;
};

type BoundaryState = {
  readonly hasError: boolean;
  readonly message: string;
  readonly reloading: boolean;
  readonly copyStatus: string | null;
  readonly resetEpoch: number;
};

function PanelCrashProbe({ boundaryId }: { readonly boundaryId: string }): null {
  const forcedMessage = useSyncExternalStore(
    subscribePanelCrashTriggers,
    () => getForcedPanelCrash(boundaryId),
    () => null,
  );
  if (forcedMessage !== null) {
    throw new Error(forcedMessage);
  }
  return null;
}

class PanelErrorBoundaryInner extends Component<PanelErrorBoundaryProps, BoundaryState> {
  private mounted = false;

  override state: BoundaryState = {
    hasError: false,
    message: '',
    reloading: false,
    copyStatus: null,
    resetEpoch: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return {
      hasError: true,
      reloading: false,
      copyStatus: null,
      message: scrubCrashText(error.message || error.name || 'Unexpected error') || 'Render error',
    };
  }

  override componentDidMount(): void {
    this.mounted = true;
  }

  override componentWillUnmount(): void {
    this.mounted = false;
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    void recordBoundaryCrash({
      boundaryId: this.props.boundaryId,
      error,
      componentStack: info.componentStack ?? undefined,
    });
  }

  private readonly handleReload = (): void => {
    if (this.state.reloading) return;
    this.setState({ reloading: true });
    void flushRegisteredAutosave(this.props.onFlushAutosave).finally(() => {
      clearForcedPanelCrash(this.props.boundaryId);
      try {
        this.props.onResetPanel?.();
      } catch {
        // Panel reset hooks must not block remount recovery.
      }
      if (!this.mounted) return;
      this.setState((prev) => ({
        hasError: false,
        message: '',
        reloading: false,
        copyStatus: null,
        resetEpoch: prev.resetEpoch + 1,
      }));
    });
  };

  private readonly handleCopyReport = (): void => {
    void copyCrashErrorReport({ mode: this.props.modeLabel ?? this.props.boundaryId }).then(
      ({ copied }) => {
        if (!this.mounted) return;
        this.setState({ copyStatus: copied ? 'Copied' : 'Copy unavailable' });
      },
    );
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <PanelErrorCard
          boundaryId={this.props.boundaryId}
          panelLabel={this.props.panelLabel}
          errorMessage={this.state.message}
          placement={this.props.placement}
          reloading={this.state.reloading}
          copyStatus={this.state.copyStatus}
          onReload={this.handleReload}
          onCopyReport={this.handleCopyReport}
        />
      );
    }
    return (
      <Fragment key={this.state.resetEpoch}>
        <PanelCrashProbe boundaryId={this.props.boundaryId} />
        {this.props.children}
      </Fragment>
    );
  }
}

/**
 * Isolates rendering errors per panel group or mode workspace behind `crashContainment`,
 * recording scrubbed entries in the local IndexedDB crash log and flushing autosave on reload.
 */
export function PanelErrorBoundary(props: PanelErrorBoundaryProps): ReactElement {
  if (!isFeatureEnabled('crashContainment')) {
    return <>{props.children}</>;
  }
  return <PanelErrorBoundaryInner {...props} />;
}
