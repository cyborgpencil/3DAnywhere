// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { NewSketchPanel } from './NewSketchPanel';
import { SketchFaceChrome } from './SketchFaceChrome';

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function renderEl(el: React.ReactElement): HTMLElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(el);
  });
  return container;
}

function findButton(host: HTMLElement, testId: string): HTMLButtonElement | undefined {
  return Array.from(host.getElementsByTagName('button')).find(
    (btn) => btn.dataset.testid === testId,
  );
}

describe('SketchFaceChrome and NewSketchPanel Change plane', () => {
  it('enables Change… on both the active plane strip and error banner and dispatches onChangePlane', () => {
    const onChange = vi.fn();
    const host = renderEl(
      <SketchFaceChrome
        sourceLabel="Extrude 1 · top face"
        outlineSegments={[]}
        errorMessage={null}
        onLookAtPlane={() => undefined}
        onChangePlane={onChange}
      />,
    );
    const btn = findButton(host, 'sketch-plane-change');
    expect(btn).toBeDefined();
    expect(btn?.disabled).toBe(false);
    expect(btn?.parentElement?.getAttribute('data-tooltip')).toBe('Change sketch plane');
    act(() => {
      btn?.click();
    });
    expect(onChange).toHaveBeenCalledTimes(1);

    // Also works when source face is broken.
    act(() => {
      root?.render(
        <SketchFaceChrome
          sourceLabel={null}
          outlineSegments={[]}
          errorMessage="Sketch plane missing · source deleted"
          onLookAtPlane={() => undefined}
          onChangePlane={onChange}
        />,
      );
    });
    const errBtn = findButton(host, 'sketch-plane-change');
    expect(errBtn?.disabled).toBe(false);
    act(() => {
      errBtn?.click();
    });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('renders NewSketchPanel in Change sketch plane mode with existing planes when provided', () => {
    const onBase = vi.fn();
    const onPlane = vi.fn();
    const host = renderEl(
      <NewSketchPanel
        viewport={{ width: 1280, height: 720 }}
        top={96}
        title="Change sketch plane"
        selectedFace={{ enabled: true, label: 'Extrude 1 · right face' }}
        planes={[{ id: 'pl-custom', name: 'Extrude 1 · front face' }]}
        onChooseBasePlane={onBase}
        onChooseSelectedFace={() => undefined}
        onChoosePlane={onPlane}
        onCancel={() => undefined}
      />,
    );
    expect(host.getElementsByTagName('h2').item(0)?.textContent).toBe('Change sketch plane');
    const customBtn = findButton(host, 'new-sketch-plane-node-pl-custom');
    expect(customBtn?.textContent).toBe('Extrude 1 · front face');
    act(() => {
      customBtn?.click();
    });
    expect(onPlane).toHaveBeenCalledWith('pl-custom');
  });
});
