import { useState, type ReactElement } from 'react';
import type {
  ElectronicsChromeRenderProps,
  ElectronicsRightTab,
} from '../useElectronicsModeSession';
import { ErcPanel } from './ErcPanel';
import { PartsLibraryPanel } from './PartsLibraryPanel';
import { SchematicCanvas } from './SchematicCanvas';
import { SchematicInspectorPanel } from './SchematicInspectorPanel';
import { SheetManagerPanel } from './SheetManagerPanel';
import './electronicsMode.css';

export type ElectronicsChromeProps = ElectronicsChromeRenderProps;

type InnerTabId = 'parts' | 'sheets' | 'inspect' | 'erc';

function InnerPanelTabs(props: {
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

function RightPanelTabs(props: {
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

function RightSidebarContent(props: {
  readonly chromeProps: ElectronicsChromeProps;
  readonly tab: ElectronicsRightTab;
}): ReactElement {
  const { chromeProps: p, tab } = props;
  if (tab === 'sheets') {
    return (
      <SheetManagerPanel
        data={p.data}
        pendingBusName={p.pendingBusName}
        onPendingBusNameChange={p.onPendingBusNameChange}
        onPickBusMemberLabel={p.onPickBusMemberLabel}
        onCommit={p.onCommit}
      />
    );
  }
  if (tab === 'erc') {
    return (
      <ErcPanel
        report={p.ercReport}
        onRunErc={p.onRunErc}
        onFocusFinding={(finding) => {
          p.onFocusFinding(finding);
        }}
      />
    );
  }
  return (
    <SchematicInspectorPanel
      data={p.data}
      selection={p.selection}
      highlightedNetId={p.highlightedNetId}
      pendingLabelName={p.pendingLabelName}
      hasClipboard={p.hasClipboard}
      onHighlightNet={p.onHighlightNet}
      onPendingLabelChange={p.onPendingLabelChange}
      onRotateSelection={p.onRotateSelection}
      onMirrorSelection={p.onMirrorSelection}
      onCopySelection={p.onCopySelection}
      onPasteClipboard={p.onPasteClipboard}
      onDeleteSelection={p.onDeleteSelection}
      onCommit={p.onCommit}
    />
  );
}

/**
 * Electronics Mode workspace chrome (Phase 2: Parts Library + Multi-Sheet Schematic + Inspect/Sheets/ERC).
 * Desktop: side panels beside the rails around the full schematic canvas.
 * Inner screen (752 x 835, fold crease x = 376): tabbed Parts/Sheets/Inspect/ERC card strictly left
 * of crease, schematic canvas right of crease, all touch targets >= 44 px.
 */
export function ElectronicsChrome(props: ElectronicsChromeProps): ReactElement {
  const [innerTab, setInnerTab] = useState<InnerTabId>('parts');
  const rightActive = innerTab !== 'parts';
  const displayedRightTab: ElectronicsRightTab = innerTab === 'parts' ? props.rightTab : innerTab;

  return (
    <div className="elec-root" data-testid="electronics-workspace">
      <InnerPanelTabs
        activeTab={innerTab}
        onChange={(tab) => {
          setInnerTab(tab);
          if (tab !== 'parts') props.onRightTabChange(tab);
        }}
      />
      <aside
        className={`elec-panel elec-panel--left${innerTab === 'parts' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Offline parts library"
      >
        <PartsLibraryPanel
          selectedLibraryPartId={props.selectedLibraryPartId}
          activeTool={props.tool}
          onSelectLibraryPart={props.onSelectLibraryPart}
          onStartPlace={(partId) => {
            props.onSelectLibraryPart(partId);
            props.onToolChange('place');
          }}
          onRotatePlacement={props.onRotatePlacement}
          onPickPower={(partId) => {
            props.onSelectLibraryPart(partId);
            props.onToolChange('power');
          }}
        />
      </aside>
      <SchematicCanvas
        data={props.data}
        tool={props.tool}
        selection={props.selection}
        selectedLibraryPartId={props.selectedLibraryPartId}
        placementRotation={props.placementRotation}
        highlightedNetId={props.highlightedNetId}
        pendingLabelName={props.pendingLabelName}
        pendingBusName={props.pendingBusName}
        ercFocus={props.ercFocus}
        onToolChange={props.onToolChange}
        onSelectionChange={props.onSelectionChange}
        onHighlightNet={props.onHighlightNet}
        onRotateSelection={props.onRotateSelection}
        onCopySelection={props.onCopySelection}
        onPasteClipboard={props.onPasteClipboard}
        onDeleteSelection={props.onDeleteSelection}
        onCommit={props.onCommit}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
      />
      <aside
        className={`elec-panel elec-panel--right${rightActive ? ' elec-panel--tab-active' : ''}`}
        aria-label="Schematic inspector, sheets, and ERC"
      >
        <RightPanelTabs
          activeTab={displayedRightTab}
          onChange={(tab) => {
            props.onRightTabChange(tab);
            if (rightActive) setInnerTab(tab);
          }}
        />
        <RightSidebarContent chromeProps={props} tab={displayedRightTab} />
      </aside>
    </div>
  );
}
