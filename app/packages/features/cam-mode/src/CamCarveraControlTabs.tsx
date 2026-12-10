import { useState, type ReactElement } from 'react';
import {
  CARVERA_AIR_MAX_RPM,
  buildConfigSetCommand,
  buildJogCommand,
  buildProbeCommand,
  buildSetZeroCommand,
  buildSpindleCommand,
  buildToolChangeCommand,
} from './carveraProtocol';
import './camMode.css';

function JogAxesRow(props: {
  readonly stepMm: number;
  readonly controlsEnabled: boolean;
  readonly onSend: (cmd: string) => void;
}): ReactElement {
  const btns: ReadonlyArray<{
    readonly label: string;
    readonly testId: string;
    readonly cmd: string;
  }> = [
    { label: 'Home $H', testId: 'cam-v4-home-btn', cmd: '$H' },
    { label: 'Y+', testId: 'cam-v4-jog-y-plus', cmd: buildJogCommand('Y', props.stepMm) },
    { label: 'Z+', testId: 'cam-v4-jog-z-plus', cmd: buildJogCommand('Z', props.stepMm) },
    { label: 'Zero XY', testId: 'cam-v4-zero-xy-btn', cmd: buildSetZeroCommand('XY') },
    { label: 'X-', testId: 'cam-v4-jog-x-minus', cmd: buildJogCommand('X', -props.stepMm) },
    { label: 'Y-', testId: 'cam-v4-jog-y-minus', cmd: buildJogCommand('Y', -props.stepMm) },
    { label: 'X+', testId: 'cam-v4-jog-x-plus', cmd: buildJogCommand('X', props.stepMm) },
    { label: 'Zero Z', testId: 'cam-v4-zero-z-btn', cmd: buildSetZeroCommand('Z') },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginTop: 6 }}>
      {btns.map((b) => (
        <button
          key={b.testId}
          type="button"
          className="dlg-btn cam-btn--sec cam-btn--mini"
          data-testid={b.testId}
          disabled={!props.controlsEnabled}
          onClick={() => {
            props.onSend(b.cmd);
          }}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}

function SpindleToolBox(props: {
  readonly controlsEnabled: boolean;
  readonly onSend: (cmd: string) => void;
}): ReactElement {
  const [rpm, setRpm] = useState<number>(12000);
  const [toolNum, setToolNum] = useState<number>(1);
  const [spindleOn, setSpindleOn] = useState(false);

  return (
    <div className="cam-laser-box">
      <strong>Spindle &amp; Manual Tool (Max {CARVERA_AIR_MAX_RPM} RPM · No ATC)</strong>
      <div className="dlg-row">
        <span className="dlg-row__label">RPM (M3)</span>
        <input
          type="number"
          min={0}
          max={CARVERA_AIR_MAX_RPM}
          step={500}
          className="cam-inp"
          data-testid="cam-v4-spindle-rpm"
          value={rpm}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) setRpm(Math.max(0, Math.min(CARVERA_AIR_MAX_RPM, v)));
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Tool (M6 T#)</span>
        <input
          type="number"
          min={0}
          max={999999}
          className="cam-inp"
          data-testid="cam-v4-tool-num"
          value={toolNum}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) setToolNum(Math.round(v));
          }}
        />
      </div>
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-spindle-btn"
          disabled={!props.controlsEnabled}
          onClick={() => {
            const next = !spindleOn;
            setSpindleOn(next);
            props.onSend(buildSpindleCommand(next, rpm));
          }}
        >
          {spindleOn ? 'M5 Stop' : 'M3 Spin'}
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-m6-btn"
          disabled={!props.controlsEnabled}
          onClick={() => {
            props.onSend(`${buildToolChangeCommand(toolNum)} ; M491`);
          }}
        >
          M6 / M491
        </button>
      </div>
    </div>
  );
}

