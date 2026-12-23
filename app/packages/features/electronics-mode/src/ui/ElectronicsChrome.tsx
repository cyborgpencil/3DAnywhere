import { useState, type ReactElement } from 'react';
import type { ElectronicsChromeRenderProps } from '../useElectronicsModeSession';
import { PartsLibraryPanel } from './PartsLibraryPanel';
import { SchematicCanvas } from './SchematicCanvas';
import { SchematicInspectorPanel } from './SchematicInspectorPanel';
import './electronicsMode.css';

export type ElectronicsChromeProps = ElectronicsChromeRenderProps;

function InnerPanelTabs(props: {
  readonly activeTab: 'parts' | 'inspect';
  readonly onChange: (tab: 'parts' | 'inspect') => void;
}): ReactElement {
  return (
    <div className="elec-inner-tabs" role="tablist" aria-label="Electronics panel tabs">
      <button
        type="button"
        role="tab"
        aria-selected={props.activeTab === 'parts'}
        data-testid="elec-tab-parts"
        className={`elec-inner-tab${props.activeTab === 'parts' ? ' elec-inner-tab--on' : ''}`}
        onClick={() => {
          props.onChange('parts');
        }}
      >
        Parts
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={props.activeTab === 'inspect'}
        data-testid="elec-tab-inspect"
        className={`elec-inner-tab${props.activeTab === 'inspect' ? ' elec-inner-tab--on' : ''}`}
        onClick={() => {
          props.onChange('inspect');
        }}
      >
        Inspect
      </button>
    </div>
  );
}

/**
 * Electronics Mode workspace chrome (Phase 1: offline Parts Library + 2D Schematic + Inspector).
 * Desktop: side panels beside the rails around the full schematic canvas.
 * Inner screen (752 x 835, fold crease x = 376): tabbed Parts/Inspect card strictly left of
 * crease, schematic canvas right of crease, all touch targets >= 44 px.
 */
export function ElectronicsChrome(props: ElectronicsChromeProps): ReactElement {
  const [innerTab, setInnerTab] = useState<'parts' | 'inspect'>('parts');
  return (
    <div className="elec-root" data-testid="electronics-workspace">
      <InnerPanelTabs activeTab={innerTab} onChange={setInnerTab} />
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
        className={`elec-panel elec-panel--right${innerTab === 'inspect' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Schematic inspector and netlist"
      >
        <SchematicInspectorPanel
          data={props.data}
          selection={props.selection}
          highlightedNetId={props.highlightedNetId}
          pendingLabelName={props.pendingLabelName}
          hasClipboard={props.hasClipboard}
          onHighlightNet={props.onHighlightNet}
          onPendingLabelChange={props.onPendingLabelChange}
          onRotateSelection={props.onRotateSelection}
          onMirrorSelection={props.onMirrorSelection}
          onCopySelection={props.onCopySelection}
          onPasteClipboard={props.onPasteClipboard}
          onDeleteSelection={props.onDeleteSelection}
          onCommit={props.onCommit}
        />
      </aside>
    </div>
  );
}
