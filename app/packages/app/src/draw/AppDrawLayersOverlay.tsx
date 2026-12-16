import { useEffect, useSyncExternalStore, type ReactElement } from 'react';
import { isFeatureEnabled } from '@3da/core';
import {
  LazyDocumentSettingsWorkspacePanel,
  LazyDrawLayersWorkspacePanel,
} from '../panels/LazyPanels';
import type { AppRuntime } from '../runtime';
import {
  getDrawLayersUiSnapshot,
  openDocumentSettingsPanel,
  subscribeDrawLayersUi,
} from './drawLayersState';

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Isolated overlay wrapper so toggling 2D Layers or Document Settings triggers zero
 * re-renders on `App`, while binding `Alt+4` under `drawMode` to focus Draw Mode & Document Settings.
 */
export function AppDrawLayersOverlay({
  runtime,
  onFocusDraw,
}: {
  readonly runtime: AppRuntime;
  readonly onFocusDraw?: (() => void) | undefined;
}): ReactElement | null {
  const ui = useSyncExternalStore(subscribeDrawLayersUi, getDrawLayersUiSnapshot);

  useEffect(() => {
    if (!isFeatureEnabled('drawMode')) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.code !== 'Digit4' || isEditableEventTarget(e.target)) return;
      e.preventDefault();
      onFocusDraw?.();
      openDocumentSettingsPanel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onFocusDraw]);

  if (!isFeatureEnabled('drawMode') || (!ui.open && !ui.documentPanelOpen)) return null;
  return (
    <>
      {ui.open ? <LazyDrawLayersWorkspacePanel runtime={runtime} /> : null}
      {ui.documentPanelOpen ? <LazyDocumentSettingsWorkspacePanel runtime={runtime} /> : null}
    </>
  );
}
