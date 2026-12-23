import { useMemo, useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, PcbCopperWeightOz } from '@3da/core';
import {
  computeIpcTraceWidth,
  IPC_BOARD_PRESETS,
  type IpcLayerPlacement,
} from '../model/ipcCalculator';
import { applyWidthToNetClass, assignNetToClass, upsertNetClass } from '../model/pcbOps';
import { ripUpNet } from '../model/pcbRouting';
import { computeRatsnest, type RatsnestAirwire } from '../model/ratsnest';

function IpcInputsGrid(props: {
  readonly currentA: string;
  readonly tempRiseC: string;
  readonly copperOz: PcbCopperWeightOz;
  readonly layer: IpcLayerPlacement;
  readonly onCurrentChange: (v: string) => void;
  readonly onTempRiseChange: (v: string) => void;
  readonly onCopperChange: (v: PcbCopperWeightOz) => void;
  readonly onLayerChange: (v: IpcLayerPlacement) => void;
}): ReactElement {
  return (
    <>
      <div className="elec-two-col">
        <label className="elec-field">
          Amps (I)
          <input
            type="number"
            step="0.1"
            data-testid="ipc-current-a"
            className="elec-input"
            value={props.currentA}
            onChange={(e) => {
              props.onCurrentChange(e.target.value);
            }}
          />
        </label>
        <label className="elec-field">
          ΔT (°C)
          <input
            type="number"
            step="1"
            data-testid="ipc-temp-rise"
            className="elec-input"
            value={props.tempRiseC}
            onChange={(e) => {
              props.onTempRiseChange(e.target.value);
            }}
          />
        </label>
      </div>
      <div className="elec-unit-row">
        {([0.5, 1, 2] as readonly PcbCopperWeightOz[]).map((oz) => (
          <button
            key={oz}
            type="button"
            data-testid={`ipc-oz-${String(oz)}`}
            className={`elec-chip${props.copperOz === oz ? ' elec-chip--on' : ''}`}
            onClick={() => {
              props.onCopperChange(oz);
            }}
          >
            {String(oz)}oz
          </button>
        ))}
      </div>
      <div className="elec-unit-row">
        {(['external', 'internal'] as const).map((pl) => (
          <button
            key={pl}
            type="button"
            className={`elec-btn elec-btn--sm${props.layer === pl ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onLayerChange(pl);
            }}
          >
            {pl === 'external' ? 'External' : 'Internal'}
          </button>
        ))}
      </div>
    </>
  );
}

function IpcPresetRow(props: {
  readonly onPick: (preset: (typeof IPC_BOARD_PRESETS)[number]) => void;
}): ReactElement {
  return (
    <div className="elec-chip-row">
      {IPC_BOARD_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          data-testid={`ipc-preset-${p.id}`}
          className="elec-chip"
          title={p.description}
          onClick={() => {
            props.onPick(p);
          }}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

function IpcCalculatorCard(props: {
  readonly data: ElectronicsProjectData;
  readonly activeNetClassId: string;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data } = props;
  const [currentA, setCurrentA] = useState('3.0');
  const [copperOz, setCopperOz] = useState<PcbCopperWeightOz>(data.pcb2d.copperWeightOz ?? 1);
  const [tempRiseC, setTempRiseC] = useState('10');
  const [layer, setLayer] = useState<IpcLayerPlacement>('external');
  const ipc = useMemo(
    () =>
      computeIpcTraceWidth({
        currentA: Number(currentA) || 0.5,
        copperOz,
        tempRiseC: Number(tempRiseC) || 10,
        layer,
      }),
    [copperOz, currentA, layer, tempRiseC],
  );
  const activeNc =
    data.netClasses.find((c) => c.id === props.activeNetClassId) ?? data.netClasses[0];
  return (
    <section className="elec-selected-card" data-testid="pcb-ipc-calculator">
      <div className="elec-selected-card__title">IPC-2152/2221 Ampacity</div>
      <IpcPresetRow
        onPick={(preset) => {
          setCurrentA(String(preset.input.currentA));
          setCopperOz(preset.input.copperOz);
          setTempRiseC(String(preset.input.tempRiseC));
          setLayer(preset.input.layer);
        }}
      />
      <IpcInputsGrid
        currentA={currentA}
        tempRiseC={tempRiseC}
        copperOz={copperOz}
        layer={layer}
        onCurrentChange={setCurrentA}
        onTempRiseChange={setTempRiseC}
        onCopperChange={setCopperOz}
        onLayerChange={setLayer}
      />
      <div className="elec-attr-pill">
        <strong data-testid="ipc-result-mm">{ipc.widthMm.toFixed(2)} mm</strong>
        <span data-testid="ipc-result-mil">{ipc.widthMil.toFixed(1)} mil</span>
      </div>
      <p className="elec-hint">{ipc.ipc2152Note}</p>
      <button
        type="button"
        data-testid="ipc-apply-width"
        className="elec-btn elec-btn--primary"
        disabled={!activeNc}
        onClick={() => {
          if (!activeNc) return;
          props.onCommit(
            applyWidthToNetClass(data, activeNc.id, ipc.recommendedWidthMm),
            `Set ${activeNc.name} width to ${ipc.recommendedWidthMm.toFixed(2)} mm`,
          );
          props.onToast(
            `${activeNc.name}: ${ipc.recommendedWidthMm.toFixed(2)} mm applied`,
            'success',
          );
        }}
      >
        Apply {ipc.recommendedWidthMm.toFixed(2)} mm to {activeNc?.name ?? 'Class'}
      </button>
    </section>
  );
}

function NetClassesSection(props: {
  readonly data: ElectronicsProjectData;
  readonly activeNetClassId: string;
  readonly onActiveNetClassChange: (id: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  return (
    <>
      <h3 className="elec-subhead">Net Classes</h3>
      <div className="elec-fields">
        {data.netClasses.map((nc) => (
          <button
            key={nc.id}
            type="button"
            data-testid={`pcb-netclass-${nc.id}`}
            className={`elec-net-row${props.activeNetClassId === nc.id ? ' elec-net-row--on' : ''}`}
            onClick={() => {
              props.onActiveNetClassChange(nc.id);
            }}
          >
            <span className="elec-part-row__name" style={{ color: nc.color }}>
              {nc.name}
            </span>
            <span className="elec-net-row__meta" data-testid={`pcb-nc-width-${nc.id}`}>
              {nc.traceWidthMm.toFixed(2)}mm · clr {nc.clearanceMm.toFixed(2)}
            </span>
          </button>
        ))}
        <button
          type="button"
          data-testid="pcb-add-netclass"
          className="elec-btn"
          onClick={() => {
            const idx = data.netClasses.length + 1;
            const id = `nc-custom-${String(idx)}`;
            props.onCommit(
              upsertNetClass(data, {
                id,
                name: `Class ${String(idx)}`,
                traceWidthMm: 0.4,
                clearanceMm: 0.25,
                viaDrillMm: 0.4,
                viaDiameterMm: 0.8,
                color: '#ffd166',
              }),
              'Add net class',
            );
            props.onActiveNetClassChange(id);
          }}
        >
          + Add Net Class
        </button>
      </div>
    </>
  );
}

function NetsRatsnestList(props: {
  readonly data: ElectronicsProjectData;
  readonly airwires: readonly RatsnestAirwire[];
  readonly highlightedNetId: string | null;
  readonly onHighlightNet: (netId: string | null) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  return (
    <>
      <h3 className="elec-subhead">Nets &amp; Ratsnest</h3>
      <ul className="elec-net-list" data-testid="pcb-net-list">
        {data.nets.length === 0 && (
          <li className="elec-hint">No nets yet — wire parts in Schematic.</li>
        )}
        {data.nets.map((net) => {
          const on = props.highlightedNetId === net.id;
          const airCount = props.airwires.filter((a) => a.netId === net.id).length;
          return (
            <li key={net.id} className="elec-fields">
              <button
                type="button"
                data-testid={`pcb-net-${net.name}`}
                className={`elec-net-row${on ? ' elec-net-row--on' : ''}`}
                onClick={() => {
                  props.onHighlightNet(on ? null : net.id);
                }}
              >
                <span className="elec-part-row__name">{net.name}</span>
                <span className="elec-net-row__meta">
                  {airCount > 0 ? `${String(airCount)} air` : 'routed'}
                </span>
              </button>
              {on && (
                <div className="elec-inline-row">
                  <select
                    className="elec-select"
                    aria-label={`Net class for ${net.name}`}
                    value={net.classId}
                    onChange={(e) => {
                      props.onCommit(
                        assignNetToClass(data, net.id, e.target.value),
                        'Assign net class',
                      );
                    }}
                  >
                    {data.netClasses.map((nc) => (
                      <option key={nc.id} value={nc.id}>
                        {nc.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="elec-btn elec-btn--danger"
                    onClick={() => {
                      props.onCommit(ripUpNet(data, net.id), `Rip up ${net.name}`);
                    }}
                  >
                    Rip
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Right sidebar panel for 2D PCB: Ratsnest/Nets, Net Classes, and IPC-2152/2221 Calculator. */
export function PcbRouteAndIpcPanel(props: {
  readonly data: ElectronicsProjectData;
  readonly activeNetClassId: string;
  readonly highlightedNetId: string | null;
  readonly onActiveNetClassChange: (id: string) => void;
  readonly onHighlightNet: (netId: string | null) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const ratsnest = useMemo(() => computeRatsnest(props.data), [props.data]);
  return (
    <div className="elec-panel__body" data-testid="pcb-route-ipc-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">Route &amp; IPC</h2>
        <span className="elec-panel__sub">{String(ratsnest.unroutedCount)} open</span>
      </div>
      <IpcCalculatorCard
        data={props.data}
        activeNetClassId={props.activeNetClassId}
        onCommit={props.onCommit}
        onToast={props.onToast}
      />
      <NetClassesSection
        data={props.data}
        activeNetClassId={props.activeNetClassId}
        onActiveNetClassChange={props.onActiveNetClassChange}
        onCommit={props.onCommit}
      />
      <NetsRatsnestList
        data={props.data}
        airwires={ratsnest.airwires}
        highlightedNetId={props.highlightedNetId}
        onHighlightNet={props.onHighlightNet}
        onCommit={props.onCommit}
      />
    </div>
  );
}
