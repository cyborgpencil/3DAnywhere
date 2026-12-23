import { useEffect, useState, type ReactElement } from 'react';
import { syncCustomLibraryParts } from '../library';
import { DRC_PRESETS } from '../model/drcPresets';
import { buildPcb3dOverlaySpec } from '../model/pcb3dModel';
import { quickRouteAirwires } from '../model/routingAssists';
import type {
  ElectronicsChromeRenderProps,
  ElectronicsRightTab,
} from '../useElectronicsModeSession';
import {
  InnerPanelTabs,
  PcbInnerTabs,
  PcbRightTabs,
  RightPanelTabs,
  WorkspaceViewSwitcher,
  type InnerTabId,
  type PcbInnerTabId,
  type PcbRightTabId,
} from './ElectronicsWorkspaceTabs';
import { ErcPanel } from './ErcPanel';
import {
  ElectronicsLibraryWorkspaceView,
  type LibInnerTabId,
} from './ElectronicsLibraryWorkspaceView';
import { ElectronicsSimWorkspaceView, type SimInnerTabId } from './ElectronicsSimWorkspaceView';
import { PartsLibraryPanel } from './PartsLibraryPanel';
import { Pcb3dWorkspaceView, type Pcb3dInnerTabId } from './Pcb3dWorkspaceView';
import { PcbAdvancedRoutingPanel } from './PcbAdvancedRoutingPanel';
import { PcbBoardPanel } from './PcbBoardPanel';
import { PcbCanvas } from './PcbCanvas';
import { PcbMfgWorkspaceView, type PcbMfgInnerTabId } from './PcbMfgWorkspaceView';
import { PcbPoursAndDrcPanel } from './PcbPoursAndDrcPanel';
import { PcbRouteAndIpcPanel } from './PcbRouteAndIpcPanel';
import { SchematicCanvas } from './SchematicCanvas';
import { SchematicInspectorPanel } from './SchematicInspectorPanel';
import { SheetManagerPanel } from './SheetManagerPanel';
import './electronicsMode.css';

export type ElectronicsChromeProps = ElectronicsChromeRenderProps;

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
      <ErcPanel report={p.ercReport} onRunErc={p.onRunErc} onFocusFinding={p.onFocusFinding} />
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

function PcbRightSidebar(props: {
  readonly chromeProps: ElectronicsChromeProps;
  readonly rightActive: boolean;
  readonly displayedTab: PcbRightTabId;
  readonly onSelectTab: (tab: PcbRightTabId) => void;
}): ReactElement {
  const { chromeProps: p, displayedTab, rightActive } = props;
  return (
    <aside
      className={`elec-panel elec-panel--right${rightActive ? ' elec-panel--tab-active' : ''}`}
      aria-label="Routing, copper pours, DRC, and autorouter"
    >
      <PcbRightTabs tab={displayedTab} onChange={props.onSelectTab} />
      {displayedTab === 'adv' ? (
        <PcbAdvancedRoutingPanel
          data={p.data}
          activeLayer={p.pcbLayer}
          highlightedNetId={p.highlightedNetId}
          autorouterStatus={p.autorouterStatus}
          autorouterRunning={p.autorouterRunning}
          onRunAutorouter={p.onRunAutorouter}
          onCancelAutorouter={p.onCancelAutorouter}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      ) : displayedTab === 'drc' ? (
        <PcbPoursAndDrcPanel
          data={p.data}
          activeLayer={p.pcbLayer}
          drcReport={p.drcReport}
          onRunDrc={p.onRunDrc}
          onFocusDrcFinding={p.onFocusDrcFinding}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      ) : (
        <PcbRouteAndIpcPanel
          data={p.data}
          activeNetClassId={p.activeNetClassId}
          highlightedNetId={p.highlightedNetId}
          onActiveNetClassChange={p.onActiveNetClassChange}
          onHighlightNet={p.onHighlightNet}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      )}
    </aside>
  );
}

