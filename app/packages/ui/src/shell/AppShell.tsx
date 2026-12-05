import {
  useRef,
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import './tokens.css';
import './shell.css';
import { DesktopTooltip } from './DesktopTooltip';
import { computeShellScale, getFoldCreaseZone, type ViewportSize } from './layout';
import { DEFAULT_MENU_TRANSPARENCY, menuTransparencyToOpacity } from './menuTransparency';
import { RecoveryPrompt, type RecoveryPromptProps } from './RecoveryPrompt';
import { StorageFullBanner, type StorageFullBannerProps } from './StorageFullBanner';
import { UpdatePrompt, type UpdatePromptProps } from './UpdatePrompt';
import { useDesktopTooltip } from './useDesktopTooltip';

export type CanvasCursorKind = 'default' | 'crosshair' | 'grab' | 'grabbing';

export type AppShellProps = {
  readonly kernelStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly nodeSizeScale?: number | undefined;
  readonly menuTransparency?: number | undefined;
  readonly viewport?: ViewportSize | undefined;
  readonly canvasCursor?: CanvasCursorKind | undefined;
  readonly dragBlocked?: boolean | undefined;
  readonly dragBlockerIds?: readonly string[] | undefined;
  readonly onCanvasContextMenu?: ((event: MouseEvent<HTMLDivElement>) => void) | undefined;
  readonly onPointerDevice?: ((device: 'mouse' | 'touch' | 'pen') => void) | undefined;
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
  menuTransparency,
  viewport,
  canvasCursor = 'default',
  dragBlocked = false,
  dragBlockerIds,
  onCanvasContextMenu,
  onPointerDevice,
  updatePrompt,
  recoveryPrompt,
  storageFullBanner,
  canvasRef,
  canvasContent,
  children,
}: AppShellProps): ReactElement {
  const shellRef = useRef<HTMLElement>(null);
  const shellScale = viewport ? computeShellScale(viewport) : 1;
  const foldCrease = viewport ? getFoldCreaseZone(viewport) : null;
  const tooltip = useDesktopTooltip(shellRef, viewport);
  const menuOpacity = menuTransparencyToOpacity(menuTransparency ?? DEFAULT_MENU_TRANSPARENCY);
  const shellStyle = {
    '--shell-scale': String(shellScale),
    '--menu-opacity': String(menuOpacity),
    ...(foldCrease !== null
      ? {
          '--fold-x': `${String(foldCrease.x)}px`,
          '--fold-margin': `${String(foldCrease.margin)}px`,
        }
      : {}),
    ...(nodeSizeScale !== undefined ? { '--node-size-scale': String(nodeSizeScale) } : {}),
  } as CSSProperties;

  return (
    <main
      ref={shellRef}
      className="app-shell"
      data-testid="app-shell"
      data-kernel-status={kernelStatus}
      data-shell-scale={String(shellScale)}
      style={shellStyle}
      {...tooltip.shellHandlers}
      onPointerDownCapture={(event) => {
        if (event.pointerType === 'touch' || event.pointerType === 'pen') {
          onPointerDevice?.(event.pointerType);
        }
      }}
    >
      <div
        ref={canvasRef}
        tabIndex={-1}
        className={`app-shell__canvas app-shell__canvas--${canvasCursor}`}
        data-testid="app-canvas"
        data-cursor={canvasCursor}
        data-drag-blocked={dragBlocked ? 'true' : 'false'}
        data-drag-blockers={dragBlockerIds?.join(',') ?? ''}
        role="application"
        aria-label="3DAnywhere canvas"
        onContextMenu={onCanvasContextMenu}
      >
        {canvasContent}
      </div>
      {children}
      {tooltip.text && tooltip.pos ? (
        <DesktopTooltip
          tipRef={tooltip.tipRef}
          text={tooltip.text}
          x={tooltip.pos.x}
          y={tooltip.pos.y}
        />
      ) : null}
      <div className="shell-prompts">
        {storageFullBanner ? <StorageFullBanner {...storageFullBanner} /> : null}
        {recoveryPrompt ? <RecoveryPrompt {...recoveryPrompt} /> : null}
        {updatePrompt ? <UpdatePrompt {...updatePrompt} /> : null}
      </div>
    </main>
  );
}
