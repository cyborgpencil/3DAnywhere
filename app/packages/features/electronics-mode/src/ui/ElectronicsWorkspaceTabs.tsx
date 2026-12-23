import type { ReactElement } from 'react';
import type { ElectronicsWorkspaceView } from '../electronicsTools';
import type { ElectronicsRightTab } from '../useElectronicsSessionTypes';

export type InnerTabId = 'parts' | 'sheets' | 'inspect' | 'erc';
export type PcbInnerTabId = 'board' | 'route' | 'drc' | 'adv';
export type PcbRightTabId = 'route' | 'drc' | 'adv';

export function WorkspaceViewSwitcher(props: {
  readonly view: ElectronicsWorkspaceView;
  readonly onChange: (view: ElectronicsWorkspaceView) => void;
}): ReactElement {
  const views: readonly { readonly id: ElectronicsWorkspaceView; readonly label: string }[] = [
    { id: 'schematic', label: 'Schematic' },
    { id: 'pcb', label: '2D PCB' },
    { id: 'pcb3d', label: '3D PCB' },
    { id: 'mfg', label: 'Mfg' },
    { id: 'library', label: 'Lib' },
  ];
  return (
    <div
      className="elec-view-switch elec-view-switch--five"
      role="tablist"
      aria-label="Electronics workspace view"
    >
      {views.map((v) => (
        <button
          key={v.id}
          type="button"
          role="tab"
          aria-selected={props.view === v.id}
          data-testid={`elec-view-${v.id}`}
          className={`elec-view-btn${props.view === v.id ? ' elec-view-btn--on' : ''}`}
          onClick={() => {
            props.onChange(v.id);
          }}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

export function InnerPanelTabs(props: {
  readonly activeTab: InnerTabId;
  readonly onChange: (tab: InnerTabId) => void;
}): ReactElement {
  const tabs: readonly { readonly id: InnerTabId; readonly label: string }[] = [
    { id: 'parts', label: 'Parts' },
    { id: 'sheets', label: 'Sheets' },
    { id: 'inspect', label: 'Inspect' },
    { id: 'erc', label: 'ERC' },
  ];
  return (
    <div className="elec-inner-tabs" role="tablist" aria-label="Electronics panel tabs">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={props.activeTab === t.id}
          data-testid={`elec-tab-${t.id}`}
          className={`elec-inner-tab${props.activeTab === t.id ? ' elec-inner-tab--on' : ''}`}
          onClick={() => {
            props.onChange(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function PcbInnerTabs(props: {
  readonly activeTab: PcbInnerTabId;
  readonly onChange: (tab: PcbInnerTabId) => void;
}): ReactElement {
  const tabs: readonly {
    readonly id: PcbInnerTabId;
    readonly testId: string;
    readonly label: string;
  }[] = [
    { id: 'board', testId: 'pcb-tab-board', label: 'Board' },
    { id: 'route', testId: 'pcb-tab-ipc', label: 'Route' },
    { id: 'drc', testId: 'pcb-tab-drc', label: 'DRC' },
    { id: 'adv', testId: 'pcb-tab-adv', label: 'Adv' },
  ];
  return (
    <div
      className="elec-inner-tabs elec-inner-tabs--pcb4"
      role="tablist"
      aria-label="PCB panel tabs"
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={props.activeTab === t.id}
          data-testid={t.testId}
          className={`elec-inner-tab${props.activeTab === t.id ? ' elec-inner-tab--on' : ''}`}
          onClick={() => {
            props.onChange(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function RightPanelTabs(props: {
  readonly activeTab: ElectronicsRightTab;
  readonly onChange: (tab: ElectronicsRightTab) => void;
}): ReactElement {
  const tabs: readonly { readonly id: ElectronicsRightTab; readonly label: string }[] = [
    { id: 'inspect', label: 'Inspect' },
    { id: 'sheets', label: 'Sheets' },
    { id: 'erc', label: 'ERC' },
  ];
  return (
    <div className="elec-right-tabs" role="tablist" aria-label="Right panel tabs">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={props.activeTab === t.id}
          data-testid={`elec-right-tab-${t.id}`}
          className={`elec-btn elec-btn--sm${props.activeTab === t.id ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onChange(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function PcbRightTabs(props: {
  readonly tab: PcbRightTabId;
  readonly onChange: (tab: PcbRightTabId) => void;
}): ReactElement {
  const tabs: readonly {
    readonly id: PcbRightTabId;
    readonly testId: string;
    readonly label: string;
  }[] = [
    { id: 'route', testId: 'pcb-right-tab-route', label: 'Route' },
    { id: 'drc', testId: 'pcb-right-tab-drc', label: 'DRC' },
    { id: 'adv', testId: 'pcb-right-tab-adv', label: 'Adv' },
  ];
  return (
    <div
      className="elec-right-tabs elec-right-tabs--three"
      role="tablist"
      aria-label="PCB right tabs"
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={props.tab === t.id}
          data-testid={t.testId}
          className={`elec-btn elec-btn--sm${props.tab === t.id ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onChange(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
