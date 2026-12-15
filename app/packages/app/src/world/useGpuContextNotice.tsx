import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { GpuContextSnapshot } from '@3da/render';
import { GpuContextLostNotice } from '@3da/ui';
import { copyCrashErrorReport, recordCrashEvent } from '../errors/crashLogService';

/** Tracks WebGL context loss/recovery state and renders the floating Retry notice. */
export function useGpuContextNotice(args: {
  readonly worldVisible: boolean;
  readonly mode: string | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): {
  readonly gpuRetryToken: number;
  readonly onGpuContextChange: (next: GpuContextSnapshot) => void;
  readonly gpuNotice: ReactNode;
} {
  const { worldVisible, mode, showToast } = args;
  const [gpuState, setGpuState] = useState<GpuContextSnapshot | null>(null);
  const [gpuRetryToken, setGpuRetryToken] = useState(0);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const prevStatusRef = useRef<GpuContextSnapshot['status']>('ready');

  const onGpuContextChange = useCallback(
    (next: GpuContextSnapshot) => {
      const prevStatus = prevStatusRef.current;
      prevStatusRef.current = next.status;
      setGpuState(next);
      if (next.status === 'lost' && prevStatus !== 'lost') {
        setCopyStatus(null);
        void recordCrashEvent({
          source: 'window-error',
          boundary: 'webgl-context',
          message: next.lastReason || 'WebGL graphics context lost',
        });
      } else if (next.status === 'ready' && (prevStatus === 'lost' || prevStatus === 'restoring')) {
        setCopyStatus(null);
        showToast(
          next.qualityMode === 'low' ? 'Graphics restored (lower quality)' : 'Graphics restored',
          'success',
        );
      }
    },
    [showToast],
  );

  const onRetry = useCallback(() => {
    setGpuRetryToken((token) => token + 1);
  }, []);

  const onCopyReport = useCallback(() => {
    void copyCrashErrorReport({ mode: mode ?? 'part', showToast }).then(({ copied }) => {
      setCopyStatus(copied ? 'Copied' : 'Copy unavailable');
    });
  }, [mode, showToast]);

  const showNotice =
    worldVisible &&
    gpuState !== null &&
    (gpuState.status === 'lost' || gpuState.status === 'restoring');

  const gpuNotice = showNotice ? (
    <GpuContextLostNotice
      visible
      retrying={gpuState.status === 'restoring'}
      lowQualityFallback={gpuState.qualityMode === 'low'}
      lossCount={gpuState.lossCount}
      copyStatus={copyStatus}
      onRetry={onRetry}
      onCopyReport={onCopyReport}
    />
  ) : null;

  return { gpuRetryToken, onGpuContextChange, gpuNotice };
}
