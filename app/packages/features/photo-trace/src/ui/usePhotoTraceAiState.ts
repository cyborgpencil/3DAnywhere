import { useCallback, useEffect, useState } from 'react';
import {
  AI_PACK_META,
  PHOTO_TRACE_AI_CACHE,
  inspectAiModelPack,
  installAiModelPack,
  loadCachedAiModelPack,
  removeAiModelPack,
  type AiPackModelPriors,
  type PhotoTraceAiPackInfo,
} from '../photoTraceAiPack';
import type { PhotoTraceParams, PhotoTraceSeedKind } from '../photoTraceTypes';

export type PhotoTraceSeedMode = 'off' | PhotoTraceSeedKind;

export type PhotoTraceAiControlApi = {
  readonly aiPack: PhotoTraceAiPackInfo;
  readonly aiPriors: AiPackModelPriors | null;
  readonly seedMode: PhotoTraceSeedMode;
  readonly setSeedMode: (mode: PhotoTraceSeedMode) => void;
  readonly downloadAiPack: () => Promise<void>;
  readonly uninstallAiPack: () => Promise<void>;
  readonly clearSeeds: () => void;
};

/** Manages opt-in on-demand AI segmentation pack caching and foreground/background seed pins. */
export function usePhotoTraceAiState(
  updateParams: (patch: Partial<PhotoTraceParams>) => void,
  setStatusMessage: (msg: string) => void,
): PhotoTraceAiControlApi {
  const [aiPack, setAiPack] = useState<PhotoTraceAiPackInfo>({
    status: 'not-installed',
    version: AI_PACK_META.version,
    sizeLabel: AI_PACK_META.sizeLabel,
    cachedAtIso: null,
    cacheName: PHOTO_TRACE_AI_CACHE,
  });
  const [aiPriors, setAiPriors] = useState<AiPackModelPriors | null>(null);
  const [seedMode, setSeedMode] = useState<PhotoTraceSeedMode>('off');

  useEffect(() => {
    const cancelled = { value: false };
    void (async () => {
      const info = await inspectAiModelPack();
      const priors = info.status === 'installed' ? await loadCachedAiModelPack() : null;
      if (cancelled.value) return;
      setAiPack(info);
      setAiPriors(priors);
    })();
    return () => {
      cancelled.value = true;
    };
  }, []);

  const downloadAiPack = useCallback(async () => {
    setAiPack((prev) => ({ ...prev, status: 'downloading' }));
    setStatusMessage('Caching offline AI foreground pack…');
    try {
      const info = await installAiModelPack();
      const priors = await loadCachedAiModelPack();
      setAiPack(info);
      setAiPriors(priors);
      updateParams({ aiOutlineEnabled: true });
      setStatusMessage('AI foreground pack cached for offline use.');
    } catch (error) {
      setAiPack((prev) => ({ ...prev, status: 'error' }));
      setStatusMessage(error instanceof Error ? error.message : 'AI pack install failed.');
    }
  }, [setStatusMessage, updateParams]);

  const uninstallAiPack = useCallback(async () => {
    const info = await removeAiModelPack();
    setAiPack(info);
    setAiPriors(null);
    setSeedMode('off');
    updateParams({ aiOutlineEnabled: false, foregroundSeeds: [] });
    setStatusMessage('Removed offline AI foreground pack from Cache Storage.');
  }, [setStatusMessage, updateParams]);

  const clearSeeds = useCallback(() => {
    updateParams({ foregroundSeeds: [] });
    setSeedMode('off');
  }, [updateParams]);

  return {
    aiPack,
    aiPriors,
    seedMode,
    setSeedMode,
    downloadAiPack,
    uninstallAiPack,
    clearSeeds,
  };
}
