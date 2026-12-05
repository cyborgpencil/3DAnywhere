import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import {
  defaultExportFileName,
  defaultLayerSettingFor,
  isMachineDxfFormat,
  machineFileExtension,
  reconcileCncSettings,
  swapMachineFileExtension,
  type DragKnifeFormat,
  type LaserFormat,
  type MachineController,
  type MachineExportSettings,
  type MachineKind,
  type MachineLayerSetting,
  type SketchLayer,
} from '@3da/core';
import { DialogActionButtons, DialogSegmentedRow, useDialogAutoFocus } from '@3da/ui';
import { CncDialogActionButtons, ExportMachineCncRows } from './ExportMachineCncRows';
import { MachineBottomRows } from './ExportMachineModeRows';
import { parseMachineNumber } from './sketchPaths';
import type { MachineExportPlan } from './types';
import './export-machine.css';

export type ExportMachineDialogProps = {
  readonly sketchName: string;
  readonly layers: readonly SketchLayer[];
  readonly settings: MachineExportSettings;
  readonly plan: MachineExportPlan;
  readonly onChange: (next: MachineExportSettings) => void;
  readonly onCancel: () => void;
  readonly onSimulate?: (() => void) | undefined;
  readonly onExport: () => void;
};

function stopEnter(event: KeyboardEvent<HTMLElement>): void {
  event.preventDefault();
  event.stopPropagation();
  const native = event.nativeEvent as { stopPropagation?: () => void };
  native.stopPropagation?.();
}

function MachineDxfExportToggle(props: {
  readonly layerName: string;
  readonly layerId: string;
  readonly enabled: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className={`machine-dlg__export-pill${props.enabled ? ' machine-dlg__export-pill--on' : ''}`}
      aria-pressed={props.enabled}
      aria-label={`${props.layerName} export`}
      data-testid={`machine-layer-export-${props.layerId}`}
      onClick={props.onToggle}
    >
      {props.enabled ? 'On' : 'Off'}
    </button>
  );
}

function MachineLayerNumericInputs(props: {
  readonly layerName: string;
  readonly layerId: string;
  readonly setting: MachineLayerSetting;
  readonly machine: MachineKind;
  readonly onPatch: (patch: Partial<MachineLayerSetting>) => void;
}): ReactElement {
  const { layerName, layerId, setting, machine, onPatch } = props;
  const fieldsModifier =
    machine === 'drag-knife'
      ? ' machine-dlg__layer-fields--knife'
      : machine === 'pen-plotter'
        ? ' machine-dlg__layer-fields--pen'
        : '';
  return (
    <div className={`machine-dlg__layer-fields${fieldsModifier}`}>
      {machine === 'laser' ? (
        <input
          type="number"
          min={0}
          max={100}
          step={1}
          aria-label={`${layerName} power percent`}
          data-testid={`machine-layer-power-${layerId}`}
          className="machine-dlg__num"
          value={setting.powerPercent}
          onChange={(e) => {
            onPatch({
              powerPercent: parseMachineNumber(e.target.value, setting.powerPercent, 0, 100),
            });
          }}
        />
      ) : null}
      {machine !== 'drag-knife' ? (
        <input
          type="number"
          min={1}
          max={60000}
          step={50}
          aria-label={`${layerName} speed mm per min`}
          data-testid={`machine-layer-speed-${layerId}`}
          className="machine-dlg__num"
          value={setting.speedMmPerMin}
          onChange={(e) => {
            onPatch({
              speedMmPerMin: parseMachineNumber(e.target.value, setting.speedMmPerMin, 1, 60000),
            });
          }}
        />
      ) : null}
      <input
        type="number"
        min={1}
        max={50}
        step={1}
        aria-label={`${layerName} passes`}
        data-testid={`machine-layer-passes-${layerId}`}
        className="machine-dlg__num"
        value={setting.passes}
        onChange={(e) => {
          onPatch({
            passes: Math.round(parseMachineNumber(e.target.value, setting.passes, 1, 50)),
          });
        }}
      />
    </div>
  );
}

