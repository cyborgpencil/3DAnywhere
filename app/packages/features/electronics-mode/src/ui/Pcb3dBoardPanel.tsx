import { useRef, useState, type ReactElement } from 'react';
import type {
  CustomFootprintModel3D,
  ElectronicsProjectData,
  PcbFootprintInstance,
} from '@3da/core';
import { PCB_SOLDER_MASK_PRESETS } from '../model/pcb3dModel';
import { updatePcb3dSettings } from '../model/pcb3dSync';

function LockedFootprintNudgeRow(props: {
  readonly fp: PcbFootprintInstance;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly data: ElectronicsProjectData;
}): ReactElement {
  const { fp, data } = props;
  const applyCoord = (axis: 'xMm' | 'yMm', raw: string): void => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    props.onCommit(
      {
        ...data,
        pcb2d: {
          ...data.pcb2d,
          footprints: data.pcb2d.footprints.map((item) =>
            item.id === fp.id ? { ...item, [axis]: val } : item,
          ),
        },
      },
      `Nudge locked ${fp.refDes}`,
    );
  };
  return (
    <div className="elec-fields" data-testid={`pcb3d-locked-${fp.refDes}`}>
      <div className="elec-attr-pill">
        <span>{fp.refDes} (locked)</span>
        <span>{fp.side.toUpperCase()}</span>
      </div>
      <div className="elec-two-col">
        <label className="elec-field">
          X (mm)
          <input
            type="number"
            step="0.5"
            data-testid={`pcb3d-locked-x-${fp.refDes}`}
            className="elec-input"
            value={fp.xMm}
            onChange={(e) => {
              applyCoord('xMm', e.target.value);
            }}
          />
        </label>
        <label className="elec-field">
          Y (mm)
          <input
            type="number"
            step="0.5"
            data-testid={`pcb3d-locked-y-${fp.refDes}`}
            className="elec-input"
            value={fp.yMm}
            onChange={(e) => {
              applyCoord('yMm', e.target.value);
            }}
          />
        </label>
      </div>
    </div>
  );
}

function Pcb3dVisibilityChecks(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  const pcb3d = data.pcb3d;
  return (
    <>
      <label className="elec-check-row">
        <input
          type="checkbox"
          checked={pcb3d.showCopper !== false}
          onChange={(e) => {
            props.onCommit(
              updatePcb3dSettings(data, { showCopper: e.target.checked }),
              'Toggle 3D copper',
            );
          }}
        />
        Copper layers
      </label>
      <label className="elec-check-row">
        <input
          type="checkbox"
          checked={pcb3d.showSilkscreen !== false}
          onChange={(e) => {
            props.onCommit(
              updatePcb3dSettings(data, { showSilkscreen: e.target.checked }),
              'Toggle 3D silkscreen',
            );
          }}
        />
        Silkscreen
      </label>
      <label className="elec-check-row">
        <input
          type="checkbox"
          checked={pcb3d.showComponents !== false}
          onChange={(e) => {
            props.onCommit(
              updatePcb3dSettings(data, { showComponents: e.target.checked }),
              'Toggle 3D components',
            );
          }}
        />
        Component bodies
      </label>
      <label className="elec-check-row">
        <input
          type="checkbox"
          data-testid="pcb3d-show-in-part"
          checked={pcb3d.showInPartMode === true}
          onChange={(e) => {
            props.onCommit(
              updatePcb3dSettings(data, { showInPartMode: e.target.checked }),
              'Toggle PCB overlay in Part mode',
            );
          }}
        />
        Show in Part mode
      </label>
    </>
  );
}

function Pcb3dBoardFinishCard(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  const pcb3d = data.pcb3d;
  return (
    <section className="elec-selected-card">
      <div className="elec-selected-card__title">Solder Mask</div>
      <div className="pcb3d-swatch-row">
        {PCB_SOLDER_MASK_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`pcb3d-mask-${preset.id}`}
            aria-pressed={pcb3d.solderMaskColor.toLowerCase() === preset.hex.toLowerCase()}
            title={preset.label}
            className={`pcb3d-swatch${pcb3d.solderMaskColor.toLowerCase() === preset.hex.toLowerCase() ? ' pcb3d-swatch--on' : ''}`}
            style={{
              backgroundColor: preset.hex,
              color: preset.id === 'white' ? '#12161b' : '#f4f6f8',
              textShadow: preset.id === 'white' ? 'none' : undefined,
            }}
            onClick={() => {
              props.onCommit(
                updatePcb3dSettings(data, { solderMaskColor: preset.hex }),
                `Solder mask: ${preset.label}`,
              );
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div className="elec-two-col">
        <label className="elec-field">
          Thick (mm)
          <input
            type="number"
            step="0.2"
            min="0.4"
            max="6"
            data-testid="pcb3d-thickness"
            className="elec-input"
            value={pcb3d.thicknessMm}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 0.4 && v <= 6) {
                props.onCommit(
                  updatePcb3dSettings(data, { thicknessMm: v }),
                  'Update PCB thickness',
                );
              }
            }}
          />
        </label>
        <label className="elec-field">
          Z Offset
          <input
            type="number"
            step="0.5"
            data-testid="pcb3d-z-offset"
            className="elec-input"
            value={pcb3d.boardOffsetZMm ?? 0}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) {
                props.onCommit(
                  updatePcb3dSettings(data, { boardOffsetZMm: v }),
                  'Update PCB Z offset',
                );
              }
            }}
          />
        </label>
      </div>
      <Pcb3dVisibilityChecks data={data} onCommit={props.onCommit} />
    </section>
  );
}

