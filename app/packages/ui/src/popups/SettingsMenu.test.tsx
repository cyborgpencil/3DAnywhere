// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { AboutDialog } from '../files/AboutDialog';
import { SaveAsProjectDialog } from '../files/SaveAsProjectDialog';
import { AppShell } from '../shell/AppShell';
import { UpdatePrompt } from '../shell/UpdatePrompt';
import { FilesMenu } from './FilesMenu';
import { SettingsMenu } from './SettingsMenu';
import { SvgExportDialog } from './SvgDialogs';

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

function countByTestId(root: Element, testId: string): number {
  let count = root.getAttribute('data-testid') === testId ? 1 : 0;
  for (const child of Array.from(root.children)) {
    count += countByTestId(child, testId);
  }
  return count;
}

function setRangeValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('SettingsMenu Appearance and AppShell --menu-opacity', () => {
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

  afterEach(() => {
    resetFeatureFlags();
    unmount();
  });

  function renderIntoRoot(element: React.ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(element);
    });
    return container;
  }

  it('sets --menu-opacity on AppShell from default and updated menuTransparency', () => {
    const el = renderIntoRoot(<AppShell />);
    const shell = findByTestId(el, 'app-shell') as HTMLElement;
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.8');

    act(() => {
      root?.render(<AppShell menuTransparency={0} />);
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('1');

    act(() => {
      root?.render(<AppShell menuTransparency={35} />);
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.65');

    act(() => {
      root?.render(<AppShell menuTransparency={40} />);
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.6');
  });

  it('renders Appearance slider and reset button under APP and handles changes', () => {
    const onChange = vi.fn<(percent: number) => void>();
    const el = renderIntoRoot(
      <SettingsMenu
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        menuTransparency={20}
        onChangeMenuTransparency={onChange}
      />,
    );

    const slider = findByTestId(el, 'settings-menu-transparency') as HTMLInputElement;
    const valueLabel = findByTestId(el, 'settings-menu-transparency-value');
    const resetBtn = findByTestId(el, 'settings-menu-transparency-reset') as HTMLButtonElement;

    expect(slider.type).toBe('range');
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('40');
    expect(slider.step).toBe('1');
    expect(slider.value).toBe('20');
    expect(valueLabel?.textContent).toBe('20%');
    expect(resetBtn.textContent).toBe('Reset to default');

    act(() => {
      setRangeValue(slider, '34');
    });
    expect(onChange).toHaveBeenCalledWith(34);

    act(() => {
      resetBtn.click();
    });
    expect(onChange).toHaveBeenCalledWith(20);
  });

  it('does not swallow arrow, Home, or End keys on the range slider while keeping menu arrow navigation', () => {
    const el = renderIntoRoot(
      <SettingsMenu
        onNewProject={vi.fn()}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        menuTransparency={20}
        onChangeMenuTransparency={vi.fn()}
      />,
    );

    const slider = findByTestId(el, 'settings-menu-transparency') as HTMLInputElement;
    act(() => {
      slider.focus();
    });
    expect(document.activeElement).toBe(slider);

    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End']) {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      act(() => {
        slider.dispatchEvent(ev);
      });
      expect(ev.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(slider);
    }

    const cmdBtn = findByTestId(el, 'settings-command-search') as HTMLButtonElement;
    const aboutBtn = findByTestId(el, 'settings-about') as HTMLButtonElement;
    act(() => {
      cmdBtn.focus();
    });
    expect(document.activeElement).toBe(cmdBtn);

    const arrowDown = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      cmdBtn.dispatchEvent(arrowDown);
    });
    expect(arrowDown.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(aboutBtn);
  });

  it('renders Show grid toggle and calls handler', () => {
    const onToggle = vi.fn();
    const el = renderIntoRoot(
      <SettingsMenu
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        showLockedViewGrid
        onToggleLockedViewGrid={onToggle}
      />,
    );
    const toggle = findByTestId(el, 'settings-locked-view-grid') as HTMLButtonElement;
    expect(toggle.textContent).toContain('Show grid');
    expect(toggle.textContent).toContain('ON');
    act(() => {
      toggle.click();
    });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('closes when clicking Diagnostics, About, or Command search while keeping toggles open', () => {
    const onClose = vi.fn();
    const onDiagnostics = vi.fn();
    const onAbout = vi.fn();
    const onCommandSearch = vi.fn();
    const onToggleGrid = vi.fn();
    const el = renderIntoRoot(
      <SettingsMenu
        onClose={onClose}
        onDiagnostics={onDiagnostics}
        onAbout={onAbout}
        onCommandSearch={onCommandSearch}
        showLockedViewGrid
        onToggleLockedViewGrid={onToggleGrid}
      />,
    );

    act(() => {
      (findByTestId(el, 'settings-locked-view-grid') as HTMLButtonElement).click();
    });
    expect(onToggleGrid).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      (findByTestId(el, 'settings-diagnostics') as HTMLButtonElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDiagnostics).toHaveBeenCalledTimes(1);

    act(() => {
      (findByTestId(el, 'settings-about') as HTMLButtonElement).click();
      (findByTestId(el, 'settings-command-search') as HTMLButtonElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(onAbout).toHaveBeenCalledTimes(1);
    expect(onCommandSearch).toHaveBeenCalledTimes(1);
  });

  it('gates Storage & diagnostics behind storageDiagnosticsPanel flag and renders set-03 About/Update labels', () => {
    const onStorageDiagnostics = vi.fn();
    const elOff = renderIntoRoot(
      <SettingsMenu
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onStorageDiagnostics={onStorageDiagnostics}
        storageUsageTag="14.2 MB"
      />,
    );
    expect(findByTestId(elOff, 'settings-storage-diagnostics')).toBeNull();
    unmount();

    setFeatureFlagOverride('storageDiagnosticsPanel', true);
    const onClose = vi.fn();
    const elOn = renderIntoRoot(
      <SettingsMenu
        onClose={onClose}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onStorageDiagnostics={onStorageDiagnostics}
        storageUsageTag="14.2 MB"
      />,
    );
    const storageItem = findByTestId(elOn, 'settings-storage-diagnostics') as HTMLButtonElement;
    expect(storageItem).not.toBeNull();
    expect(storageItem.textContent).toContain('Storage & diagnostics…');
    expect(storageItem.textContent).toContain('14.2 MB');
    act(() => {
      storageItem.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onStorageDiagnostics).toHaveBeenCalledTimes(1);
    unmount();

    const onAccept = vi.fn();
    const onDismiss = vi.fn();
    const elSet03 = renderIntoRoot(
      <>
        <AboutDialog visible appVersion="0.1.0" onClose={vi.fn()} />
        <UpdatePrompt
          visible
          isApplying={false}
          errorMessage={null}
          onAccept={onAccept}
          onDismiss={onDismiss}
        />
      </>,
    );
    expect(findByTestId(elSet03, 'about-dialog')?.textContent).toContain('About 3DAnywhere');
    expect(findByTestId(elSet03, 'about-dialog')?.textContent).toContain('LGPL-2.1');
    expect(findByTestId(elSet03, 'update-prompt-accept')?.textContent).toBe('Save & update');
    expect(findByTestId(elSet03, 'update-prompt-dismiss')?.textContent).toBe('Later');
  });

  it('renders Save and Save As in SettingsMenu and FilesMenu, calls onMenuOpen, omits Snapshots from Settings, and keeps Snapshots in FilesMenu', () => {
    const onSaveProject = vi.fn();
    const onSaveAsProject = vi.fn();
    const onClose = vi.fn();
    const onSettingsOpen = vi.fn();
    const onFilesOpen = vi.fn();
    const el = renderIntoRoot(
      <SettingsMenu
        onClose={onClose}
        onMenuOpen={onSettingsOpen}
        onSaveProject={onSaveProject}
        onSaveAsProject={onSaveAsProject}
        snapshots={[{ id: 'snap-1', label: 'Snapshot 1 · Today' }]}
        onRestoreSnapshot={vi.fn()}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
      />,
    );

    expect(onSettingsOpen).toHaveBeenCalledTimes(1);
    const saveBtn = findByTestId(el, 'settings-save') as HTMLButtonElement;
    const saveAsBtn = findByTestId(el, 'settings-save-as') as HTMLButtonElement;
    expect(saveBtn.textContent).toBe('Save');
    expect(saveAsBtn.textContent).toBe('Save As…');
    expect(el.textContent).not.toContain('SNAPSHOTS');
    expect(findByTestId(el, 'settings-snapshot-snap-1')).toBeNull();

    act(() => {
      saveBtn.click();
      saveAsBtn.click();
    });
    expect(onSaveProject).toHaveBeenCalledTimes(1);
    expect(onSaveAsProject).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();

    const filesEl = renderIntoRoot(
      <FilesMenu
        projectName="Alpha Plate"
        onClose={onClose}
        onSaveProject={onSaveProject}
        onSaveAsProject={onSaveAsProject}
        snapshots={[{ id: 'snap-1', label: 'Snapshot 1 · Today' }]}
        onRestoreSnapshot={vi.fn()}
        onMenuOpen={onFilesOpen}
      />,
    );
    expect(onFilesOpen).toHaveBeenCalledTimes(1);
    const filesSaveBtn = findByTestId(filesEl, 'files-save') as HTMLButtonElement;
    const filesSaveAsBtn = findByTestId(filesEl, 'files-save-as') as HTMLButtonElement;
    expect(filesSaveBtn.textContent).toBe('Save');
    expect(filesSaveAsBtn.textContent).toBe('Save As…');
    expect(filesEl.textContent).toContain('SNAPSHOTS');
    expect(findByTestId(filesEl, 'files-snapshot-snap-1')?.textContent).toBe('Snapshot 1 · Today');
    act(() => {
      filesSaveBtn.click();
      filesSaveAsBtn.click();
    });
    expect(onSaveProject).toHaveBeenCalledTimes(2);
    expect(onSaveAsProject).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it('handles SaveAsProjectDialog input, existing project overwrite selection, Enter, and Escape', () => {
    const onChange = vi.fn<(val: string) => void>();
    const onSave = vi.fn();
    const onSelectExisting = vi.fn();
    const onCancel = vi.fn();
    const el = renderIntoRoot(
      <SaveAsProjectDialog
        visible
        value="Alpha Plate"
        currentProjectId="p1"
        existingProjects={[
          { id: 'p1', name: 'Alpha Plate' },
          { id: 'p2', name: 'Beta Bracket' },
        ]}
        onChange={onChange}
        onSave={onSave}
        onSelectExisting={onSelectExisting}
        onCancel={onCancel}
      />,
    );

    const input = findByTestId(el, 'file-save-as-input') as HTMLInputElement;
    const applyBtn = findByTestId(el, 'file-save-as-apply') as HTMLButtonElement;
    const p1Row = findByTestId(el, 'file-save-as-item-p1') as HTMLButtonElement;
    const p2Row = findByTestId(el, 'file-save-as-item-p2') as HTMLButtonElement;
    expect(input.value).toBe('Alpha Plate');
    expect(applyBtn.disabled).toBe(false);
    expect(p1Row.textContent).toContain('Open now');
    expect(p2Row.textContent).toContain('Beta Bracket');

    act(() => {
      p2Row.click();
    });
    expect(onSelectExisting).toHaveBeenCalledWith({ id: 'p2', name: 'Beta Bracket' });

    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });
    expect(onSave).toHaveBeenCalledTimes(1);

    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(onCancel).toHaveBeenCalledTimes(1);

    act(() => {
      root?.render(
        <SaveAsProjectDialog
          visible
          value="   "
          existingProjects={[]}
          onChange={onChange}
          onSave={onSave}
          onSelectExisting={onSelectExisting}
          onCancel={onCancel}
        />,
      );
    });
    expect((findByTestId(el, 'file-save-as-apply') as HTMLButtonElement).disabled).toBe(true);
  });

  it('renders consolidated split Export + Share rows in FilesMenu and SettingsMenu and Share button in SvgExportDialog', () => {
    const onClose = vi.fn();
    const shareCallbacks = {
      onShareProject: vi.fn(),
      onShareStl: vi.fn(),
      onShare3mf: vi.fn(),
      onShareStep: vi.fn(),
      onShareObj: vi.fn(),
      onShareGlb: vi.fn(),
      onShareSvg: vi.fn(),
    };
    const filesEl = renderIntoRoot(
      <FilesMenu
        projectName="Alpha Plate"
        fileShareSupported
        onClose={onClose}
        onExportProject={vi.fn()}
        onExportStl={vi.fn()}
        onExport3mf={vi.fn()}
        onExportStep={vi.fn()}
        onExportObj={vi.fn()}
        onExportGlb={vi.fn()}
        onExportSvg={vi.fn()}
        {...shareCallbacks}
      />,
    );
    expect(findByTestId(filesEl, 'files-share-hint')).not.toBeNull();
    for (const key of ['3da', 'stl', '3mf', 'step', 'obj', 'glb', 'svg'] as const) {
      expect(findByTestId(filesEl, `files-export-${key}`)).not.toBeNull();
      const shareBtn = findByTestId(filesEl, `files-share-${key}`) as HTMLButtonElement;
      expect(shareBtn.textContent).toBe('Share…');
      act(() => {
        shareBtn.click();
      });
    }
    expect(countByTestId(filesEl, 'files-share-3da')).toBe(1);
    expect(filesEl.textContent).not.toContain('Share .3da');
    expect(onClose).not.toHaveBeenCalled();
    expect(shareCallbacks.onShareProject).toHaveBeenCalledTimes(1);
    expect(shareCallbacks.onShareStl).toHaveBeenCalledTimes(1);
    expect(shareCallbacks.onShare3mf).toHaveBeenCalledTimes(1);
    expect(shareCallbacks.onShareStep).toHaveBeenCalledTimes(1);
    expect(shareCallbacks.onShareObj).toHaveBeenCalledTimes(1);
    expect(shareCallbacks.onShareGlb).toHaveBeenCalledTimes(1);
    expect(shareCallbacks.onShareSvg).toHaveBeenCalledTimes(1);
    unmount();

    const settingsEl = renderIntoRoot(
      <SettingsMenu
        fileShareSupported
        onClose={onClose}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onExportProject={vi.fn()}
        onExportStl={vi.fn()}
        onExport3mf={vi.fn()}
        onExportStep={vi.fn()}
        onExportObj={vi.fn()}
        onExportGlb={vi.fn()}
        onExportSvg={vi.fn()}
        {...shareCallbacks}
      />,
    );
    expect(findByTestId(settingsEl, 'settings-share-hint')).not.toBeNull();
    for (const key of ['3da', 'stl', '3mf', 'step', 'obj', 'glb', 'svg'] as const) {
      expect(findByTestId(settingsEl, `settings-export-${key}`)).not.toBeNull();
      const shareBtn = findByTestId(settingsEl, `settings-share-${key}`) as HTMLButtonElement;
      expect(shareBtn.textContent).toBe('Share…');
      act(() => {
        shareBtn.click();
      });
    }
    expect(shareCallbacks.onShareProject).toHaveBeenCalledTimes(2);
    expect(shareCallbacks.onShareStl).toHaveBeenCalledTimes(2);
    expect(shareCallbacks.onShare3mf).toHaveBeenCalledTimes(2);
    expect(shareCallbacks.onShareStep).toHaveBeenCalledTimes(2);
    expect(shareCallbacks.onShareObj).toHaveBeenCalledTimes(2);
    expect(shareCallbacks.onShareGlb).toHaveBeenCalledTimes(2);
    expect(shareCallbacks.onShareSvg).toHaveBeenCalledTimes(2);
    expect(countByTestId(settingsEl, 'settings-share-3da')).toBe(1);
    expect(settingsEl.textContent).not.toContain('Share .3da');
    expect(onClose).toHaveBeenCalledTimes(7);
    unmount();

    const onShareDialog = vi.fn();
    const dlgEl = renderIntoRoot(
      <SvgExportDialog
        summary="1 sketch · 4 entities"
        scopes={[{ value: 'active', label: 'Active sketch', testId: 'svg-export-what-active' }]}
        scope="active"
        fileName="sketch.svg"
        units={[{ value: 'mm', label: 'mm', testId: 'svg-export-mm' }]}
        unit="mm"
        curves="native"
        construction="dashed"
        layers="per-sketch"
        strokeWidth="0.25"
        fileShareSupported
        onScope={vi.fn()}
        onFileName={vi.fn()}
        onUnit={vi.fn()}
        onCurves={vi.fn()}
        onConstruction={vi.fn()}
        onLayers={vi.fn()}
        onStrokeWidth={vi.fn()}
        onCancel={vi.fn()}
        onShare={onShareDialog}
        onApply={vi.fn()}
      />,
    );
    const dlgShareBtn = findByTestId(dlgEl, 'svg-export-share') as HTMLButtonElement;
    expect(dlgShareBtn.textContent).toBe('Share…');
    expect(findByTestId(dlgEl, 'svg-export-apply')).not.toBeNull();
    act(() => {
      dlgShareBtn.click();
    });
    expect(onShareDialog).toHaveBeenCalledTimes(1);
  });

  it('disables Files and Settings Export Share buttons with note when file Share is unsupported while keeping Download and Settings Share sheet active', () => {
    const onExportStl = vi.fn();
    const onSettingsShare = vi.fn();
    const onOpenShareSheet = vi.fn();
    const filesEl = renderIntoRoot(
      <FilesMenu
        projectName="Alpha Plate"
        fileShareSupported={false}
        onExportProject={vi.fn()}
        onShareProject={vi.fn()}
        onExportStl={onExportStl}
        onShareStl={vi.fn()}
        onExport3mf={vi.fn()}
        onShare3mf={vi.fn()}
        onExportStep={vi.fn()}
        onShareStep={vi.fn()}
        onExportObj={vi.fn()}
        onShareObj={vi.fn()}
        onExportGlb={vi.fn()}
        onShareGlb={vi.fn()}
        onExportSvg={vi.fn()}
        onShareSvg={vi.fn()}
      />,
    );
    expect(findByTestId(filesEl, 'files-share-unsupported-note')).not.toBeNull();
    for (const key of ['3da', 'stl', '3mf', 'step', 'obj', 'glb', 'svg'] as const) {
      expect((findByTestId(filesEl, `files-share-${key}`) as HTMLButtonElement).disabled).toBe(
        true,
      );
      expect((findByTestId(filesEl, `files-export-${key}`) as HTMLButtonElement).disabled).toBe(
        false,
      );
    }
    act(() => {
      (findByTestId(filesEl, 'files-export-stl') as HTMLButtonElement).click();
    });
    expect(onExportStl).toHaveBeenCalledTimes(1);
    unmount();

    const settingsEl = renderIntoRoot(
      <SettingsMenu
        fileShareSupported={false}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onExportStl={vi.fn()}
        onShareStl={onSettingsShare}
      />,
    );
    expect(findByTestId(settingsEl, 'settings-share-unsupported-note')).not.toBeNull();
    const settingsShareStl = findByTestId(settingsEl, 'settings-share-stl') as HTMLButtonElement;
    expect(settingsShareStl.disabled).toBe(true);
    expect((findByTestId(settingsEl, 'settings-export-stl') as HTMLButtonElement).disabled).toBe(
      false,
    );
    unmount();

    const settingsSheetEl = renderIntoRoot(
      <SettingsMenu
        fileShareSupported={false}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onOpenShareSheet={onOpenShareSheet}
        onExportStl={vi.fn()}
        onShareStl={onSettingsShare}
      />,
    );
    expect(findByTestId(settingsSheetEl, 'settings-share-hint')).not.toBeNull();
    expect(
      (findByTestId(settingsSheetEl, 'settings-share-stl') as HTMLButtonElement).disabled,
    ).toBe(false);
    const settingsShareSheetBtn = findByTestId(
      settingsSheetEl,
      'settings-share',
    ) as HTMLButtonElement;
    expect(settingsShareSheetBtn.disabled).toBe(false);
    act(() => {
      settingsShareSheetBtn.click();
    });
    expect(onOpenShareSheet).toHaveBeenCalledWith('project');
    expect(onSettingsShare).not.toHaveBeenCalled();
    unmount();

    const dlgEl = renderIntoRoot(
      <SvgExportDialog
        summary="1 sketch · 4 entities"
        scopes={[{ value: 'active', label: 'Active sketch', testId: 'svg-export-what-active' }]}
        scope="active"
        fileName="sketch.svg"
        units={[{ value: 'mm', label: 'mm', testId: 'svg-export-mm' }]}
        unit="mm"
        curves="native"
        construction="dashed"
        layers="per-sketch"
        strokeWidth="0.25"
        fileShareSupported={false}
        onScope={vi.fn()}
        onFileName={vi.fn()}
        onUnit={vi.fn()}
        onCurves={vi.fn()}
        onConstruction={vi.fn()}
        onLayers={vi.fn()}
        onStrokeWidth={vi.fn()}
        onCancel={vi.fn()}
        onShare={vi.fn()}
        onApply={vi.fn()}
      />,
    );
    expect((findByTestId(dlgEl, 'svg-export-share') as HTMLButtonElement).disabled).toBe(true);
    expect((findByTestId(dlgEl, 'svg-export-apply') as HTMLButtonElement).disabled).toBe(false);
    expect(findByTestId(dlgEl, 'svg-export-share-note')).not.toBeNull();
  });

  it('shows Copy error report in Settings when onCopyErrorReport is provided', () => {
    const onCopyErrorReport = vi.fn();
    const onClose = vi.fn();

    const offEl = renderIntoRoot(
      <SettingsMenu
        menuTransparency={20}
        onChangeMenuTransparency={vi.fn()}
        errorReportTag="2"
        onClose={onClose}
      />,
    );
    expect(findByTestId(offEl, 'settings-copy-error-report')).toBeNull();
    unmount();

    const onEl = renderIntoRoot(
      <SettingsMenu
        menuTransparency={20}
        onChangeMenuTransparency={vi.fn()}
        onCopyErrorReport={onCopyErrorReport}
        errorReportTag="2"
        onClose={onClose}
      />,
    );
    const btn = findByTestId(onEl, 'settings-copy-error-report') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toContain('Copy error report');
    expect(btn?.textContent).toContain('2');
    act(() => {
      btn?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onCopyErrorReport).toHaveBeenCalledTimes(1);
  });

  it('opens in-app Share choices sheet from Settings > Share… and from export-row Share buttons even when file Share is unsupported', () => {
    const onClose = vi.fn();
    const onOpenShareSheet = vi.fn();
    const onExportProject = vi.fn();
    const onExportStl = vi.fn();
    const onShareProject = vi.fn();
    const onShareStl = vi.fn();
    const el = renderIntoRoot(
      <SettingsMenu
        fileShareSupported={false}
        onClose={onClose}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onOpenShareSheet={onOpenShareSheet}
        onExportProject={onExportProject}
        onExportStl={onExportStl}
        onShareProject={onShareProject}
        onShareStl={onShareStl}
      />,
    );

    const shareBtn = findByTestId(el, 'settings-share') as HTMLButtonElement;
    expect(shareBtn).not.toBeNull();
    expect(shareBtn.textContent).toContain('Share…');
    act(() => {
      shareBtn.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenShareSheet).toHaveBeenCalledWith('project');

    const settingsShareStl = findByTestId(el, 'settings-share-stl') as HTMLButtonElement;
    expect(settingsShareStl.disabled).toBe(false);
    act(() => {
      settingsShareStl.click();
    });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onShareStl).not.toHaveBeenCalled();
    expect(onOpenShareSheet).toHaveBeenCalledWith('stl');

    act(() => {
      (findByTestId(el, 'settings-export-3da') as HTMLButtonElement).click();
      (findByTestId(el, 'settings-export-stl') as HTMLButtonElement).click();
    });
    expect(onExportProject).toHaveBeenCalledTimes(1);
    expect(onExportStl).toHaveBeenCalledTimes(1);
    expect(onOpenShareSheet).toHaveBeenCalledTimes(2);
  });
});