function MachineLayerFields(props: {
  readonly layerName: string;
  readonly layerId: string;
  readonly setting: MachineLayerSetting;
  readonly machine: MachineKind;
  readonly isDxf: boolean;
  readonly onToggle: () => void;
  readonly onPatch: (patch: Partial<MachineLayerSetting>) => void;
}): ReactElement {
  const { layerName, layerId, setting, machine, isDxf, onToggle, onPatch } = props;
  if (isDxf) {
    return (
      <MachineDxfExportToggle
        layerName={layerName}
        layerId={layerId}
        enabled={setting.enabled}
        onToggle={onToggle}
      />
    );
  }
  if (!setting.enabled) {
    return (
      <span className="machine-dlg__off" data-testid={`machine-layer-off-${layerId}`}>
        Off
      </span>
    );
  }
  return (
    <MachineLayerNumericInputs
      layerName={layerName}
      layerId={layerId}
      setting={setting}
      machine={machine}
      onPatch={onPatch}
    />
  );
}

function MachineLayerRow(props: {
  readonly layer: SketchLayer;
  readonly setting: MachineLayerSetting;
  readonly machine: MachineKind;
  readonly isDxf: boolean;
  readonly onToggle: () => void;
  readonly onPatch: (patch: Partial<MachineLayerSetting>) => void;
}): ReactElement {
  const { layer, setting, machine, isDxf } = props;
  return (
    <div className="machine-dlg__layer" data-testid={`machine-layer-row-${layer.id}`}>
      <button
        type="button"
        className="machine-dlg__layer-btn"
        aria-pressed={setting.enabled}
        data-testid={`machine-layer-toggle-${layer.id}`}
        data-tooltip={
          setting.enabled ? `Disable ${layer.name} layer` : `Enable ${layer.name} layer`
        }
        onClick={props.onToggle}
      >
        <span className="machine-dlg__swatch" style={{ background: layer.color }} />
        <span>{layer.name}</span>
      </button>
      <MachineLayerFields
        layerName={layer.name}
        layerId={layer.id}
        setting={setting}
        machine={machine}
        isDxf={isDxf}
        onToggle={props.onToggle}
        onPatch={props.onPatch}
      />
    </div>
  );
}

