import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { createPwaUpdateController } from './pwaUpdate';
import { createAppRuntime } from './runtime';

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

const enableTestHarness = import.meta.env.DEV || import.meta.env.MODE === 'test';
const runtime = createAppRuntime({ enableTestHarness });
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
    <App controller={controller} runtime={runtime} enableTestHarness={enableTestHarness} />
  </StrictMode>,
);
