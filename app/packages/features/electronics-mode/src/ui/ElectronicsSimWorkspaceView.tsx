import { useState, type ReactElement } from 'react';
import { createDefaultSimulationConfig } from '../model/spiceNetlistBuilder';
import type { ElectronicsChromeRenderProps } from '../useElectronicsSessionTypes';
import { SignalThermalPanel, type SimRightTabId } from './SignalThermalPanel';
import { SpiceSetupPanel } from './SpiceSetupPanel';
import { SpiceWaveformCanvas } from './SpiceWaveformCanvas';

export type SimInnerTabId = 'setup' | 'si' | 'thermal';

/** Phase 9 Simulation workspace: lazy-worker SPICE, pan/zoom waveforms & SI/Thermal estimates. */
export function ElectronicsSimWorkspaceView(props: {
  readonly chromeProps: ElectronicsChromeRenderProps;
  readonly tab: SimInnerTabId;
  readonly setTab: (tab: SimInnerTabId) => void;
}): ReactElement {
  const { chromeProps: p, tab, setTab } = props;
  const config = p.data.simulation ?? createDefaultSimulationConfig();
  const [rightTab, setRightTab] = useState<SimRightTabId>('si');
  const displayedRight: SimRightTabId = tab === 'setup' ? rightTab : tab;

  return (
    <>
      <div
        className="elec-inner-tabs elec-inner-tabs--pcb"
        role="tablist"
        aria-label="Simulation panel tabs"
      >
        {(
          [
            ['setup', 'Setup'],
            ['si', 'SI Est'],
            ['thermal', 'Therm'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`sim-tab-${id}`}
            className={`elec-inner-tab${tab === id ? ' elec-inner-tab--on' : ''}`}
            onClick={() => {
              setTab(id);
              if (id !== 'setup') setRightTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <aside
        className={`elec-panel elec-panel--left${tab === 'setup' ? ' elec-panel--tab-active' : ''}`}
        aria-label="SPICE simulation setup"
      >
        <SpiceSetupPanel
          config={config}
          running={p.spiceRunning}
          status={p.spiceStatus}
          netlistText={p.spiceResult?.netlistText ?? null}
          onChange={(next) => {
            p.onCommit({ ...p.data, simulation: next }, 'Update SPICE settings');
          }}
          onRun={() => {
            p.onRunSpiceSim(config);
          }}
          onCancel={p.onCancelSpiceSim}
        />
      </aside>
      <SpiceWaveformCanvas result={p.spiceResult} />
      <aside
        className={`elec-panel elec-panel--right${tab !== 'setup' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Signal integrity and thermal estimates"
      >
        <SignalThermalPanel
          data={p.data}
          config={config}
          spiceResult={p.spiceResult}
          activeTab={displayedRight}
          onTabChange={(t) => {
            setRightTab(t);
            if (tab !== 'setup') setTab(t);
          }}
          onConfigChange={(next) => {
            p.onCommit({ ...p.data, simulation: next }, 'Update thermal ambient temp');
          }}
        />
      </aside>
    </>
  );
}