function PcbWorkspaceView(props: {
  readonly chromeProps: ElectronicsChromeProps;
  readonly pcbTab: PcbInnerTabId;
  readonly setPcbTab: (tab: PcbInnerTabId) => void;
}): ReactElement {
  const { chromeProps: p, pcbTab, setPcbTab } = props;
  const rightActive = pcbTab !== 'board';
  const displayedTab: PcbRightTabId = pcbTab === 'board' ? p.pcbRightTab : pcbTab;
  const handleQuickRoute = (): void => {
    const clr = DRC_PRESETS[p.data.pcb2d.drcPreset].minClearanceMm;
    const res = quickRouteAirwires(p.data, {
      layer: p.pcbLayer,
      angleMode: p.pcbAngleMode,
      clearanceMm: clr,
    });
    if (res.routedCount > 0) p.onCommit(res.data, `Quick Route ${String(res.routedCount)} net(s)`);
    p.onToast(
      `Quick Route: ${String(res.routedCount)} routed, ${String(res.remainingCount)} open`,
      res.remainingCount === 0 ? 'success' : 'warn',
    );
  };
  return (
    <>
      <PcbInnerTabs
        activeTab={pcbTab}
        onChange={(tab) => {
          setPcbTab(tab);
          if (tab !== 'board') p.onPcbRightTabChange(tab);
        }}
      />
      <aside
        className={`elec-panel elec-panel--left${pcbTab === 'board' ? ' elec-panel--tab-active' : ''}`}
        aria-label="PCB board and footprints"
      >
        <PcbBoardPanel
          data={p.data}
          mechanicalSketches={p.mechanicalSketches}
          selectedFootprintIds={p.selectedFootprintIds}
          onSelectFootprints={p.onSelectFootprints}
          onCrossProbeToSchematic={p.onCrossProbeToSchematic}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      </aside>
      <PcbCanvas
        data={p.data}
        tool={p.pcbTool}
        layer={p.pcbLayer}
        angleMode={p.pcbAngleMode}
        bendFlip={p.pcbBendFlip}
        assistMode={p.routingAssistMode}
        drcFocus={p.drcFocus}
        selectedFootprintIds={p.selectedFootprintIds}
        highlightedNetId={p.highlightedNetId}
        onToolChange={p.onPcbToolChange}
        onLayerChange={p.onPcbLayerChange}
        onAngleModeChange={p.onPcbAngleModeChange}
        onToggleBendFlip={p.onToggleBendFlip}
        onAssistModeChange={p.onRoutingAssistModeChange}
        onQuickRoute={handleQuickRoute}
        onSelectFootprints={p.onSelectFootprints}
        onHighlightNet={p.onHighlightNet}
        onRotateFootprint={p.onRotateFootprint}
        onCommit={p.onCommit}
        onUndo={p.onUndo}
        onRedo={p.onRedo}
        onToast={p.onToast}
      />
      <PcbRightSidebar
        chromeProps={p}
        rightActive={rightActive}
        displayedTab={displayedTab}
        onSelectTab={(tab) => {
          p.onPcbRightTabChange(tab);
          if (rightActive) setPcbTab(tab);
        }}
      />
    </>
  );
}