function MachineFormatRow(props: {
  readonly settings: MachineExportSettings;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement | null {
  const { settings, onChange } = props;
  if (settings.machine === 'laser') {
    const laserFormat = settings.laserFormat ?? 'gcode';
    return (
      <DialogSegmentedRow
        label="Format"
        testId="machine-laser-format-row"
        selectedValue={laserFormat}
        options={[
          { value: 'gcode', label: 'G-code', testId: 'machine-laser-format-gcode' },
          { value: 'dxf', label: 'DXF', testId: 'machine-laser-format-dxf' },
        ]}
        onSelect={(val) => {
          const nextFormat = val as LaserFormat;
          const ext = machineFileExtension('laser', settings.knifeFormat ?? 'gcode', nextFormat);
          onChange({
            ...settings,
            laserFormat: nextFormat,
            fileName: swapMachineFileExtension(settings.fileName, ext),
          });
        }}
      />
    );
  }
  if (settings.machine === 'drag-knife') {
    const knifeFormat = settings.knifeFormat ?? 'gcode';
    return (
      <DialogSegmentedRow
        label="Format"
        testId="machine-knife-format-row"
        selectedValue={knifeFormat}
        options={[
          { value: 'gcode', label: 'G-code', testId: 'machine-knife-format-gcode' },
          { value: 'hpgl', label: 'HPGL', testId: 'machine-knife-format-hpgl' },
          { value: 'dxf', label: 'DXF', testId: 'machine-knife-format-dxf' },
        ]}
        onSelect={(val) => {
          const nextFormat = val as DragKnifeFormat;
          const ext = machineFileExtension(
            'drag-knife',
            nextFormat,
            settings.laserFormat ?? 'gcode',
          );
          onChange({
            ...settings,
            knifeFormat: nextFormat,
            fileName: swapMachineFileExtension(settings.fileName, ext),
          });
        }}
      />
    );
  }
  return null;
}

function MachineTopRows(props: {
  readonly settings: MachineExportSettings;
  readonly onSwitchMachine: (machine: MachineKind) => void;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, onSwitchMachine, onChange } = props;
  const knifeFormat = settings.knifeFormat ?? 'gcode';
  const showController =
    settings.machine !== 'cnc-router' &&
    !isMachineDxfFormat(settings) &&
    !(settings.machine === 'drag-knife' && knifeFormat === 'hpgl');
  return (
    <>
      <DialogSegmentedRow
        label="Machine"
        testId="machine-kind-row"
        selectedValue={settings.machine}
        options={[
          { value: 'laser', label: 'Laser', testId: 'machine-kind-laser' },
          { value: 'pen-plotter', label: 'Pen plotter', testId: 'machine-kind-pen-plotter' },
          { value: 'drag-knife', label: 'Drag knife', testId: 'machine-kind-drag-knife' },
          { value: 'cnc-router', label: 'CNC router', testId: 'machine-kind-cnc-router' },
        ]}
        onSelect={(val) => {
          onSwitchMachine(val as MachineKind);
        }}
      />
      <MachineFormatRow settings={settings} onChange={onChange} />
      {showController ? (
        <DialogSegmentedRow
          label="Controller"
          testId="machine-controller-row"
          selectedValue={settings.controller}
          options={[
            { value: 'grbl', label: 'GRBL', testId: 'machine-ctrl-grbl' },
            { value: 'smoothie', label: 'Smoothie', testId: 'machine-ctrl-smoothie' },
            { value: 'marlin', label: 'Marlin', testId: 'machine-ctrl-marlin' },
            { value: 'linuxcnc', label: 'LinuxCNC', testId: 'machine-ctrl-linuxcnc' },
          ]}
          onSelect={(val) => {
            onChange({ ...settings, controller: val as MachineController });
          }}
        />
      ) : null}
    </>
  );
}

function MachineLayersSection(props: {
  readonly layers: readonly SketchLayer[];
  readonly settings: MachineExportSettings;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { layers, settings, onChange } = props;
  const { machine } = settings;
  const isDxf = isMachineDxfFormat(settings);
  const colsModifier = isDxf
    ? ' machine-dlg__cols-right--export'
    : machine === 'drag-knife'
      ? ' machine-dlg__cols-right--knife'
      : machine === 'pen-plotter'
        ? ' machine-dlg__cols-right--pen'
        : '';
  const patchLayer = (layerId: string, patch: Partial<MachineLayerSetting>): void => {
    const layer = layers.find((l) => l.id === layerId);
    const cur = settings.layers[layerId] ?? defaultLayerSettingFor(layer?.intent ?? 'cut', machine);
    onChange({ ...settings, layers: { ...settings.layers, [layerId]: { ...cur, ...patch } } });
  };
  return (
    <>
      <div className="machine-dlg__cols">
        <span>Layer</span>
        {isDxf ? (
          <span
            className={`machine-dlg__cols-right${colsModifier}`}
            data-testid="machine-layers-export-col"
          >
            <span>Export</span>
          </span>
        ) : (
          <span className={`machine-dlg__cols-right${colsModifier}`}>
            {machine === 'laser' ? <span>Power %</span> : null}
            {machine !== 'drag-knife' ? <span>Speed</span> : null}
            <span>Passes</span>
          </span>
        )}
      </div>
      {layers.map((layer) => {
        const setting = settings.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, machine);
        return (
          <MachineLayerRow
            key={layer.id}
            layer={layer}
            setting={setting}
            machine={machine}
            isDxf={isDxf}
            onToggle={() => {
              patchLayer(layer.id, { enabled: !setting.enabled });
            }}
            onPatch={(patch) => {
              patchLayer(layer.id, patch);
            }}
          />
        );
      })}
    </>
  );
}

function buildSwitchedMachineSettings(
  settings: MachineExportSettings,
  layers: readonly SketchLayer[],
  machine: MachineKind,
): MachineExportSettings {
  const nextLayers: Record<string, MachineLayerSetting> = {};
  for (const layer of layers) {
    nextLayers[layer.id] = defaultLayerSettingFor(layer.intent, machine);
  }
  const ext = machineFileExtension(
    machine,
    settings.knifeFormat ?? 'gcode',
    settings.laserFormat ?? 'gcode',
  );
  return {
    ...settings,
    machine,
    fileName: swapMachineFileExtension(settings.fileName, ext),
    layers: nextLayers,
    cnc: reconcileCncSettings(settings.cnc, layers),
  };
}

function MachineDialogActions(props: {
  readonly isCnc: boolean;
  readonly simulateDisabled: boolean;
  readonly exportDisabled: boolean;
  readonly onCancel: () => void;
  readonly onSimulate?: (() => void) | undefined;
  readonly onExport: () => void;
}): ReactElement {
  if (props.isCnc) {
    return (
      <CncDialogActionButtons
        simulateDisabled={props.simulateDisabled}
        exportDisabled={props.exportDisabled}
        onCancel={props.onCancel}
        onSimulate={props.onSimulate}
        onExport={props.onExport}
      />
    );
  }
  return (
    <DialogActionButtons
      cancelLabel="Cancel"
      applyLabel="Export"
      cancelTestId="machine-export-cancel"
      applyTestId="machine-export-apply"
      applyDisabled={props.exportDisabled}
      disabledReason="Enable at least one layer with exportable geometry"
      readyGlow
      onCancel={props.onCancel}
      onApply={props.onExport}
    />
  );
}

/** Export for machine dialog (frames svg-out-02, 05, 09, 10): Laser, Pen plotter, Drag knife, and CNC router. */
export function ExportMachineDialog(props: ExportMachineDialogProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, { trapFocus: true, onEscape: props.onCancel });
  const { settings, layers, plan, onChange } = props;
  const exportDisabled = plan.totalPaths === 0 || (settings.fileName ?? '').trim().length === 0;
  const simulateDisabled = plan.totalPaths === 0 || !plan.cnc?.stock;
  const ext = machineFileExtension(
    settings.machine,
    settings.knifeFormat ?? 'gcode',
    settings.laserFormat ?? 'gcode',
  );

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Export for machine"
      className="machine-dlg"
      data-testid="export-machine-dialog"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          stopEnter(e);
          if (!exportDisabled) props.onExport();
        }
      }}
    >
      <div className="machine-dlg__hd">
        <h2 className="machine-dlg__title">Export for machine</h2>
        <span className="machine-dlg__sub" data-testid="machine-export-summary">
          {props.sketchName} · {layers.length} {layers.length === 1 ? 'layer' : 'layers'} ·{' '}
          {plan.totalPaths} {plan.totalPaths === 1 ? 'path' : 'paths'}
        </span>
      </div>
      <MachineTopRows
        settings={settings}
        onSwitchMachine={(machine) => {
          onChange(buildSwitchedMachineSettings(settings, layers, machine));
        }}
        onChange={onChange}
      />
      {settings.machine === 'cnc-router' ? (
        <ExportMachineCncRows
          layers={layers}
          settings={settings}
          cncPlan={plan.cnc}
          fallbackFile={defaultExportFileName(undefined, ext)}
          onChange={onChange}
        />
      ) : (
        <>
          <MachineLayersSection layers={layers} settings={settings} onChange={onChange} />
          <MachineBottomRows
            settings={settings}
            collapsedHoleCount={plan.collapsedHoleCount}
            onChange={onChange}
          />
        </>
      )}
      <MachineDialogActions
        isCnc={settings.machine === 'cnc-router'}
        simulateDisabled={simulateDisabled}
        exportDisabled={exportDisabled}
        onCancel={props.onCancel}
        onSimulate={props.onSimulate}
        onExport={props.onExport}
      />
    </section>
  );
}
