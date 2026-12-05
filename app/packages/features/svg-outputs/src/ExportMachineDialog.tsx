import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import {
  defaultLayerSettingFor,
  type LaserPowerMode,
  type MachineController,
  type MachineCutOrder,
  type MachineExportSettings,
  type MachineKind,
  type MachineLayerSetting,
  type PenLiftMode,
  type SketchLayer,
} from '@3da/core';
import { DialogActionButtons, DialogSegmentedRow, useDialogAutoFocus } from '@3da/ui';
import type { MachineExportPlan } from './types';
import './export-machine.css';

export type ExportMachineDialogProps = {
  readonly sketchName: string;
  readonly layers: readonly SketchLayer[];
  readonly settings: MachineExportSettings;
  readonly plan: MachineExportPlan;
  readonly onChange: (next: MachineExportSettings) => void;
  readonly onCancel: () => void;
  readonly onExport: () => void;
};

function stopEnter(event: KeyboardEvent<HTMLElement>): void {
  event.preventDefault();
  event.stopPropagation();
  const native = event.nativeEvent as { stopPropagation?: () => void };
  native.stopPropagation?.();
}

function parseFinite(raw: string, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function MachineLayerFields(props: {
  readonly layerName: string;
  readonly layerId: string;
  readonly setting: MachineLayerSetting;
  readonly isLaser: boolean;
  readonly onPatch: (patch: Partial<MachineLayerSetting>) => void;
}): ReactElement {
  const { layerName, layerId, setting, isLaser, onPatch } = props;
  if (!setting.enabled) {
    return (
      <span className="machine-dlg__off" data-testid={`machine-layer-off-${layerId}`}>
        Off
      </span>
    );
  }
  return (
    <div className={`machine-dlg__layer-fields${isLaser ? '' : ' machine-dlg__layer-fields--pen'}`}>
      {isLaser ? (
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
            onPatch({ powerPercent: parseFinite(e.target.value, setting.powerPercent, 0, 100) });
          }}
        />
      ) : null}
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
          onPatch({ speedMmPerMin: parseFinite(e.target.value, setting.speedMmPerMin, 1, 60000) });
        }}
      />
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
          onPatch({ passes: Math.round(parseFinite(e.target.value, setting.passes, 1, 50)) });
        }}
      />
    </div>
  );
}

function MachineLayerRow(props: {
  readonly layer: SketchLayer;
  readonly setting: MachineLayerSetting;
  readonly isLaser: boolean;
  readonly onToggle: () => void;
  readonly onPatch: (patch: Partial<MachineLayerSetting>) => void;
}): ReactElement {
  const { layer, setting, isLaser } = props;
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
        isLaser={isLaser}
        onPatch={props.onPatch}
      />
    </div>
  );
}

