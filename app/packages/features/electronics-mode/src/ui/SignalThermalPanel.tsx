import type { ReactElement } from 'react';
import type { ElectronicsProjectData, ElectronicsSimulationConfig } from '@3da/core';
import {
  computeSignalIntegrityEstimates,
  computeThermalEstimate,
} from '../model/signalThermalEstimates';
import type { SpiceSimulationResult } from '../model/spiceSolverEngine';

export type SimRightTabId = 'si' | 'thermal';

function SiSection(props: {
  readonly si: ReturnType<typeof computeSignalIntegrityEstimates>;
}): ReactElement {
  const { si } = props;
  return (
    <section className="elec-section" data-testid="sim-si-section">
      <div className="elec-hint">{si.disclaimer}</div>
      {si.nets.length === 0 ? (
        <div className="elec-hint">Route PCB traces to estimate R, Z0, and delay.</div>
      ) : (
        si.nets.slice(0, 12).map((n) => (
          <div key={n.netId} className="sim-metric-card">
            <div className="lib-map-row">
              <strong>{n.netName}</strong>
              <span>{n.lengthMm.toFixed(1)} mm</span>
            </div>
            <div className="elec-hint">
              R≈{n.dcResistanceMilliohm.toFixed(1)} mΩ · Z0≈{n.impedanceOhm.toFixed(0)} Ω · td≈
              {n.delayPs.toFixed(0)} ps
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function ThermalSection(props: {
  readonly thermal: ReturnType<typeof computeThermalEstimate>;
  readonly config: ElectronicsSimulationConfig;
  readonly onConfigChange: (next: ElectronicsSimulationConfig) => void;
}): ReactElement {
  const { thermal, config } = props;
  return (
    <section className="elec-section" data-testid="sim-thermal-section">
      <div className="elec-hint">{thermal.disclaimer}</div>
      <label className="elec-field">
        <span>Ambient Temp (°C)</span>
        <input
          type="number"
          className="elec-input"
          data-testid="sim-ambient-temp"
          value={String(config.ambientTempC)}
          onChange={(e) => {
            props.onConfigChange({
              ...config,
              ambientTempC: Number.parseFloat(e.target.value) || 25,
            });
          }}
        />
      </label>
      <div className="mfg-status-box">
        Total ≈ {thermal.totalPowerW.toFixed(2)} W · Max ≈ {thermal.maxTempC.toFixed(1)} °C
      </div>
      {thermal.components.slice(0, 10).map((c) => (
        <div key={c.refDes} className="sim-metric-card">
          <div className="lib-map-row">
            <strong>{c.refDes}</strong>
            <span>
              {c.tempC.toFixed(1)} °C ({c.status.toUpperCase()})
            </span>
          </div>
          <div className="elec-hint">
            {c.powerW.toFixed(3)} W · θJA≈{String(c.thetaJaCW)} °C/W · ΔT≈+{c.deltaTC.toFixed(1)} °C
          </div>
        </div>
      ))}
    </section>
  );
}

/** Right sidebar displaying clearly labeled offline Signal-Integrity and Thermal estimates. */
export function SignalThermalPanel(props: {
  readonly data: ElectronicsProjectData;
  readonly config: ElectronicsSimulationConfig;
  readonly spiceResult: SpiceSimulationResult | null;
  readonly activeTab: SimRightTabId;
  readonly onTabChange: (tab: SimRightTabId) => void;
  readonly onConfigChange: (next: ElectronicsSimulationConfig) => void;
}): ReactElement {
  const { data, config, activeTab } = props;
  const si = computeSignalIntegrityEstimates(data);
  const thermal = computeThermalEstimate(
    data,
    props.spiceResult?.elementPowersW ?? {},
    config.ambientTempC,
  );
  return (
    <div className="elec-panel-scroll" data-testid="sim-estimates-panel">
      <div className="sim-est-banner" data-testid="sim-estimate-banner">
        OFFLINE ESTIMATE — Analytical approximation only
      </div>
      <div className="sim-two-tabs" role="tablist" aria-label="Estimate panels">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'si'}
          data-testid="sim-est-tab-si"
          className={`elec-btn elec-btn--sm${activeTab === 'si' ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onTabChange('si');
          }}
        >
          SI (Est.)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'thermal'}
          data-testid="sim-est-tab-thermal"
          className={`elec-btn elec-btn--sm${activeTab === 'thermal' ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onTabChange('thermal');
          }}
        >
          Thermal (Est.)
        </button>
      </div>
      {activeTab === 'si' ? (
        <SiSection si={si} />
      ) : (
        <ThermalSection thermal={thermal} config={config} onConfigChange={props.onConfigChange} />
      )}
    </div>
  );
}
