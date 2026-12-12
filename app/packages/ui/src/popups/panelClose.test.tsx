// @vitest-environment jsdom
import { act, useRef, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeaturesPanel } from '../model/FeaturesPanel';
import { OutlinerPanel } from '../outliner/OutlinerPanel';
import { DialogActionButtons } from './DialogControls';
import { useOutsideClickClose } from './dialogHooks';
import { FilesMenu } from './FilesMenu';
import { SettingsMenu } from './SettingsMenu';
import { ShowMenu } from './ShowMenu';
import { SnapMenu } from './SnapMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) {
      return child;
    }
    const nested = findByTestId(child, testId);
    if (nested) {
      return nested;
    }
  }
  return null;
}

function OutsideProbe({
  onClose,
  ignore,
}: {
  readonly onClose: () => void;
  readonly ignore?: readonly string[] | undefined;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useOutsideClickClose(ref, true, onClose, ignore);
  return (
    <div>
      <button type="button" data-testid="rail-settings">
        Toggle
      </button>
      <div ref={ref} data-testid="probe-panel">
        <span>Inside</span>
      </div>
      <div data-testid="number-pad">
        <button type="button" data-testid="pad-key">
          5
        </button>
      </div>
      <div data-testid="empty-canvas" />
    </div>
  );
}

describe('One-click panel close and dialog action guards (B2)', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const unmount = (): void => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  };

  afterEach(unmount);

  function renderEl(el: ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(el);
    });
    return container;
  }

  function dispatchOutsideDown(target: Element | null): void {
    expect(target).not.toBeNull();
    const ev = new Event('pointerdown', { bubbles: true });
    act(() => {
      target?.dispatchEvent(ev);
    });
  }

  it('closes on outside pointerdown while ignoring panel, trigger button, and number-pad', () => {
    const onClose = vi.fn();
    const host = renderEl(<OutsideProbe onClose={onClose} ignore={['rail-settings']} />);

    dispatchOutsideDown(findByTestId(host, 'probe-panel'));
    dispatchOutsideDown(findByTestId(host, 'rail-settings'));
    dispatchOutsideDown(findByTestId(host, 'pad-key'));
    expect(onClose).not.toHaveBeenCalled();

    dispatchOutsideDown(findByTestId(host, 'empty-canvas'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  function makeBaseFileActions() {
    return {
      onNewProject: vi.fn(),
      onOpenImport: vi.fn(),
      onRenameProject: vi.fn(),
      onDuplicateProject: vi.fn(),
      onDeleteProject: vi.fn(),
      onExportProject: vi.fn(),
      onShareProject: vi.fn(),
      onExportStl: vi.fn(),
      onExport3mf: vi.fn(),
      onExportStep: vi.fn(),
      onCommandSearch: vi.fn(),
      onOpenShortcuts: vi.fn(),
      onOpenAbout: vi.fn(),
    };
  }

  it('closes SnapMenu, ShowMenu, SettingsMenu, FilesMenu via close button in one click', () => {
    const base = makeBaseFileActions();
    const cases: readonly {
      readonly testId: string;
      readonly render: (onClose: () => void) => ReactElement;
    }[] = [
      {
        testId: 'snap-menu-close',
        render: (onClose) => (
          <SnapMenu
            enabled
            gridSizeMm={10}
            types={{
              grid: true,
              node: true,
              midpoint: true,
              center: true,
              faceCenter: true,
              intersection: true,
              perpendicular: false,
              tangent: false,
              alignment: true,
              onCurve: true,
            }}
            editingGridSize={false}
            gridSizeBuffer=""
            onToggleMaster={vi.fn()}
            onToggleType={vi.fn()}
            onEditGridSize={vi.fn()}
            onClose={onClose}
          />
        ),
      },
      {
        testId: 'show-menu-close',
        render: (onClose) => (
          <ShowMenu
            showSketchDimensions
            constraintIconsVisible
            onToggleShowSketchDimensions={vi.fn()}
            onToggleConstraintIcons={vi.fn()}
            onClose={onClose}
          />
        ),
      },
      {
        testId: 'settings-menu-close',
        render: (onClose) => <SettingsMenu {...base} onClose={onClose} />,
      },
      {
        testId: 'files-menu-close',
        render: (onClose) => <FilesMenu {...base} projectName="Test" onClose={onClose} />,
      },
    ];

    for (const entry of cases) {
      const onClose = vi.fn();
      const host = renderEl(entry.render(onClose));
      const closeBtn = findByTestId(host, entry.testId) as HTMLButtonElement | null;
      expect(closeBtn).not.toBeNull();
      act(() => {
        closeBtn?.click();
      });
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('closes FeaturesPanel on outside click while ignoring rail-features toggle button', () => {
    const onClose = vi.fn();
    const host = renderEl(
      <div>
        <button type="button" data-testid="rail-features">
          Features
        </button>
        <FeaturesPanel
          features={[]}
          rollback={{ mode: 'end' }}
          selectedFeatureId={null}
          outlinerOpen={false}
          onSelect={vi.fn()}
          onEdit={vi.fn()}
          onToggleOutliner={vi.fn()}
          onClose={onClose}
          onSuppress={vi.fn()}
          onRollbackAfter={vi.fn()}
          onMove={vi.fn()}
        />
        <div data-testid="canvas-blank" />
      </div>,
    );

    dispatchOutsideDown(findByTestId(host, 'rail-features'));
    expect(onClose).not.toHaveBeenCalled();

    dispatchOutsideDown(findByTestId(host, 'canvas-blank'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('triggers DialogActionButtons OK and Cancel cleanly in one click', () => {
    const onCancel = vi.fn();
    const onApply = vi.fn();
    const host = renderEl(
      <DialogActionButtons
        cancelTestId="dlg-cancel"
        applyTestId="dlg-ok"
        onCancel={onCancel}
        onApply={onApply}
      />,
    );

    const cancel = findByTestId(host, 'dlg-cancel') as HTMLButtonElement;
    const ok = findByTestId(host, 'dlg-ok') as HTMLButtonElement;
    act(() => {
      cancel.click();
      ok.click();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('ignores pointerdown on rail-units-toggle and updates SnapMenu live when displayUnit toggles', () => {
    const onClose = vi.fn();
    const host = renderEl(
      <div>
        <button type="button" data-testid="rail-units-toggle">
          mm / in
        </button>
        <OutsideProbe onClose={onClose} ignore={['rail-settings']} />
      </div>,
    );
    dispatchOutsideDown(findByTestId(host, 'rail-units-toggle'));
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      root?.render(
        <SnapMenu
          enabled
          gridSizeMm={5}
          displayUnit="in"
          displayPrecision={0.001}
          types={{
            grid: true,
            node: true,
            midpoint: true,
            center: true,
            faceCenter: false,
            intersection: true,
            onCurve: false,
            perpendicular: true,
            tangent: true,
            alignment: true,
          }}
          editingGridSize={false}
          gridSizeBuffer="5"
          onToggleMaster={vi.fn()}
          onToggleType={vi.fn()}
          onEditGridSize={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    const gridBtn = findByTestId(host, 'snap-grid-size');
    expect(gridBtn?.textContent).toContain('0.197');
    expect(gridBtn?.textContent).toContain('in');
    expect(host.textContent).toContain('in');
  });

  it('keeps docked OutlinerPanel open on image-remove-dialog pointerdown', () => {
    const onClose = vi.fn();
    const host = renderEl(
      <div>
        <OutlinerPanel
          rows={[]}
          selectedId={null}
          search=""
          docked
          floatLeft={0}
          floatTop={0}
          renamingId={null}
          renameValue=""
          menuId={null}
          onSearch={vi.fn()}
          onSelect={vi.fn()}
          onToggleVisible={vi.fn()}
          onToggleLock={vi.fn()}
          onToggleMenu={vi.fn()}
          onIsolate={vi.fn()}
          onStartRename={vi.fn()}
          onRenameValue={vi.fn()}
          onCommitRename={vi.fn()}
          onDuplicate={vi.fn()}
          onDelete={vi.fn()}
          onMove={vi.fn()}
          onDeleteConstraint={vi.fn()}
          onAddFolder={vi.fn()}
          onAddComponent={vi.fn()}
          onShowAll={vi.fn()}
          onClose={onClose}
          onToggleDock={vi.fn()}
          onHeaderPointerDown={vi.fn()}
        />
        <div data-testid="image-remove-dialog">
          <button type="button" data-testid="image-remove-confirm">
            Remove
          </button>
        </div>
        <div data-testid="empty-space" />
      </div>,
    );

    dispatchOutsideDown(findByTestId(host, 'image-remove-confirm'));
    expect(onClose).not.toHaveBeenCalled();

    dispatchOutsideDown(findByTestId(host, 'empty-space'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
