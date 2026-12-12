// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ProjectScreen,
  formatEditedLabel,
  formatProjectLocation,
  isUniformImage,
  normalizeProjectName,
  suggestProjectName,
  thumbnailSize,
  type ProjectCardData,
} from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const NOW = new Date(2026, 11, 9, 18, 30).getTime();

const PROJECTS: readonly ProjectCardData[] = [
  {
    id: 'p-1',
    name: 'Wall bracket',
    location: 'Browser storage/projects/p-1/',
    updatedAt: new Date(2026, 11, 9, 18, 2).getTime(),
    thumbnailUrl: 'blob:thumb-1',
    isCurrent: true,
  },
  {
    id: 'p-2',
    name: 'Drone plate',
    location: 'Browser storage/projects/p-2/',
    updatedAt: new Date(2026, 11, 8, 9, 0).getTime(),
    thumbnailUrl: null,
    isCurrent: false,
  },
];

describe('project screen feature (proj-01 .. proj-06)', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function mount(overrides: Partial<Parameters<typeof ProjectScreen>[0]> = {}) {
    const handlers = {
      onOpen: vi.fn(),
      onCreate: vi.fn(),
      onDelete: vi.fn(),
      onClose: vi.fn(),
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ProjectScreen
          projects={PROJECTS}
          loading={false}
          currentName="Wall bracket"
          defaultNewName="Untitled project"
          busy={false}
          errorMessage={null}
          now={NOW}
          {...handlers}
          {...overrides}
        />,
      );
    });
    return { host: container, ...handlers };
  }

  it('lists every project with name, location, edited time, thumbnail or placeholder, and the open badge', () => {
    const { host } = mount();
    expect(findByTestId(host, 'project-name-p-1')?.textContent).toBe('Wall bracket');
    expect(findByTestId(host, 'project-location-p-1')?.textContent).toBe(
      'Browser storage / projects / p-1',
    );
    expect(findByTestId(host, 'project-thumb-p-1')?.getAttribute('src')).toBe('blob:thumb-1');
    expect(findByTestId(host, 'project-thumb-placeholder')).not.toBeNull();
    expect(findByTestId(host, 'project-card-p-1')?.getAttribute('data-current')).toBe('true');
    expect(findByTestId(host, 'project-card-p-2')?.getAttribute('data-current')).toBe('false');
    expect(host.textContent).toContain('Open now');
    expect(host.textContent).toContain('Edited Yesterday');
  });

  it('opens a project from its card and closes with Back and Escape', () => {
    const { host, onOpen, onClose } = mount();
    act(() => {
      (findByTestId(host, 'project-card-p-2') as HTMLElement).click();
    });
    expect(onOpen).toHaveBeenCalledWith('p-2');
    act(() => {
      (findByTestId(host, 'project-screen-back') as HTMLElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      findByTestId(host, 'project-screen')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('creates a named project: dialog opens with the default name, Create sends the trimmed name', () => {
    const { host, onCreate } = mount();
    expect(findByTestId(host, 'new-project-dialog')).toBeNull();
    act(() => {
      (findByTestId(host, 'project-new') as HTMLElement).click();
    });
    const input = findByTestId(host, 'new-project-name') as HTMLInputElement;
    expect(input.value).toBe('Untitled project');
    act(() => {
      setInputValue(input, '  Hinge   plate ');
    });
    act(() => {
      (findByTestId(host, 'new-project-create') as HTMLElement).click();
    });
    expect(onCreate).toHaveBeenCalledWith('Hinge plate');
  });

  it('blocks Create for an empty name and Escape cancels the dialog without leaving the screen', () => {
    const { host, onCreate, onClose } = mount();
    act(() => {
      (findByTestId(host, 'project-new-tile') as HTMLElement).click();
    });
    const input = findByTestId(host, 'new-project-name') as HTMLInputElement;
    act(() => {
      setInputValue(input, '   ');
    });
    const create = findByTestId(host, 'new-project-create') as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    expect(onCreate).not.toHaveBeenCalled();
    act(() => {
      findByTestId(host, 'new-project-dialog')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(findByTestId(host, 'new-project-dialog')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows an error message from a failed open', () => {
    const { host } = mount({ errorMessage: 'That project is no longer in storage.' });
    expect(findByTestId(host, 'project-screen-error')?.textContent).toContain('no longer');
  });

  it('opens a confirmation dialog naming the project on Delete, cancels cleanly, and confirms delete', async () => {
    const onDelete = vi.fn().mockResolvedValue(true);
    const { host, onOpen, onClose } = mount({ onDelete });
    act(() => {
      (findByTestId(host, 'project-delete-p-2') as HTMLElement).click();
    });
    expect(onOpen).not.toHaveBeenCalled();
    expect(findByTestId(host, 'delete-project-dialog')).not.toBeNull();
    expect(findByTestId(host, 'delete-project-message')?.textContent).toContain('Drone plate');

    act(() => {
      (findByTestId(host, 'delete-project-cancel') as HTMLElement).click();
    });
    expect(findByTestId(host, 'delete-project-dialog')).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();

    act(() => {
      (findByTestId(host, 'project-delete-p-2') as HTMLElement).click();
    });
    act(() => {
      findByTestId(host, 'delete-project-dialog')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(findByTestId(host, 'delete-project-dialog')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      (findByTestId(host, 'project-delete-p-2') as HTMLElement).click();
    });
    await act(async () => {
      (findByTestId(host, 'delete-project-confirm') as HTMLElement).click();
      await Promise.resolve();
    });
    expect(onDelete).toHaveBeenCalledWith('p-2');
    expect(findByTestId(host, 'delete-project-dialog')).toBeNull();
  });

  it('keeps sample projects protected without a delete button', () => {
    const { host } = mount({
      projects: [
        ...PROJECTS,
        {
          id: 'sample-1',
          name: 'L-Bracket Starter',
          location: 'Built-in sample',
          updatedAt: NOW,
          thumbnailUrl: null,
          isCurrent: false,
          isSample: true,
        },
      ],
    });
    expect(findByTestId(host, 'project-card-sample-1')).not.toBeNull();
    expect(findByTestId(host, 'project-delete-sample-1')).toBeNull();
    expect(findByTestId(host, 'project-delete-p-1')).not.toBeNull();
  });

  it('shows a clean empty state when no saved projects remain and opens New project from it', () => {
    const { host } = mount({ projects: [], loading: false });
    expect(findByTestId(host, 'project-grid')).toBeNull();
    expect(findByTestId(host, 'project-empty-state')).not.toBeNull();
    act(() => {
      (findByTestId(host, 'project-empty-new') as HTMLElement).click();
    });
    expect(findByTestId(host, 'new-project-dialog')).not.toBeNull();
  });
});

describe('project screen helpers', () => {
  it('formats the location, edited label, names and thumbnail sizes', () => {
    expect(formatProjectLocation('Browser storage/projects/p-9/')).toBe(
      'Browser storage / projects / p-9',
    );
    expect(formatEditedLabel(new Date(2026, 11, 9, 18, 2).getTime(), NOW, 'en-US')).toBe(
      'Today 6:02 PM',
    );
    expect(formatEditedLabel(new Date(2026, 11, 8, 9, 0).getTime(), NOW, 'en-US')).toBe(
      'Yesterday',
    );
    expect(formatEditedLabel(new Date(2026, 11, 2, 9, 0).getTime(), NOW, 'en-US')).toBe('Dec 2');
    expect(formatEditedLabel(new Date(2025, 10, 30, 9, 0).getTime(), NOW, 'en-US')).toBe(
      'Nov 30, 2025',
    );
    expect(normalizeProjectName('  a   b ')).toBe('a b');
    expect(normalizeProjectName('   ')).toBeNull();
    expect(normalizeProjectName('x'.repeat(120))?.length).toBe(80);
    expect(suggestProjectName([])).toBe('Untitled project');
    expect(suggestProjectName(['Untitled project', 'untitled project 2'])).toBe(
      'Untitled project 3',
    );
    expect(thumbnailSize(1280, 720)).toEqual({ width: 320, height: 180 });
    expect(thumbnailSize(200, 100)).toEqual({ width: 200, height: 100 });
    expect(thumbnailSize(0, 100)).toBeNull();
    expect(isUniformImage(new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, 255]))).toBe(true);
    expect(isUniformImage(new Uint8ClampedArray([1, 2, 3, 255, 9, 2, 3, 255]))).toBe(false);
  });
});
