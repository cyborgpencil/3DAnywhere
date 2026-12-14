import {
  createElement,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import type { ProjectDocument } from '@3da/core';
import type { AppRuntime } from '../runtime';
import {
  getLoadedSendSketchFeature,
  loadSendSketchFeature,
  type SendSketchFeatureModule,
} from './sendSketchLoader';

/** Holds Send Sketch popup state and lazily renders its dialog chunk on demand. */
export function useSendSketchSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly selectedCount: number;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, selectedCount, showToast } = deps;
  const canvasSize = useSyncExternalStore(runtime.subscribeCanvasSize, runtime.getCanvasSize);
  const [open, setOpen] = useState(false);
  const [mod, setMod] = useState<SendSketchFeatureModule | null>(() =>
    getLoadedSendSketchFeature(),
  );

  useEffect(() => {
    if (!open || mod) return;
    let cancelled = false;
    void loadSendSketchFeature()
      .then((loaded) => {
        if (!cancelled) setMod(loaded);
      })
      .catch(() => {
        if (!cancelled) {
          setOpen(false);
          showToast('Send sketch could not be loaded.', 'warn');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mod, open, showToast]);

  const openSendSketch = useCallback(() => {
    if (!runtime.store.getDocument().activeSketchId) {
      showToast('Open a sketch and select geometry first.', 'warn');
      return;
    }
    if (runtime.sketchSelection.getSnapshot().entityIds.length === 0) {
      showToast('Select sketch geometry first, then choose Send sketch.', 'warn');
      return;
    }
    void loadSendSketchFeature().catch(() => undefined);
    setOpen(true);
  }, [runtime, showToast]);

  const closeSendSketch = useCallback(() => {
    setOpen(false);
  }, []);

  const panelChrome: ReactElement | null =
    open && mod
      ? createElement(mod.SendSketchPopup, {
          open,
          doc,
          sourceSketchId: doc.activeSketchId,
          selectedCount,
          innerScreen: canvasSize.width < 1000,
          onClose: closeSendSketch,
          onSelectTarget: (target) => {
            setOpen(false);
            mod.executeSendSketch(runtime, target, showToast);
          },
        })
      : null;

  return {
    open,
    openSendSketch,
    closeSendSketch,
    panelChrome,
  };
}
