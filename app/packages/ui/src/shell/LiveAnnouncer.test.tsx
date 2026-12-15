// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveAnnouncer } from './LiveAnnouncer';
import { computeLiveAnnouncement, modeDisplayLabel } from './liveAnnouncerState';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(el: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(el);
  });
  return container;
}

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;
});

describe('LiveAnnouncer', () => {
  it('maps workspace modes and computes transition announcements', () => {
    expect(modeDisplayLabel('part')).toBe('Part');
    expect(modeDisplayLabel('cam')).toBe('CAM');
    expect(
      computeLiveAnnouncement(null, {
        modeLabel: 'Part',
        selectionCount: 0,
        toastText: null,
        toastTone: null,
      }),
    ).toEqual({ polite: 'Part mode, no selection', assertive: null });
    expect(
      computeLiveAnnouncement(
        { modeLabel: 'Part', selectionCount: 1, toastText: null },
        {
          modeLabel: 'Part',
          selectionCount: 2,
          toastText: 'Extruded 1 body',
          toastTone: 'success',
        },
      ),
    ).toEqual({ polite: 'Extruded 1 body', assertive: null });
    expect(
      computeLiveAnnouncement(
        { modeLabel: 'Part', selectionCount: 1, toastText: null },
        {
          modeLabel: 'Part',
          selectionCount: 1,
          toastText: 'Cannot chamfer edge',
          toastTone: 'warn',
        },
      ),
    ).toEqual({ polite: null, assertive: 'Cannot chamfer edge' });
  });

  it('announces initial mode, selection updates, mode switches, and warnings in live regions', () => {
    const host = mount(<LiveAnnouncer uiMode="part" selectionCount={0} />);
    const politeEl = host.firstElementChild;
    const alertEl = host.lastElementChild;
    expect(politeEl?.getAttribute('data-testid')).toBe('a11y-live-status');
    expect(politeEl?.getAttribute('role')).toBe('status');
    expect(politeEl?.getAttribute('aria-label')).toBe('Screen-reader status announcements');
    expect(alertEl?.getAttribute('data-testid')).toBe('a11y-live-alert');
    expect(alertEl?.getAttribute('role')).toBe('alert');
    expect(alertEl?.getAttribute('aria-label')).toBe('Screen-reader alert announcements');
    expect(politeEl?.getAttribute('aria-live')).toBe('polite');
    expect(politeEl?.textContent).toBe('Part mode, no selection');
    expect(alertEl?.getAttribute('aria-live')).toBe('assertive');

    act(() => {
      root?.render(<LiveAnnouncer uiMode="part" selectionCount={2} />);
    });
    expect(politeEl?.textContent).toBe('2 selected in Part mode');

    act(() => {
      root?.render(<LiveAnnouncer uiMode="part" selectionCount={0} />);
    });
    expect(politeEl?.textContent).toBe('Selection cleared in Part mode');

    act(() => {
      root?.render(
        <LiveAnnouncer
          uiMode="sketch"
          selectionCount={0}
          toolResult={{ id: 1, text: 'Extruded 1 body', tone: 'success' }}
        />,
      );
    });
    expect(politeEl?.textContent).toBe('Extruded 1 body');

    act(() => {
      root?.render(
        <LiveAnnouncer
          uiMode="sketch"
          selectionCount={0}
          toolResult={{ id: 2, text: 'Sketch plane missing', tone: 'warn' }}
        />,
      );
    });
    expect(alertEl?.textContent).toBe('Sketch plane missing');
  });
});
