import type { ReactElement } from 'react';
import type { ElectronicsChromeRenderProps } from '../useElectronicsModeSession';
import { Pcb3dBoardPanel } from './Pcb3dBoardPanel';
import { Pcb3dEnclosurePanel } from './Pcb3dEnclosurePanel';

export type Pcb3dInnerTabId = 'board' | 'clash';

function Pcb3dInnerTabs(props: {
  readonly activeTab: Pcb3dInnerTabId;
  readonly onChange: (tab: Pcb3dInnerTabId) => void;
}): ReactElement {
  return (
    <div
      className="elec-inner-tabs elec-inner-tabs--pcb3d"
      role="tablist"
      aria-label="3D PCB panel tabs"
    >
      <button
        type="button"
        role="tab"
        aria-selected={props.activeTab === 'board'}
        data-testid="pcb3d-tab-board"
        className={`elec-inner-tab${props.activeTab === 'board' ? ' elec-inner-tab--on' : ''}`}
        onClick={() => {
          props.onChange('board');
        }}
      >
        Board
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={props.activeTab === 'clash'}
        data-testid="pcb3d-tab-clash"
        className={`elec-inner-tab${props.activeTab === 'clash' ? ' elec-inner-tab--on' : ''}`}
        onClick={() => {
          props.onChange('clash');
        }}
      >
        Clash
      </button>
    </div>
  );
}

/** `3D PCB` workspace view flanking the live Three.js `WorldViewCanvas` with sync & clearance panels. */
export function Pcb3dWorkspaceView(props: {
  readonly chromeProps: ElectronicsChromeRenderProps;
  readonly tab: Pcb3dInnerTabId;
  readonly setTab: (tab: Pcb3dInnerTabId) => void;
}): ReactElement {
  const { chromeProps: p, tab, setTab } = props;
  return (
    <>
      <Pcb3dInnerTabs activeTab={tab} onChange={setTab} />
      <aside
        className={`elec-panel elec-panel--left${tab === 'board' ? ' elec-panel--tab-active' : ''}`}
        aria-label="3D PCB settings and sync"
      >
        <Pcb3dBoardPanel
          data={p.data}
          onCommit={p.onCommit}
          onPush2dTo3d={p.onPush2dTo3d}
          onPull3dTo2d={p.onPull3dTo2d}
          onExportStl={p.onExportPcb3dStl}
          onExportStep={p.onExportPcb3dStep}
          onImportFootprint3dModel={p.onImportFootprint3dModel}
        />
      </aside>
      {p.renderClashOverlay()}
      <aside
        className={`elec-panel elec-panel--right${tab === 'clash' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Enclosure clearance and collisions"
      >
        <Pcb3dEnclosurePanel
          data={p.data}
          bodies={p.enclosureBodies}
          report={p.clearanceReport}
          onCommit={p.onCommit}
          onCreateShell={p.onCreateEnclosureShell}
          onRunClearance={p.onRunClearanceCheck}
          onFocusFinding={p.onFocusClearanceFinding}
        />
      </aside>
    </>
  );
}
