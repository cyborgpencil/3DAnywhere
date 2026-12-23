import type { ReactElement } from 'react';
import type { ElectronicsProjectData } from '@3da/core';
import type { DrcFinding, DrcReport } from '../model/drcEngine';
import { DRC_PRESET_LIST, DRC_PRESETS } from '../model/drcPresets';
import {
  addCopperPour,
  addKeepoutZone,
  deleteCopperPour,
  deleteKeepoutZone,
  setDrcPreset,
  setTeardropsEnabled,
  updateCopperPour,
} from '../model/pcbPourOps';
import type { PcbRouteLayer } from '../model/pcbRouting';

function DrcPresetSection(props: {
  readonly data: ElectronicsProjectData;
  readonly drcReport: DrcReport | null;
  readonly onRunDrc: () => void;
  readonly onFocusDrcFinding: (finding: DrcFinding) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data, drcReport } = props;
  const active = DRC_PRESETS[data.pcb2d.drcPreset];
  return (
    <section className="elec-selected-card" data-testid="pcb-drc-panel">
      <div className="elec-selected-card__title">DRC Presets</div>
      <div className="elec-unit-row">
        {DRC_PRESET_LIST.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`drc-preset-${preset.id}`}
            className={`elec-btn elec-btn--sm${data.pcb2d.drcPreset === preset.id ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onCommit(setDrcPreset(data, preset.id), `DRC preset: ${preset.shortLabel}`);
              props.onToast(`DRC preset: ${preset.label}`);
            }}
          >
            {preset.shortLabel}
          </button>
        ))}
      </div>
      <p className="elec-hint" data-testid="drc-preset-rules">
        {active.minTraceWidthMm.toFixed(2)}mm trace/clr · {active.minDrillMm.toFixed(1)}mm drill ·{' '}
        {active.minAnnularRingMm.toFixed(2)}mm ring · max {String(active.maxLayers)}L
      </p>
      <button
        type="button"
        data-testid="pcb-drc-run"
        className="elec-btn elec-btn--primary"
        onClick={props.onRunDrc}
      >
        Run DRC
      </button>
      {drcReport && (
        <>
          <div className="elec-attr-pill" data-testid="pcb-drc-summary">
            <span>{String(drcReport.errorCount)} err</span>
            <span>{String(drcReport.warningCount)} warn</span>
          </div>
          <ul className="elec-net-list" data-testid="pcb-drc-list">
            {drcReport.findings.length === 0 && (
              <li className="elec-net-badge">Clean — 0 DRC violations</li>
            )}
            {drcReport.findings.slice(0, 24).map((f, idx) => (
              <li key={f.id}>
                <button
                  type="button"
                  data-testid={`pcb-drc-item-${String(idx)}`}
                  className={`elec-erc-row elec-erc-row--${f.severity}`}
                  onClick={() => {
                    props.onFocusDrcFinding(f);
                  }}
                >
                  <span className="elec-erc-row__badge">
                    {f.severity === 'error' ? 'ERR' : 'WARN'} · {f.code}
                  </span>
                  <span className="elec-erc-row__msg">{f.message}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function PourItemRow(props: {
  readonly data: ElectronicsProjectData;
  readonly pour: NonNullable<ElectronicsProjectData['pcb2d']['pours']>[number];
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data, pour } = props;
  return (
    <div className="elec-fields" data-testid={`pcb-pour-row-${pour.id}`}>
      <div className="elec-attr-pill">
        <span>
          {pour.name} (R{String(pour.rank)})
        </span>
        <button
          type="button"
          className="elec-chip"
          onClick={() => {
            props.onCommit(deleteCopperPour(data, pour.id), 'Delete copper pour');
          }}
        >
          ×
        </button>
      </div>
      <div className="elec-unit-row">
        <button
          type="button"
          data-testid={`pcb-pour-fill-${pour.id}`}
          className={`elec-chip${pour.fillStyle === 'hatched' ? ' elec-chip--on' : ''}`}
          onClick={() => {
            props.onCommit(
              updateCopperPour(data, pour.id, {
                fillStyle: pour.fillStyle === 'solid' ? 'hatched' : 'solid',
              }),
              'Toggle pour fill style',
            );
          }}
        >
          {pour.fillStyle === 'hatched' ? 'Hatched' : 'Solid'}
        </button>
        <button
          type="button"
          className={`elec-chip${pour.thermalRelief ? ' elec-chip--on' : ''}`}
          onClick={() => {
            props.onCommit(
              updateCopperPour(data, pour.id, { thermalRelief: !pour.thermalRelief }),
              'Toggle thermal relief',
            );
          }}
        >
          Thermal
        </button>
        <button
          type="button"
          className={`elec-chip${pour.removeOrphans ? ' elec-chip--on' : ''}`}
          onClick={() => {
            props.onCommit(
              updateCopperPour(data, pour.id, { removeOrphans: !pour.removeOrphans }),
              'Toggle orphan removal',
            );
          }}
        >
          Orphans
        </button>
      </div>
    </div>
  );
}

function KeepoutItemRow(props: {
  readonly data: ElectronicsProjectData;
  readonly keepout: NonNullable<ElectronicsProjectData['pcb2d']['keepouts']>[number];
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  return (
    <div className="elec-attr-pill">
      <span>KO: {props.keepout.name}</span>
      <button
        type="button"
        className="elec-chip"
        onClick={() => {
          props.onCommit(deleteKeepoutZone(props.data, props.keepout.id), 'Delete keepout');
        }}
      >
        ×
      </button>
    </div>
  );
}

function PoursAndKeepoutsSection(props: {
  readonly data: ElectronicsProjectData;
  readonly activeLayer: PcbRouteLayer;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data } = props;
  const pours = data.pcb2d.pours ?? [];
  const keepouts = data.pcb2d.keepouts ?? [];
  const gndNetId =
    data.nets.find((n) => n.name.toUpperCase() === 'GND')?.id ?? data.nets[0]?.id ?? 'net-gnd';

  return (
    <section className="elec-selected-card" data-testid="pcb-pours-panel">
      <div className="elec-selected-card__title">Copper Pours &amp; Zones</div>
      <div className="elec-action-grid">
        <button
          type="button"
          data-testid="pcb-add-pour"
          className="elec-btn elec-btn--primary"
          onClick={() => {
            props.onCommit(
              addCopperPour(data, { netId: gndNetId, layer: props.activeLayer }),
              'Add copper pour',
            );
            props.onToast(`Copper pour added on ${props.activeLayer.toUpperCase()}`);
          }}
        >
          + Pour
        </button>
        <button
          type="button"
          data-testid="pcb-add-keepout"
          className="elec-btn"
          onClick={() => {
            props.onCommit(
              addKeepoutZone(data, {
                name: 'Keepout',
                layer: 'all',
                kind: 'copper',
                xMm: 42,
                yMm: 10,
                wMm: 12,
                hMm: 10,
              }),
              'Add keepout zone',
            );
          }}
        >
          + Keepout
        </button>
      </div>
      <label className="elec-check-row">
        <input
          type="checkbox"
          data-testid="pcb-toggle-teardrops"
          checked={data.pcb2d.teardropsEnabled === true}
          onChange={(e) => {
            props.onCommit(setTeardropsEnabled(data, e.target.checked), 'Toggle teardrop pads');
          }}
        />
        Teardrop pads
      </label>
      {pours.map((pour) => (
        <PourItemRow key={pour.id} data={data} pour={pour} onCommit={props.onCommit} />
      ))}
      {keepouts.map((ko) => (
        <KeepoutItemRow key={ko.id} data={data} keepout={ko} onCommit={props.onCommit} />
      ))}
    </section>
  );
}

/** Right-panel Phase 4 view combining DRC presets/findings and clipper2-ts copper pours/keepouts. */
export function PcbPoursAndDrcPanel(props: {
  readonly data: ElectronicsProjectData;
  readonly activeLayer: PcbRouteLayer;
  readonly drcReport: DrcReport | null;
  readonly onRunDrc: () => void;
  readonly onFocusDrcFinding: (finding: DrcFinding) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  return (
    <div className="elec-panel__body" data-testid="pcb-pours-drc-body">
      <DrcPresetSection
        data={props.data}
        drcReport={props.drcReport}
        onRunDrc={props.onRunDrc}
        onFocusDrcFinding={props.onFocusDrcFinding}
        onCommit={props.onCommit}
        onToast={props.onToast}
      />
      <PoursAndKeepoutsSection
        data={props.data}
        activeLayer={props.activeLayer}
        onCommit={props.onCommit}
        onToast={props.onToast}
      />
    </div>
  );
}
