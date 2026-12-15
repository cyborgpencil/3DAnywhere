import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { FeatureHostContext } from '@3da/core';

export type SendSketchSessionDeps<TMod> = {
  readonly host: FeatureHostContext;
  readonly loadFeature: () => Promise<TMod>;
  readonly getLoadedFeature: () => TMod | null;
  readonly subscribeCanvasSize: (cb: () => void) => () => void;
  readonly getCanvasWidth: () => number;
  readonly getSelectedSketchEntityCount: () => number;
};

/** Feature-owned Send Sketch popup state and lazy loader. */
export function useSendSketchSession<TMod>(deps: SendSketchSessionDeps<TMod>) {
  const {
    host,
    loadFeature,
    getLoadedFeature,
    subscribeCanvasSize,
    getCanvasWidth,
    getSelectedSketchEntityCount,
  } = deps;
  const canvasWidth = useSyncExternalStore(subscribeCanvasSize, getCanvasWidth);
  const [open, setOpen] = useState(false);
  const [mod, setMod] = useState<TMod | null>(() => getLoadedFeature());

  useEffect(() => {
    if (!open || mod) return;
    let cancelled = false;
    void loadFeature()
      .then((loaded) => {
        if (!cancelled) setMod(loaded);
      })
      .catch(() => {
        if (!cancelled) {
          setOpen(false);
          host.toast.show('Send sketch could not be loaded.', 'warn');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [host.toast, loadFeature, mod, open]);

  const openSendSketch = useCallback(() => {
    if (!host.document.getDocument().activeSketchId) {
      host.toast.show('Open a sketch and select geometry first.', 'warn');
      return;
    }
    if (getSelectedSketchEntityCount() === 0) {
      host.toast.show('Select sketch geometry first, then choose Send sketch.', 'warn');
      return;
    }
    void loadFeature().catch(() => undefined);
    setOpen(true);
  }, [getSelectedSketchEntityCount, host.document, host.toast, loadFeature]);

  const closeSendSketch = useCallback(() => {
    setOpen(false);
  }, []);

  return {
    open,
    mod,
    innerScreen: canvasWidth < 1000,
    openSendSketch,
    closeSendSketch,
  };
}