function FootprintModelImportCard(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onImportModel: (
    fileName: string,
    bytes: Uint8Array,
    onAttached: (model: CustomFootprintModel3D) => void,
  ) => void;
}): ReactElement {
  const { data } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const [fpId, setFpId] = useState(data.pcb2d.footprints[0]?.id ?? '');
  const activeFp =
    data.pcb2d.footprints.find((f) => f.id === fpId) ?? data.pcb2d.footprints[0] ?? null;

  return (
    <section className="elec-selected-card" data-testid="pcb3d-model-import-card">
      <div className="elec-selected-card__title">Footprint 3D Model (STEP / GLB)</div>
      {activeFp ? (
        <>
          <select
            className="elec-select"
            data-testid="pcb3d-model-fp-select"
            value={activeFp.id}
            onChange={(e) => {
              setFpId(e.target.value);
            }}
          >
            {data.pcb2d.footprints.map((f) => (
              <option key={f.id} value={f.id}>
                {f.refDes} ({f.footprintId})
              </option>
            ))}
          </select>
          <div className="elec-hint">
            {activeFp.customModel3d
              ? `${activeFp.customModel3d.fileName} (${String(activeFp.customModel3d.triangleCount)} tris)`
              : 'Parametric primitive'}
          </div>
          <button
            type="button"
            data-testid="pcb3d-import-model-btn"
            className="elec-btn elec-btn--sm"
            onClick={() => {
              inputRef.current?.click();
            }}
          >
            Import STEP / GLB
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".step,.stp,.glb,.gltf"
            data-testid="pcb3d-import-model-input"
            style={{ display: 'none' }}
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              if (!file) return;
              void file.arrayBuffer().then((buf) => {
                props.onImportModel(file.name, new Uint8Array(buf), (model) => {
                  const nextFps = data.pcb2d.footprints.map((f) =>
                    f.id === activeFp.id ? { ...f, customModel3d: model } : f,
                  );
                  props.onCommit(
                    { ...data, pcb2d: { ...data.pcb2d, footprints: nextFps } },
                    `Attach 3D model to ${activeFp.refDes}`,
                  );
                });
              });
              ev.target.value = '';
            }}
          />
        </>
      ) : (
        <div className="elec-hint">Place footprints on 2D PCB to attach custom STEP/GLB.</div>
      )}
    </section>
  );
}

/** Left sidebar for `3D PCB`: solder mask, thickness/Z, visibility, Push/Pull sync, STL/STEP export. */
export function Pcb3dBoardPanel(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onPush2dTo3d: () => void;
  readonly onPull3dTo2d: () => void;
  readonly onExportStl: () => void;
  readonly onExportStep: () => void;
  readonly onImportFootprint3dModel: (
    fileName: string,
    bytes: Uint8Array,
    onAttached: (model: CustomFootprintModel3D) => void,
  ) => void;
}): ReactElement {
  const { data } = props;
  const lockedFps = data.pcb2d.footprints.filter((f) => f.locked);
  return (
    <div className="elec-panel__body" data-testid="pcb3d-board-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">3D PCB &amp; Sync</h2>
        <span className="elec-panel__sub">{data.pcb3d.thicknessMm.toFixed(1)} mm</span>
      </div>
      <Pcb3dBoardFinishCard data={data} onCommit={props.onCommit} />
      <section className="elec-selected-card">
        <div className="elec-selected-card__title">ECAD ↔ MCAD Sync</div>
        <div className="elec-action-grid">
          <button
            type="button"
            data-testid="pcb3d-push-sync"
            className="elec-btn elec-btn--primary"
            onClick={props.onPush2dTo3d}
          >
            Push 2D → 3D
          </button>
          <button
            type="button"
            data-testid="pcb3d-pull-sync"
            className="elec-btn"
            onClick={props.onPull3dTo2d}
          >
            Pull 3D → 2D
          </button>
        </div>
        {data.pcb3d.syncedAt && (
          <div className="elec-hint">
            Synced {new Date(data.pcb3d.syncedAt).toLocaleTimeString()}
          </div>
        )}
        {lockedFps.map((fp) => (
          <LockedFootprintNudgeRow key={fp.id} fp={fp} data={data} onCommit={props.onCommit} />
        ))}
      </section>
      <section className="elec-selected-card">
        <div className="elec-selected-card__title">3D Export</div>
        <div className="elec-action-grid">
          <button
            type="button"
            data-testid="pcb3d-export-stl"
            className="elec-btn elec-btn--primary"
            onClick={props.onExportStl}
          >
            Export STL
          </button>
          <button
            type="button"
            data-testid="pcb3d-export-step"
            className="elec-btn"
            onClick={props.onExportStep}
          >
            Export STEP
          </button>
        </div>
      </section>
      <FootprintModelImportCard
        data={data}
        onCommit={props.onCommit}
        onImportModel={props.onImportFootprint3dModel}
      />
    </div>
  );
}
