import { useState, type ReactElement } from 'react';
import type { CustomElectronicsPart } from '@3da/core';
import {
  DEFAULT_IPC_SPECS,
  generateIpcPackagePart,
  type IpcDensityLevel,
  type IpcPackageFamily,
  type IpcPackageSpec,
} from '../model/ipcPackageGenerator';

const FAMILIES: readonly IpcPackageFamily[] = ['CHIP', 'SOIC', 'QFP', 'QFN', 'DIP', 'BGA'];
const DENSITIES: readonly IpcDensityLevel[] = ['L', 'N', 'M'];

function IpcDimInputs(props: {
  readonly spec: IpcPackageSpec;
  readonly onChange: (next: IpcPackageSpec) => void;
}): ReactElement {
  const { spec, onChange } = props;
  return (
    <div className="mfg-btn-grid">
      <label className="elec-field">
        <span>Pins</span>
        <input
          type="number"
          min="2"
          max="128"
          className="elec-input"
          data-testid="ipc-pins-input"
          value={String(spec.pinCount)}
          onChange={(e) => {
            onChange({ ...spec, pinCount: Math.max(2, Number.parseInt(e.target.value, 10) || 2) });
          }}
        />
      </label>
      <label className="elec-field">
        <span>Pitch mm</span>
        <input
          type="number"
          step="0.05"
          min="0.2"
          className="elec-input"
          data-testid="ipc-pitch-input"
          value={String(spec.pitchMm)}
          onChange={(e) => {
            onChange({
              ...spec,
              pitchMm: Math.max(0.2, Number.parseFloat(e.target.value) || 0.5),
            });
          }}
        />
      </label>
      <label className="elec-field">
        <span>Body W</span>
        <input
          type="number"
          step="0.1"
          min="0.5"
          className="elec-input"
          value={String(spec.bodyWidthMm)}
          onChange={(e) => {
            onChange({
              ...spec,
              bodyWidthMm: Math.max(0.5, Number.parseFloat(e.target.value) || 1),
            });
          }}
        />
      </label>
      <label className="elec-field">
        <span>Body L</span>
        <input
          type="number"
          step="0.1"
          min="0.5"
          className="elec-input"
          value={String(spec.bodyLengthMm)}
          onChange={(e) => {
            onChange({
              ...spec,
              bodyLengthMm: Math.max(0.5, Number.parseFloat(e.target.value) || 1),
            });
          }}
        />
      </label>
    </div>
  );
}

/** IPC-7351B/C compliant package generator panel (CHIP, SOIC, QFP, QFN, DIP, BGA). */
export function IpcGeneratorPanel(props: {
  readonly onGeneratePart: (part: CustomElectronicsPart) => void;
}): ReactElement {
  const [spec, setSpec] = useState<IpcPackageSpec>(DEFAULT_IPC_SPECS.SOIC);
  const preview = generateIpcPackagePart(spec);

  return (
    <div className="elec-section" data-testid="lib-ipc-panel">
      <div className="elec-label">IPC-7351 Family</div>
      <div className="lib-pill-grid">
        {FAMILIES.map((fam) => (
          <button
            key={fam}
            type="button"
            data-testid={`ipc-family-${fam}`}
            className={`elec-btn elec-btn--sm${spec.family === fam ? ' elec-btn--on' : ''}`}
            onClick={() => {
              setSpec(DEFAULT_IPC_SPECS[fam]);
            }}
          >
            {fam}
          </button>
        ))}
      </div>
      <div className="elec-label">Density Level (Toe / Heel / Side)</div>
      <div className="lib-density-tabs">
        {DENSITIES.map((d) => (
          <button
            key={d}
            type="button"
            data-testid={`ipc-density-${d}`}
            className={`elec-btn elec-btn--sm${spec.density === d ? ' elec-btn--on' : ''}`}
            onClick={() => {
              setSpec({ ...spec, density: d });
            }}
          >
            {d === 'L' ? 'Least' : d === 'N' ? 'Nom' : 'Most'}
          </button>
        ))}
      </div>
      <IpcDimInputs spec={spec} onChange={setSpec} />
      {spec.family === 'QFN' ? (
        <label className="elec-field">
          <span>Thermal EP (mm)</span>
          <input
            type="number"
            step="0.05"
            min="0"
            className="elec-input"
            value={String(spec.thermalPadMm ?? 0)}
            onChange={(e) => {
              setSpec({
                ...spec,
                thermalPadMm: Math.max(0, Number.parseFloat(e.target.value) || 0),
              });
            }}
          />
        </label>
      ) : null}
      <div className="mfg-status-box" data-testid="ipc-generated-name">
        {preview.footprintId} ({String(preview.footprintPads.length)} pads)
      </div>
      <button
        type="button"
        data-testid="ipc-generate-btn"
        className="elec-btn elec-btn--primary"
        onClick={() => {
          props.onGeneratePart(preview);
        }}
      >
        Generate &amp; Save IPC Part
      </button>
    </div>
  );
}
