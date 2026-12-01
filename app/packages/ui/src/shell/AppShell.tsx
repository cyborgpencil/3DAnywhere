import type { CSSProperties, ReactElement, ReactNode, Ref } from 'react';
import './tokens.css';
import './shell.css';
import { RecoveryPrompt, type RecoveryPromptProps } from './RecoveryPrompt';
import { StorageFullBanner, type StorageFullBannerProps } from './StorageFullBanner';
import { UpdatePrompt, type UpdatePromptProps } from './UpdatePrompt';

export type AppShellProps = {
  readonly kernelStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly nodeSizeScale?: number | undefined;
  readonly updatePrompt?: UpdatePromptProps | undefined;
  readonly recoveryPrompt?: RecoveryPromptProps | undefined;
  readonly storageFullBanner?: StorageFullBannerProps | undefined;
  readonly canvasRef?: Ref<HTMLDivElement> | undefined;
  readonly canvasContent?: ReactNode | undefined;
  readonly children?: ReactNode | undefined;
};

/** Full-screen graphite canvas shell shared by inner-screen and desktop layouts. */
export function AppShell({
  kernelStatus = 'idle',
  nodeSizeScale,
  updatePrompt,
  recoveryPrompt,
  storageFullBanner,
  canvasRef,
  canvasContent,
  children,
}: AppShellProps): ReactElement {
  const shellStyle =
    nodeSizeScale !== undefined
      ? ({ '--node-size-scale': String(nodeSizeScale) } as CSSProperties)
      : undefined;
  return (
    <main
      className="app-shell"
      data-testid="app-shell"
      data-kernel-status={kernelStatus}
      style={shellStyle}
    >
      <div
        ref={canvasRef}
        className="app-shell__canvas"
        data-testid="app-canvas"
        role="application"
        aria-label="3DAnywhere canvas"
      >
        {canvasContent}
      </div>
      {children}
      <div className="shell-prompts">
        {storageFullBanner ? <StorageFullBanner {...storageFullBanner} /> : null}
        {recoveryPrompt ? <RecoveryPrompt {...recoveryPrompt} /> : null}
        {updatePrompt ? <UpdatePrompt {...updatePrompt} /> : null}
      </div>
    </main>
  );
}