/** Control & Jog tab: `$H`, `$J` step jog, `G54..G59.3`, `G10 L20`, Spindle `<=13k`, Manual `M6`/`M491`. */
export function CarveraJogSpindleTab(props: {
  readonly controlsEnabled: boolean;
  readonly onSend: (cmd: string) => void;
}): ReactElement {
  const [stepMm, setStepMm] = useState<number>(1);
  return (
    <div data-testid="cam-v4-jog-tab">
      <div className="cam-laser-box">
        <div className="dlg-row">
          <span className="dlg-row__label">Step mm</span>
          <select
            className="cam-sel"
            data-testid="cam-v4-jog-step"
            value={stepMm}
            onChange={(e) => {
              setStepMm(Number(e.target.value));
            }}
          >
            <option value={0.1}>0.1 mm</option>
            <option value={1}>1 mm</option>
            <option value={10}>10 mm</option>
          </select>
        </div>
        <JogAxesRow stepMm={stepMm} controlsEnabled={props.controlsEnabled} onSend={props.onSend} />
      </div>
      <SpindleToolBox controlsEnabled={props.controlsEnabled} onSend={props.onSend} />
    </div>
  );
}

function ProbeCyclesBox(props: {
  readonly controlsEnabled: boolean;
  readonly onSend: (cmd: string) => void;
}): ReactElement {
  const [probeKind, setProbeKind] = useState<'z' | 'xyz' | 'autolevel' | '3d-center'>('autolevel');
  return (
    <div className="cam-laser-box">
      <strong>Probing &amp; Auto-Level (Crash-protected T0 / T999990)</strong>
      <div className="dlg-row">
        <span className="dlg-row__label">Cycle</span>
        <select
          className="cam-sel"
          data-testid="cam-v4-probe-cycle"
          value={probeKind}
          onChange={(e) => {
            setProbeKind(e.target.value as 'z' | 'xyz' | 'autolevel' | '3d-center');
          }}
        >
          <option value="z">Z Probe (M495)</option>
          <option value="xyz">XYZ Corner Block (M495.3)</option>
          <option value="autolevel">Auto-Level Grid (M495 P1)</option>
          <option value="3d-center">3D Bore Center (M461)</option>
        </select>
      </div>
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-run-probe-btn"
          disabled={!props.controlsEnabled}
          onClick={() => {
            props.onSend(buildProbeCommand(probeKind));
          }}
        >
          Run Probe
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-clear-level-btn"
          disabled={!props.controlsEnabled}
          onClick={() => {
            props.onSend(buildProbeCommand('clear-level'));
          }}
        >
          Clear M370
        </button>
      </div>
    </div>
  );
}

function Ca1SettingsBox(props: {
  readonly controlsEnabled: boolean;
  readonly onSend: (cmd: string) => void;
}): ReactElement {
  const [beepOn, setBeepOn] = useState('true');
  return (
    <div className="cam-laser-box">
      <strong>CA1 Settings (`config-get-all -e`) &amp; Lights</strong>
      <div className="dlg-row">
        <span className="dlg-row__label">switch.beep.enable</span>
        <select
          className="cam-sel"
          data-testid="cam-v4-cfg-beep"
          value={beepOn}
          onChange={(e) => {
            setBeepOn(e.target.value);
            props.onSend(buildConfigSetCommand('switch.beep.enable', e.target.value));
          }}
        >
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      </div>
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-cfg-read-btn"
          disabled={!props.controlsEnabled}
          onClick={() => {
            props.onSend('config-get-all -e');
          }}
        >
          Read Config
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-light-btn"
          disabled={!props.controlsEnabled}
          onClick={() => {
            props.onSend('M821');
          }}
        >
          Light M821
        </button>
      </div>
    </div>
  );
}

/** Probe & Config tab: `M495` / `M495.3` / `M370` / `M460..M469`, `config-get-all`, Air lights. */
export function CarveraProbeSettingsTab(props: {
  readonly controlsEnabled: boolean;
  readonly onSend: (cmd: string) => void;
}): ReactElement {
  return (
    <div data-testid="cam-v4-probe-tab">
      <ProbeCyclesBox controlsEnabled={props.controlsEnabled} onSend={props.onSend} />
      <Ca1SettingsBox controlsEnabled={props.controlsEnabled} onSend={props.onSend} />
    </div>
  );
}
