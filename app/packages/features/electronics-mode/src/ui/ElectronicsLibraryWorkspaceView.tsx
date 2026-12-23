import { useState, type ReactElement } from 'react';
import { getLibraryPart } from '../library';
import type { ElectronicsChromeRenderProps } from '../useElectronicsSessionTypes';
import { LibraryEditorCanvas } from './LibraryEditorCanvas';
import { LibraryEditorPanel, type LibRightTabId } from './LibraryEditorPanel';
import { LibraryManagerPanel } from './LibraryManagerPanel';

export type LibInnerTabId = 'mgr' | 'device' | 'ipc' | 'io';

/** Phase 8 Library Manager, Custom Device Editor, IPC-7351 Generator & Interop workspace view. */
export function ElectronicsLibraryWorkspaceView(props: {
  readonly chromeProps: ElectronicsChromeRenderProps;
  readonly tab: LibInnerTabId;
  readonly setTab: (tab: LibInnerTabId) => void;
}): ReactElement {
  const { chromeProps: p, tab, setTab } = props;
  const [selectedId, setSelectedId] = useState(p.selectedLibraryPartId);
  const [rightTab, setRightTab] = useState<LibRightTabId>('device');
  const selectedPart = getLibraryPart(selectedId, p.data.customLibrary) ?? null;
  const displayedRight: LibRightTabId = tab === 'mgr' ? rightTab : tab;

  return (
    <>
      <div
        className="elec-inner-tabs elec-inner-tabs--pcb4"
        role="tablist"
        aria-label="Library panel tabs"
      >
        {(
          [
            ['mgr', 'Mgr'],
            ['device', 'Dev'],
            ['ipc', 'IPC'],
            ['io', 'IO'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`lib-tab-${id}`}
            className={`elec-inner-tab${tab === id ? ' elec-inner-tab--on' : ''}`}
            onClick={() => {
              setTab(id);
              if (id !== 'mgr') setRightTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <aside
        className={`elec-panel elec-panel--left${tab === 'mgr' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Library Manager"
      >
        <LibraryManagerPanel
          data={p.data}
          selectedPartId={selectedId}
          onSelectPart={setSelectedId}
          onExportUsedLibraryJson={p.onExportUsedLibraryJson}
          onImportLibraryFile={p.onImportLibraryFile}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      </aside>
      <LibraryEditorCanvas part={selectedPart} />
      <aside
        className={`elec-panel elec-panel--right${tab !== 'mgr' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Device editor and IPC-7351 generator"
      >
        <LibraryEditorPanel
          data={p.data}
          selectedPart={selectedPart}
          activeTab={displayedRight}
          onTabChange={(t) => {
            setRightTab(t);
            if (tab !== 'mgr') setTab(t);
          }}
          onSelectPart={setSelectedId}
          onImportFootprint3dModel={p.onImportFootprint3dModel}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      </aside>
    </>
  );
}
