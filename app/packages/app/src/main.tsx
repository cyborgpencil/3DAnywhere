import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { createPwaUpdateController, defaultSaveBeforeReload } from './pwaUpdate';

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

const controller = createPwaUpdateController({
  registerSW,
  saveBeforeReload: defaultSaveBeforeReload,
  reload: () => {
    window.location.reload();
  },
});

createRoot(resolveMountContainer(document)).render(
  <StrictMode>
    <App controller={controller} />
  </StrictMode>,
);