function PenLiftRows(props: {
  readonly settings: MachineExportSettings;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, onChange } = props;
  const isZ = settings.penLiftMode === 'z';
  return (
    <>
      <DialogSegmentedRow
        label="Pen lift"
        testId="machine-pen-lift-row"
        selectedValue={settings.penLiftMode}
        options={[
          { value: 'z', label: 'Z', testId: 'machine-pen-lift-z' },
          { value: 'servo', label: 'Servo', testId: 'machine-pen-lift-servo' },
        ]}
        onSelect={(val) => {
          onChange({ ...settings, penLiftMode: val as PenLiftMode });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">{isZ ? 'Z up / down' : 'Servo S up / down'}</span>
        <div className="machine-dlg__pen-vals">
          <label className="machine-dlg__pen-val">
            <span>Up</span>
            <input
              type="number"
              step={isZ ? 0.5 : 1}
              aria-label={isZ ? 'Pen up Z mm' : 'Pen up servo S'}
              data-testid="machine-pen-up"
              className="machine-dlg__num"
              value={isZ ? settings.penUpZMm : settings.penUpServo}
              onChange={(e) => {
                if (isZ) {
                  onChange({
                    ...settings,
                    penUpZMm: parseFinite(e.target.value, settings.penUpZMm, -100, 200),
                  });
                } else {
                  onChange({
                    ...settings,
                    penUpServo: Math.round(
                      parseFinite(e.target.value, settings.penUpServo, 0, 1000),
                    ),
                  });
                }
              }}
            />
          </label>
          <label className="machine-dlg__pen-val">
            <span>Down</span>
            <input
              type="number"
              step={isZ ? 0.5 : 1}
              aria-label={isZ ? 'Pen down Z mm' : 'Pen down servo S'}
              data-testid="machine-pen-down"
              className="machine-dlg__num"
              value={isZ ? settings.penDownZMm : settings.penDownServo}
              onChange={(e) => {
                if (isZ) {
                  onChange({
                    ...settings,
                    penDownZMm: parseFinite(e.target.value, settings.penDownZMm, -100, 200),
                  });
                } else {
                  onChange({
                    ...settings,
                    penDownServo: Math.round(
                      parseFinite(e.target.value, settings.penDownServo, 0, 1000),
                    ),
                  });
                }
              }}
            />
          </label>
        </div>
      </div>
    </>
  );
}

function MachineTopRows(props: {
  readonly settings: MachineExportSettings;
  readonly onSwitchMachine: (machine: MachineKind) => void;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, onSwitchMachine, onChange } = props;
  return (
    <>
      <DialogSegmentedRow
        label="Machine"
        testId="machine-kind-row"
        selectedValue={settings.machine}
        options={[
          { value: 'laser', label: 'Laser', testId: 'machine-kind-laser' },
          { value: 'pen-plotter', label: 'Pen plotter', testId: 'machine-kind-pen-plotter' },
        ]}
        onSelect={(val) => {
          onSwitchMachine(val as MachineKind);
        }}
      />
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
    </>
  );
}

function MachineBottomRows(props: {
  readonly settings: MachineExportSettings;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, onChange } = props;
  const isLaser = settings.machine === 'laser';
  return (
    <>
      {isLaser ? (
        <DialogSegmentedRow
          label="Power mode"
          testId="machine-power-mode-row"
          selectedValue={settings.powerMode}
          options={[
            { value: 'm4', label: 'M4 dynamic', testId: 'machine-power-m4' },
            { value: 'm3', label: 'M3 constant', testId: 'machine-power-m3' },
          ]}
          onSelect={(val) => {
            onChange({ ...settings, powerMode: val as LaserPowerMode });
          }}
        />
      ) : (
        <PenLiftRows settings={settings} onChange={onChange} />
      )}
      <DialogSegmentedRow
        label="Order"
        testId="machine-order-row"
        selectedValue={settings.order}
        options={[
          { value: 'inside-first', label: 'Inside first', testId: 'machine-order-inside-first' },
          { value: 'as-drawn', label: 'As drawn', testId: 'machine-order-as-drawn' },
        ]}
        onSelect={(val) => {
          onChange({ ...settings, order: val as MachineCutOrder });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">File</span>
        <input
          type="text"
          aria-label="Output file name"
          data-testid="machine-file-name"
          className="machine-dlg__text"
          value={settings.fileName ?? 'bracket.gcode'}
          onChange={(e) => {
            onChange({ ...settings, fileName: e.target.value });
          }}
        />
      </div>
    </>
  );
}

function MachineLayersSection(props: {
  readonly layers: readonly SketchLayer[];
  readonly settings: MachineExportSettings;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { layers, settings, onChange } = props;
  const isLaser = settings.machine === 'laser';
  const patchLayer = (layerId: string, patch: Partial<MachineLayerSetting>): void => {
    const layer = layers.find((l) => l.id === layerId);
    const cur =
      settings.layers[layerId] ?? defaultLayerSettingFor(layer?.intent ?? 'cut', settings.machine);
    onChange({ ...settings, layers: { ...settings.layers, [layerId]: { ...cur, ...patch } } });
  };
  return (
    <>
      <div className="machine-dlg__cols">
        <span>Layer</span>
        <span
          className={`machine-dlg__cols-right${isLaser ? '' : ' machine-dlg__cols-right--pen'}`}
        >
          {isLaser ? <span>Power %</span> : null}
          <span>Speed</span>
          <span>Passes</span>
        </span>
      </div>
      {layers.map((layer) => {
        const setting =
          settings.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, settings.machine);
        return (
          <MachineLayerRow
            key={layer.id}
            layer={layer}
            setting={setting}
            isLaser={isLaser}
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

/** Export for machine dialog (frame svg-out-02-export-machine): Laser & Pen plotter G-code. */
export function ExportMachineDialog(props: ExportMachineDialogProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, { trapFocus: true, onEscape: props.onCancel });
  const { settings, layers, plan, onChange } = props;
  const exportDisabled = plan.totalPaths === 0 || (settings.fileName ?? '').trim().length === 0;

  const switchMachine = (machine: MachineKind): void => {
    const nextLayers: Record<string, MachineLayerSetting> = {};
    for (const layer of layers) {
      nextLayers[layer.id] = defaultLayerSettingFor(layer.intent, machine);
    }
    onChange({ ...settings, machine, layers: nextLayers });
  };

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
      <MachineTopRows settings={settings} onSwitchMachine={switchMachine} onChange={onChange} />
      <MachineLayersSection layers={layers} settings={settings} onChange={onChange} />
      <MachineBottomRows settings={settings} onChange={onChange} />
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="Export"
        cancelTestId="machine-export-cancel"
        applyTestId="machine-export-apply"
        applyDisabled={exportDisabled}
        disabledReason="Enable at least one layer with exportable geometry"
        readyGlow
        onCancel={props.onCancel}
        onApply={props.onExport}
      />
    </section>
  );
}
