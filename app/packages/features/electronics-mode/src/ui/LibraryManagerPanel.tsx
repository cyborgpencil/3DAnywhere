import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { CustomElectronicsPart, ElectronicsProjectData } from '@3da/core';
import { getAllLibraryParts } from '../library';
import { createBlankCustomPart, updateProjectFromLibrary } from '../library/customLibraryManager';

export type LibraryManagerPanelProps = {
  readonly data: ElectronicsProjectData;
  readonly selectedPartId: string;
  readonly onSelectPart: (partId: string) => void;
  readonly onExportUsedLibraryJson: () => void;
  readonly onImportLibraryFile: (fileName: string, content: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

type LibFilterMode = 'all' | 'custom' | 'starter';

const SAMPLE_KICAD_MOD = `(footprint "SOT-23-DEMO" (layer "F.Cu")
  (pad "1" smd rect (at -0.95 0.95) (size 0.6 0.7) (layers "F.Cu" "F.Paste" "F.Mask"))
  (pad "2" smd rect (at 0.95 0.95) (size 0.6 0.7) (layers "F.Cu" "F.Paste" "F.Mask"))
  (pad "3" smd rect (at 0 -0.95) (size 0.6 0.7) (layers "F.Cu" "F.Paste" "F.Mask"))
)`;

function LibraryActionGrid(props: {
  readonly onNewPart: () => void;
  readonly onUpdateProject: () => void;
  readonly onExportUsed: () => void;
  readonly onImportLibraryFile: (fileName: string, content: string) => void;
}): ReactElement {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="lib-new-part"
          className="elec-btn elec-btn--sm elec-btn--primary"
          onClick={props.onNewPart}
        >
          + New Part
        </button>
        <button
          type="button"
          data-testid="lib-update-project"
          className="elec-btn elec-btn--sm"
          onClick={props.onUpdateProject}
        >
          Update Proj
        </button>
        <button
          type="button"
          data-testid="lib-export-used"
          className="elec-btn elec-btn--sm"
          onClick={props.onExportUsed}
        >
          Export Used
        </button>
        <button
          type="button"
          data-testid="lib-import-btn"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            fileRef.current?.click();
          }}
        >
          Import IO
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".json,.3dalib.json,.sch,.brd,.kicad_sym,.kicad_mod,.kicad_pcb"
        data-testid="lib-import-input"
        style={{ display: 'none' }}
        onChange={(ev) => {
          const f = ev.target.files?.[0];
          if (!f) return;
          void f.text().then((txt) => {
            props.onImportLibraryFile(f.name, txt);
          });
          ev.target.value = '';
        }}
      />
      <button
        type="button"
        data-testid="lib-import-sample-kicad"
        className="elec-btn elec-btn--sm"
        onClick={() => {
          props.onImportLibraryFile('sample.kicad_mod', SAMPLE_KICAD_MOD);
        }}
      >
        + Sample KiCad Footprint
      </button>
    </>
  );
}

function LibraryFilterChips(props: {
  readonly filter: LibFilterMode;
  readonly onChange: (mode: LibFilterMode) => void;
}): ReactElement {
  return (
    <div className="elec-chip-row" role="tablist" aria-label="Library filter">
      {(['all', 'custom', 'starter'] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          role="tab"
          aria-selected={props.filter === mode}
          data-testid={`lib-filter-${mode}`}
          className={`elec-chip${props.filter === mode ? ' elec-chip--on' : ''}`}
          onClick={() => {
            props.onChange(mode);
          }}
        >
          {mode === 'all' ? 'All' : mode === 'custom' ? 'Custom' : 'Starter'}
        </button>
      ))}
    </div>
  );
}

/** Left sidebar for the `Lib` workspace: search, filter, create, update, export, and EAGLE/KiCad import. */
export function LibraryManagerPanel(props: LibraryManagerPanelProps): ReactElement {
  const { data } = props;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibFilterMode>('all');
  const customParts = useMemo(() => data.customLibrary ?? [], [data.customLibrary]);
  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return getAllLibraryParts(customParts).filter((p) => {
      if (filter === 'custom' && !p.isCustom) return false;
      if (filter === 'starter' && p.isCustom) return false;
      if (!needle) return true;
      return (
        p.name.toLowerCase().includes(needle) ||
        p.footprintId.toLowerCase().includes(needle) ||
        p.id.toLowerCase().includes(needle)
      );
    });
  }, [customParts, filter, query]);

  return (
    <div className="elec-panel__body" data-testid="lib-manager-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">Library Manager</h2>
        <span className="elec-panel__sub">{String(customParts.length)} custom</span>
      </div>
      <input
        type="search"
        className="elec-input"
        data-testid="lib-mgr-search"
        aria-label="Search library manager"
        placeholder="Search part or footprint..."
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
        }}
      />
      <LibraryFilterChips filter={filter} onChange={setFilter} />
      <LibraryActionGrid
        onNewPart={() => {
          const created: CustomElectronicsPart = createBlankCustomPart(customParts.length);
          props.onCommit(
            { ...data, customLibrary: [...customParts, created] },
            `Create custom part ${created.name}`,
          );
          props.onSelectPart(created.id);
          props.onToast(`Created ${created.name}`, 'success');
        }}
        onUpdateProject={() => {
          const res = updateProjectFromLibrary(data, customParts);
          props.onCommit(res.data, 'Update project from library');
          props.onToast(`Updated ${String(res.updatedCount)} placed part(s)`, 'success');
        }}
        onExportUsed={props.onExportUsedLibraryJson}
        onImportLibraryFile={props.onImportLibraryFile}
      />
      <ul className="elec-part-list" role="listbox" aria-label="Library parts">
        {items.slice(0, 80).map((part) => (
          <li key={part.id}>
            <button
              type="button"
              role="option"
              aria-selected={part.id === props.selectedPartId}
              data-testid={`lib-mgr-item-${part.id}`}
              className={`elec-part-row${part.id === props.selectedPartId ? ' elec-part-row--on' : ''}`}
              onClick={() => {
                props.onSelectPart(part.id);
              }}
            >
              <span className="elec-part-row__name">{part.name}</span>
              <span className="elec-part-row__meta">
                {part.isCustom ? `v${String(part.version ?? 1)} · ` : ''}
                {part.footprintId || 'Sym'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
