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

function findDiv(host: HTMLElement, testId: string): HTMLDivElement | undefined {
  return Array.from(host.getElementsByTagName('div')).find((div) => div.dataset.testid === testId);
}

describe('SketchFaceChrome and NewSketchPanel Change plane', () => {
  it('omits floating plane strips in both active and auto mode, and enables Change… on the error banner', () => {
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
    expect(findDiv(host, 'sketch-plane-strip')).toBeUndefined();
    expect(findDiv(host, 'sketch-anywhere-strip')).toBeUndefined();

    // Auto mode renders no floating viewport box either.
    act(() => {
      root?.render(
        <SketchFaceChrome
          sourceLabel={null}
          outlineSegments={[]}
          errorMessage={null}
          autoMode
          autoPlaneLabel="Auto (tap any face or plane)"
          onPickPlane={() => undefined}
          onCreate3DSketch={() => undefined}
          onLookAtPlane={() => undefined}
          onChangePlane={onChange}
        />,
      );
    });
    expect(findDiv(host, 'sketch-plane-strip')).toBeUndefined();
    expect(findDiv(host, 'sketch-anywhere-strip')).toBeUndefined();

    // Broken source face still renders the error banner with Change…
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
    expect(onChange).toHaveBeenCalledTimes(1);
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
