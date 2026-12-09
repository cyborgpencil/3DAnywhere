// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandSearch, type CommandSearchEntry } from './CommandSearch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

function collectTestIds(root: Element, prefix: string, out: string[] = []): string[] {
  for (const child of Array.from(root.children)) {
    const id = child.getAttribute('data-testid');
    if (id?.startsWith(prefix)) out.push(id);
    collectTestIds(child, prefix, out);
  }
  return out;
}

const ENTRIES: readonly CommandSearchEntry[] = [
  { id: 'tool.line', label: 'Line', shortcut: 'L' },
  { id: 'tool.extrude', label: 'Extrude', shortcut: 'E' },
  { id: 'view.fitAll', label: 'Fit all', shortcut: 'F' },
  { id: 'project.export', label: 'Export .3da', shortcut: 'Ctrl+S' },
  {
    id: 'tool.boolean',
    label: 'Boolean',
    shortcut: 'B',
    disabled: true,
    disabledReason: 'Needs 2 solid bodies',
  },
];

describe('CommandSearch', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
  });

  it('pins up to 3 RECENT commands when query is empty and deduplicates them from COMMANDS', () => {
    const root = createRoot(host);
    act(() => {
      root.render(
        createElement(CommandSearch, {
          commands: ENTRIES,
          recentIds: ['tool.extrude', 'view.fitAll', 'project.export', 'tool.line'],
          onRun: vi.fn(),
          onClose: vi.fn(),
        }),
      );
    });
    expect(findByTestId(host, 'command-search-recent-hd')?.textContent).toBe('RECENT');
    expect(collectTestIds(host, 'command-search-item-')).toEqual([
      'command-search-item-tool.extrude',
      'command-search-item-view.fitAll',
      'command-search-item-project.export',
      'command-search-item-tool.line',
      'command-search-item-tool.boolean',
    ]);
    act(() => {
      root.unmount();
    });
  });

  it('shows disabled reason and shortcut, ignores click/Enter on disabled items, and renders empty state', () => {
    const onRun = vi.fn();
    const onClose = vi.fn();
    const root = createRoot(host);
    act(() => {
      root.render(
        createElement(CommandSearch, {
          commands: ENTRIES,
          onRun,
          onClose,
        }),
      );
    });
    const boolRow = findByTestId(host, 'command-search-item-tool.boolean') as HTMLButtonElement;
    expect(boolRow.getAttribute('aria-disabled')).toBe('true');
    expect(findByTestId(host, 'command-search-reason-tool.boolean')?.textContent).toBe(
      'Needs 2 solid bodies',
    );
    act(() => {
      boolRow.click();
    });
    expect(onRun).not.toHaveBeenCalled();

    const input = findByTestId(host, 'command-search-input') as HTMLInputElement;
    const setValue = (text: string) => {
      const desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
      desc?.set?.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    act(() => {
      setValue('Boolean');
    });
    act(() => {
      findByTestId(host, 'command-search')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    expect(onRun).not.toHaveBeenCalled();

    act(() => {
      setValue('zzzzzz');
    });
    expect(findByTestId(host, 'command-search-empty')?.textContent).toBe('No matching commands');
    act(() => {
      findByTestId(host, 'command-search')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      root.unmount();
    });
  });
});
