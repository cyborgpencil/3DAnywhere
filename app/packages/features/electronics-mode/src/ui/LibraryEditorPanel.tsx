import { useRef, useState, type ReactElement } from 'react';
import type {
  CustomElectronicsPart,
  CustomFootprintModel3D,
  ElectronicsProjectData,
} from '@3da/core';
import type { ElectronicsLibraryPart } from '../library';
import { upsertCustomLibraryPart } from '../library/customLibraryManager';
import { IpcGeneratorPanel } from './IpcGeneratorPanel';

export type LibRightTabId = 'device' | 'ipc' | 'io';

function toCustomPart(
  part: ElectronicsLibraryPart,
  existing: readonly CustomElectronicsPart[],
): CustomElectronicsPart {
  const found = existing.find((c) => c.id === part.id);
  if (found) return found;
  return {
    id: part.id,
    name: part.name,
    category: part.category,
    refPrefix: part.refPrefix,
    defaultValue: part.defaultValue,
    footprintId: part.footprintId,
    description: part.description,
    keywords: part.keywords,
    pins: part.pins,
    graphics: part.graphics,
    bodyWidthMm: part.bodyWidthMm,
    bodyHeightMm: part.bodyHeightMm,
    footprintPads: part.footprintPads,
    primitive3d: part.primitive3d,
    pinToPadMap:
      part.pinToPadMap ?? Object.fromEntries(part.pins.map((pin) => [pin.number, pin.number])),
    packageVariants: part.packageVariants?.map((v) => ({
      id: v.id,
      footprintId: v.footprintId,
      footprintPads: v.footprintPads,
      primitive3d: v.primitive3d,
    })),
    model3d: part.model3d,
    source: 'user',
    version: 1,
  };
}

function VariantAddRow(props: {
  readonly part: CustomElectronicsPart;
  readonly onSave: (next: CustomElectronicsPart) => void;
}): ReactElement {
  const [variantName, setVariantName] = useState('');
  const { part } = props;
  return (
    <>
      <div className="elec-inline-row">
        <input
          type="text"
          className="elec-input"
          placeholder="Variant e.g. DIP-8"
          data-testid="lib-variant-input"
          value={variantName}
          onChange={(e) => {
            setVariantName(e.target.value);
          }}
        />
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          data-testid="lib-variant-add"
          onClick={() => {
            const id = variantName.trim();
            if (!id) return;
            props.onSave({
              ...part,
              packageVariants: [
                ...(part.packageVariants ?? []),
                {
                  id,
                  footprintId: id,
                  footprintPads: part.footprintPads,
                  primitive3d: part.primitive3d,
                },
              ],
            });
            setVariantName('');
          }}
        >
          +Var
        </button>
      </div>
      <div className="elec-hint">
        Variants:{' '}
        {(part.packageVariants ?? []).map((v) => v.footprintId).join(', ') || part.footprintId}
      </div>
    </>
  );
}

function DeviceMapSection(props: {
  readonly part: CustomElectronicsPart;
  readonly onSave: (next: CustomElectronicsPart) => void;
}): ReactElement {
  const { part } = props;
  const [name, setName] = useState(part.name);
  const map = part.pinToPadMap ?? {};
  return (
    <div className="elec-section" data-testid="lib-device-section">
      <label className="elec-field">
        <span>Device Name</span>
        <input
          type="text"
          className="elec-input"
          data-testid="lib-device-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
      </label>
      <div className="elec-label">Pin → Pad Map ({String(part.pins.length)} pins)</div>
      <div className="mfg-layer-list">
        {part.pins.slice(0, 8).map((pin) => (
          <div key={pin.number} className="lib-map-row">
            <span>P{pin.number}</span>
            <input
              type="text"
              className="elec-input elec-input--narrow"
              data-testid={`lib-pin-map-${pin.number}`}
              value={map[pin.number] ?? pin.number}
              onChange={(e) => {
                props.onSave({
                  ...part,
                  pinToPadMap: { ...map, [pin.number]: e.target.value.trim() || pin.number },
                });
              }}
            />
          </div>
        ))}
      </div>
      <VariantAddRow part={part} onSave={props.onSave} />
      <button
        type="button"
        data-testid="lib-save-part"
        className="elec-btn elec-btn--primary"
        onClick={() => {
          props.onSave({ ...part, name: name.trim() || part.name });
        }}
      >
        Save Device (v{String(part.version + 1)})
      </button>
    </div>
  );
}

