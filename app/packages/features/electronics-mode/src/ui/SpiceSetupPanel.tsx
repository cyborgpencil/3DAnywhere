import { useState, type ReactElement } from 'react';
import type { ElectronicsSimulationConfig, SpiceAnalysisKind } from '@3da/core';
import { SPICE_PRESETS } from '../model/spiceNetlistBuilder';

const ANALYSES: readonly { readonly id: SpiceAnalysisKind; readonly label: string }[] = [
  { id: 'op', label: 'DC OP' },
  { id: 'dc', label: 'DC' },
  { id: 'ac', label: 'AC' },
  { id: 'tran', label: 'Tran' },
];

function PairNumberInputs(props: {
  readonly leftLabel: string;
  readonly leftVal: number;
  readonly onLeft: (v: number) => void;
  readonly rightLabel: string;
  readonly rightVal: number;
  readonly onRight: (v: number) => void;
}): ReactElement {
  return (
    <div className="mfg-btn-grid">
      <label className="elec-field">
        <span>{props.leftLabel}</span>
        <input
          type="number"
          className="elec-input"
          value={String(props.leftVal)}
          onChange={(e) => {
            props.onLeft(Number.parseFloat(e.target.value) || 0);
          }}
        />
      </label>
      <label className="elec-field">
        <span>{props.rightLabel}</span>
        <input
          type="number"
          className="elec-input"
          value={String(props.rightVal)}
          onChange={(e) => {
            props.onRight(Number.parseFloat(e.target.value) || 0);
          }}
        />
      </label>
    </div>
  );
}

function SweepInputs(props: {
  readonly config: ElectronicsSimulationConfig;
  readonly onChange: (next: ElectronicsSimulationConfig) => void;
}): ReactElement {
  const { config, onChange } = props;
  if (config.analysis === 'op') {
    return <div className="elec-hint">Solves nonlinear DC operating point + digital gates.</div>;
  }
  if (config.analysis === 'dc') {
    return (
      <PairNumberInputs
        leftLabel="Start V"
        leftVal={config.dcStartV}
        onLeft={(v) => {
          onChange({ ...config, dcStartV: v });
        }}
        rightLabel="Stop V"
        rightVal={config.dcStopV}
        onRight={(v) => {
          onChange({ ...config, dcStopV: v });
        }}
      />
    );
  }
  if (config.analysis === 'ac') {
    return (
      <PairNumberInputs
        leftLabel="Start Hz"
        leftVal={config.acStartHz}
        onLeft={(v) => {
          onChange({ ...config, acStartHz: Math.max(1, v) });
        }}
        rightLabel="Stop Hz"
        rightVal={config.acStopHz}
        onRight={(v) => {
          onChange({ ...config, acStopHz: Math.max(10, v) });
        }}
      />
    );
  }
  return (
    <PairNumberInputs
      leftLabel="Step µs"
      leftVal={config.tranStepUs}
      onLeft={(v) => {
        onChange({ ...config, tranStepUs: Math.max(1, v) });
      }}
      rightLabel="Stop µs"
      rightVal={config.tranStopUs}
      onRight={(v) => {
        onChange({ ...config, tranStopUs: Math.max(20, v) });
      }}
    />
  );
}

function ProbeAndRunActions(props: {
  readonly config: ElectronicsSimulationConfig;
  readonly running: boolean;
  readonly status: string | null;
  readonly netlistText: string | null;
  readonly onChange: (next: ElectronicsSimulationConfig) => void;
  readonly onRun: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const [showNetlist, setShowNetlist] = useState(false);
  return (
    <>
      <div className="elec-label">Probes</div>
      <div className="mfg-layer-list">
        {props.config.probes.map((probe) => (
          <label key={probe.id} className="elec-check-row">
            <input
              type="checkbox"
              checked={probe.enabled}
              onChange={(e) => {
                props.onChange({
                  ...props.config,
                  probes: props.config.probes.map((p) =>
                    p.id === probe.id ? { ...p, enabled: e.target.checked } : p,
                  ),
                });
              }}
            />
            <span style={{ color: probe.colorHex }}>V({probe.nodeName})</span>
          </label>
        ))}
      </div>
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="sim-run-btn"
          className="elec-btn elec-btn--primary"
          disabled={props.running}
          onClick={props.onRun}
        >
          {props.running ? 'Running…' : 'Run Sim'}
        </button>
        <button
          type="button"
          data-testid="sim-cancel-btn"
          className="elec-btn"
          disabled={!props.running}
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
      <div className="mfg-status-box" data-testid="sim-status-box">
        {props.status ?? 'Ready (lazy worker: spiceSim.worker.ts)'}
      </div>
      {props.netlistText ? (
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            setShowNetlist((v) => !v);
          }}
        >
          {showNetlist ? 'Hide SPICE Netlist' : 'Show SPICE Netlist'}
        </button>
      ) : null}
      {showNetlist && props.netlistText ? (
        <pre className="sim-netlist-pre" data-testid="sim-netlist-pre">
          {props.netlistText}
        </pre>
      ) : null}
    </>
  );
}

/** Left sidebar for the `Sim` workspace: analysis mode, presets, probes, and lazy-worker controls. */
export function SpiceSetupPanel(props: {
  readonly config: ElectronicsSimulationConfig;
  readonly running: boolean;
  readonly status: string | null;
  readonly netlistText: string | null;
  readonly onChange: (next: ElectronicsSimulationConfig) => void;
  readonly onRun: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { config, onChange } = props;
  return (
    <div className="elec-panel-scroll" data-testid="sim-setup-panel">
      <div className="elec-panel-head">
        <span>SPICE Setup</span>
        <span className="elec-badge">Worker</span>
      </div>
      <section className="elec-section">
        <div className="elec-label">Analysis Mode</div>
        <div className="sim-analysis-grid">
          {ANALYSES.map((a) => (
            <button
              key={a.id}
              type="button"
              data-testid={`sim-analysis-${a.id}`}
              className={`elec-btn elec-btn--sm${config.analysis === a.id ? ' elec-btn--on' : ''}`}
              onClick={() => {
                onChange({ ...config, analysis: a.id });
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      </section>
      <section className="elec-section">
        <label className="elec-field">
          <span>Circuit Source</span>
          <select
            className="elec-select"
            data-testid="sim-preset-select"
            value={config.presetId ?? 'rc-lowpass'}
            onChange={(e) => {
              const id = e.target.value;
              const preset = SPICE_PRESETS.find((p) => p.id === id);
              const probes = preset
                ? preset.defaultProbes.map((node, idx) => ({
                    id: `p-${node}`,
                    nodeName: node,
                    kind: 'voltage' as const,
                    colorHex: idx === 0 ? '#ff9f1c' : idx === 1 ? '#2ec4c6' : '#a855f7',
                    enabled: true,
                  }))
                : config.probes;
              onChange({ ...config, presetId: id, probes });
            }}
          >
            {SPICE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="schematic">Active Schematic</option>
          </select>
        </label>
        <SweepInputs config={config} onChange={onChange} />
      </section>
      <section className="elec-section">
        <ProbeAndRunActions
          config={config}
          running={props.running}
          status={props.status}
          netlistText={props.netlistText}
          onChange={onChange}
          onRun={props.onRun}
          onCancel={props.onCancel}
        />
      </section>
    </div>
  );
}
