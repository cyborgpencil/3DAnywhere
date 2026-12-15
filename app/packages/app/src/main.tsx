import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import {
  attachGlobalCrashListeners,
  flushRuntimeAutosave,
  registerCrashAutosaveHandler,
  registerModeResetHandler,
} from './errors/crashLogService';
import { PanelErrorBoundary } from './errors/PanelErrorBoundary';
import { createPwaUpdateController } from './pwaUpdate';
import { createAppRuntime } from './runtime';
import { shouldEnableTestHarness } from './testHookFlag';

function resolveMountContainer(doc: Document): HTMLElement {
  for (const child of Array.from(doc.body.children)) {
    if (child instanceof HTMLElement && child.id === 'root') {
      return child;
    }
  }
  const created = doc.createElement('div');
  created.id = 'root';
  doc.body.appendChild(created);
  return created;
}

const enableTestHarness = shouldEnableTestHarness();
const runtime = createAppRuntime({ enableTestHarness });
registerCrashAutosaveHandler(() => flushRuntimeAutosave(runtime));
registerModeResetHandler((modeId) => {
  runtime.modeHost.resetMode(modeId as Parameters<typeof runtime.modeHost.resetMode>[0]);
});
attachGlobalCrashListeners();
const controller = createPwaUpdateController({
  registerSW,
  saveBeforeReload: async () => {
    await runtime.workspace.flush();
    await runtime.launch.saveBeforeReload();
  },
  reload: () => {
    window.location.reload();
  },
});

createRoot(resolveMountContainer(document)).render(
  <StrictMode>
    <PanelErrorBoundary
      boundaryId="app-root"
      panelLabel="3DAnywhere"
      placement="root"
      onFlushAutosave={() => flushRuntimeAutosave(runtime)}
      onResetPanel={() => {
        window.location.reload();
      }}
    >
      <App controller={controller} runtime={runtime} enableTestHarness={enableTestHarness} />
    </PanelErrorBoundary>
  </StrictMode>,
);
