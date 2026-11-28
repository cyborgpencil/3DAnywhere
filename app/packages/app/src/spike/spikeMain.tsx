import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SpikeApp } from './SpikeApp';
import './spike.css';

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

createRoot(resolveMountContainer(document)).render(
  <StrictMode>
    <SpikeApp />
  </StrictMode>,
);
