import { useEffect, type ReactElement } from 'react';
import type { PhotoTraceResult } from '../photoTraceTypes';
import { PhotoTracePanel } from './PhotoTracePanel';
import { PhotoTraceStage } from './PhotoTraceStage';
import { usePhotoTraceSession } from './usePhotoTraceSession';
import './photoTracePanels.css';

export type PhotoTraceWorkspaceProps = {
  readonly onApplyToDraw: (result: PhotoTraceResult) => void;
  readonly onExportSvg: (svg: string, filename: string) => void;
  readonly onClose: () => void;
};

/** Full Photo Trace workspace overlay mounted lazily from Draw Mode when `photoTrace` is enabled. */
export function PhotoTraceWorkspace({
  onApplyToDraw,
  onExportSvg,
  onClose,
}: PhotoTraceWorkspaceProps): ReactElement {
  const session = usePhotoTraceSession();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const handleAddToDraw = (): void => {
    if (!session.result || session.result.paths.length === 0) return;
    onApplyToDraw(session.result);
  };

  const handleExportSvg = (): void => {
    const svg = session.buildExportSvg();
    if (!svg) return;
    onExportSvg(svg, 'photo-trace-1to1.svg');
  };

  return (
    <div className="ptr-root" data-testid="photo-trace-workspace">
      <PhotoTraceStage session={session} />
      <PhotoTracePanel
        session={session}
        onAddToDraw={handleAddToDraw}
        onExportSvg={handleExportSvg}
        onClose={onClose}
      />
      <p className="ptr-status" data-testid="photo-trace-status" role="status" aria-live="polite">
        {session.statusMessage}
      </p>
    </div>
  );
}