function SchematicWorkspaceView(props: {
  readonly chromeProps: ElectronicsChromeProps;
  readonly innerTab: InnerTabId;
  readonly setInnerTab: (tab: InnerTabId) => void;
}): ReactElement {
  const { chromeProps: p, innerTab, setInnerTab } = props;
  const rightActive = innerTab !== 'parts';
  const displayedRightTab: ElectronicsRightTab = innerTab === 'parts' ? p.rightTab : innerTab;
  return (
    <>
      <InnerPanelTabs
        activeTab={innerTab}
        onChange={(tab) => {
          setInnerTab(tab);
          if (tab !== 'parts') p.onRightTabChange(tab);
        }}
      />
      <aside
        className={`elec-panel elec-panel--left${innerTab === 'parts' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Offline parts library"
      >
        <PartsLibraryPanel
          selectedLibraryPartId={p.selectedLibraryPartId}
          activeTool={p.tool}
          onSelectLibraryPart={p.onSelectLibraryPart}
          onStartPlace={(partId) => {
            p.onSelectLibraryPart(partId);
            p.onToolChange('place');
          }}
          onRotatePlacement={p.onRotatePlacement}
          onPickPower={(partId) => {
            p.onSelectLibraryPart(partId);
            p.onToolChange('power');
          }}
        />
      </aside>
      <SchematicCanvas
        data={p.data}
        tool={p.tool}
        selection={p.selection}
        selectedLibraryPartId={p.selectedLibraryPartId}
        placementRotation={p.placementRotation}
        highlightedNetId={p.highlightedNetId}
        pendingLabelName={p.pendingLabelName}
        pendingBusName={p.pendingBusName}
        ercFocus={p.ercFocus}
        onToolChange={p.onToolChange}
        onSelectionChange={p.onSelectionChange}
        onHighlightNet={p.onHighlightNet}
        onRotateSelection={p.onRotateSelection}
        onCopySelection={p.onCopySelection}
        onPasteClipboard={p.onPasteClipboard}
        onDeleteSelection={p.onDeleteSelection}
        onCommit={p.onCommit}
        onUndo={p.onUndo}
        onRedo={p.onRedo}
      />
      <aside
        className={`elec-panel elec-panel--right${rightActive ? ' elec-panel--tab-active' : ''}`}
        aria-label="Schematic inspector, sheets, and ERC"
      >
        <RightPanelTabs
          activeTab={displayedRightTab}
          onChange={(tab) => {
            p.onRightTabChange(tab);
            if (rightActive) setInnerTab(tab);
          }}
        />
        <RightSidebarContent chromeProps={p} tab={displayedRightTab} />
      </aside>
    </>
  );
}

/** Electronics Mode workspace chrome (Phases 1-9). */
export function ElectronicsChrome(props: ElectronicsChromeProps): ReactElement {
  const [innerTab, setInnerTab] = useState<InnerTabId>('parts');
  const [pcbTab, setPcbTab] = useState<PcbInnerTabId>('board');
  const [pcb3dTab, setPcb3dTab] = useState<Pcb3dInnerTabId>('board');
  const [mfgTab, setMfgTab] = useState<PcbMfgInnerTabId>('exports');
  const [libTab, setLibTab] = useState<LibInnerTabId>('mgr');
  const [simTab, setSimTab] = useState<SimInnerTabId>('setup');
  const wants3d = props.workspaceView === 'pcb3d' || props.data.pcb3d.showInPartMode === true;
  const { data, clearanceReport, pcb3dFocusRefDes, onPcb3dOverlayChange } = props;
  useEffect(() => {
    syncCustomLibraryParts(data.customLibrary);
  }, [data.customLibrary]);
  useEffect(() => {
    if (!wants3d) onPcb3dOverlayChange(null);
    else onPcb3dOverlayChange(buildPcb3dOverlaySpec(data, clearanceReport, pcb3dFocusRefDes));
  }, [clearanceReport, data, onPcb3dOverlayChange, pcb3dFocusRefDes, wants3d]);
  return (
    <div
      className={`elec-root${props.workspaceView === 'pcb3d' ? ' elec-root--3d' : ''}`}
      data-testid="electronics-workspace"
      data-view={props.workspaceView}
    >
      <WorkspaceViewSwitcher view={props.workspaceView} onChange={props.onWorkspaceViewChange} />
      {props.workspaceView === 'sim' ? (
        <ElectronicsSimWorkspaceView chromeProps={props} tab={simTab} setTab={setSimTab} />
      ) : props.workspaceView === 'library' ? (
        <ElectronicsLibraryWorkspaceView chromeProps={props} tab={libTab} setTab={setLibTab} />
      ) : props.workspaceView === 'mfg' ? (
        <PcbMfgWorkspaceView chromeProps={props} tab={mfgTab} setTab={setMfgTab} />
      ) : props.workspaceView === 'pcb3d' ? (
        <Pcb3dWorkspaceView chromeProps={props} tab={pcb3dTab} setTab={setPcb3dTab} />
      ) : props.workspaceView === 'pcb' ? (
        <PcbWorkspaceView chromeProps={props} pcbTab={pcbTab} setPcbTab={setPcbTab} />
      ) : (
        <SchematicWorkspaceView chromeProps={props} innerTab={innerTab} setInnerTab={setInnerTab} />
      )}
    </div>
  );
}
