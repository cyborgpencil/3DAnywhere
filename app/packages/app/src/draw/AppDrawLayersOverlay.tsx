import { useSyncExternalStore, type ReactElement } from 'react';
import { isFeatureEnabled } from '@3da/core';
import {
  LazyDocumentSettingsWorkspacePanel,
  LazyDrawLayersWorkspacePanel,
} from '../panels/LazyPanels';
import type { AppRuntime } from '../runtime';
import { getDrawLayersUiSnapshot, subscribeDrawLayersUi } from './drawLayersState';

/** Isolated overlay wrapper so toggling 2D Layers or Document Settings triggers zero re-renders on App. */
export function AppDrawLayersOverlay({
  runtime,
}: {
  readonly runtime: AppRuntime;
}): ReactElement | null {
  const ui = useSyncExternalStore(subscribeDrawLayersUi, getDrawLayersUiSnapshot);
  if (!isFeatureEnabled('drawMode') || (!ui.open && !ui.documentPanelOpen)) return null;
  return (
    <>
      {ui.open ? <LazyDrawLayersWorkspacePanel runtime={runtime} /> : null}
      {ui.documentPanelOpen ? <LazyDocumentSettingsWorkspacePanel runtime={runtime} /> : null}
    </>
  );
}