function LibraryIoSection(props: {
  readonly customPart: CustomElectronicsPart | null;
  readonly onImportFootprint3dModel: (
    fileName: string,
    bytes: Uint8Array,
    onAttached: (model: CustomFootprintModel3D) => void,
  ) => void;
  readonly onSave: (next: CustomElectronicsPart) => void;
}): ReactElement {
  const { customPart } = props;
  const modelInputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="elec-section" data-testid="lib-io-section">
      <div className="elec-label">Per-Part STEP / GLB 3D Model</div>
      <div className="mfg-status-box">
        {customPart?.model3d
          ? `${customPart.model3d.fileName} (${String(customPart.model3d.triangleCount)} tris)`
          : 'Using parametric 3D primitive'}
      </div>
      <button
        type="button"
        data-testid="lib-attach-3d-btn"
        className="elec-btn elec-btn--primary"
        disabled={!customPart}
        onClick={() => {
          modelInputRef.current?.click();
        }}
      >
        Attach STEP / GLB Model
      </button>
      <input
        ref={modelInputRef}
        type="file"
        accept=".step,.stp,.glb,.gltf"
        data-testid="lib-attach-3d-input"
        style={{ display: 'none' }}
        onChange={(ev) => {
          const f = ev.target.files?.[0];
          if (!f || !customPart) return;
          void f.arrayBuffer().then((buf) => {
            props.onImportFootprint3dModel(f.name, new Uint8Array(buf), (model) => {
              props.onSave({ ...customPart, model3d: model });
            });
          });
          ev.target.value = '';
        }}
      />
      <div className="elec-hint">
        Supports Autodesk EAGLE/Fusion (.sch, .brd), KiCad (.kicad_sym, .kicad_mod, .kicad_pcb), and
        .3dalib.json in Library Manager.
      </div>
    </div>
  );
}

/** Right sidebar for `Lib`: Device / Pin-to-Pad / Variants, IPC-7351 Generator, and 3D STEP/GLB. */
export function LibraryEditorPanel(props: {
  readonly data: ElectronicsProjectData;
  readonly selectedPart: ElectronicsLibraryPart | null;
  readonly activeTab: LibRightTabId;
  readonly onTabChange: (tab: LibRightTabId) => void;
  readonly onSelectPart: (partId: string) => void;
  readonly onImportFootprint3dModel: (
    fileName: string,
    bytes: Uint8Array,
    onAttached: (model: CustomFootprintModel3D) => void,
  ) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data, selectedPart, activeTab } = props;
  const customPart = selectedPart ? toCustomPart(selectedPart, data.customLibrary ?? []) : null;
  const savePart = (nextPart: CustomElectronicsPart): void => {
    props.onCommit(upsertCustomLibraryPart(data, nextPart), `Save library part ${nextPart.name}`);
    props.onSelectPart(nextPart.id);
    props.onToast(`Saved ${nextPart.name}`, 'success');
  };
  return (
    <div className="elec-panel-scroll" data-testid="lib-editor-panel">
      <div className="elec-right-tabs elec-right-tabs--three" role="tablist">
        {(
          [
            ['device', 'Device'],
            ['ipc', 'IPC Gen'],
            ['io', '3D & IO'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            data-testid={`lib-right-tab-${id}`}
            className={`elec-btn elec-btn--sm${activeTab === id ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onTabChange(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {activeTab === 'ipc' ? (
        <IpcGeneratorPanel onGeneratePart={savePart} />
      ) : activeTab === 'io' ? (
        <LibraryIoSection
          customPart={customPart}
          onImportFootprint3dModel={props.onImportFootprint3dModel}
          onSave={savePart}
        />
      ) : customPart ? (
        <DeviceMapSection key={customPart.id} part={customPart} onSave={savePart} />
      ) : (
        <div className="elec-hint">Select a part in Library Manager to edit.</div>
      )}
    </div>
  );
}
