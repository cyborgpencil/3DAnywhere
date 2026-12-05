import type { ReactElement } from 'react';
import {
  DEFAULT_KNIFE_DOWN_Z_MM,
  DEFAULT_KNIFE_OFFSET_MM,
  DEFAULT_KNIFE_SWIVEL_DEG,
  DEFAULT_KNIFE_UP_Z_MM,
  DEFAULT_LASER_KERF_MM,
  MAX_KNIFE_OFFSET_MM,
  MAX_KNIFE_SWIVEL_DEG,
  MAX_LASER_KERF_MM,
  MIN_KNIFE_OFFSET_MM,
  MIN_KNIFE_SWIVEL_DEG,
  MIN_LASER_KERF_MM,
  defaultExportFileName,
  isMachineDxfFormat,
  machineFileExtension,
  type LaserPowerMode,
  type MachineCutOrder,
  type MachineExportSettings,
  type PenLiftMode,
} from '@3da/core';
import { DialogSegmentedRow } from '@3da/ui';
import { parseMachineNumber } from './sketchPaths';

function LaserModeRows(props: {
  readonly settings: MachineExportSettings;
  readonly isDxf: boolean;
  readonly collapsedHoleCount: number;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, isDxf, collapsedHoleCount, onChange } = props;
  const kerfMm = settings.kerfMm ?? DEFAULT_LASER_KERF_MM;
  return (
    <>
      {!isDxf ? (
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
      ) : null}
      <div className="dlg-row" data-testid="machine-kerf-row">
        <span className="dlg-row__label">Kerf</span>
        <span className="machine-dlg__unit-field">
          <input
            type="number"
            min={MIN_LASER_KERF_MM}
            max={MAX_LASER_KERF_MM}
            step={0.01}
            aria-label="Laser kerf mm"
            data-testid="machine-kerf"
            className="machine-dlg__num"
            value={kerfMm}
            onChange={(e) => {
              onChange({
                ...settings,
                kerfMm: parseMachineNumber(
                  e.target.value,
                  kerfMm,
                  MIN_LASER_KERF_MM,
                  MAX_LASER_KERF_MM,
                ),
              });
            }}
          />
          <span className="machine-dlg__unit">mm</span>
        </span>
      </div>
      {collapsedHoleCount > 0 ? (
        <div className="machine-dlg__warn" role="status" data-testid="machine-kerf-warning">
          {collapsedHoleCount === 1
            ? '1 hole too small for the kerf'
            : `${String(collapsedHoleCount)} holes too small for the kerf`}
        </div>
      ) : null}
    </>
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
                    penUpZMm: parseMachineNumber(e.target.value, settings.penUpZMm, -100, 200),
                  });
                } else {
                  onChange({
                    ...settings,
                    penUpServo: Math.round(
                      parseMachineNumber(e.target.value, settings.penUpServo, 0, 1000),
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
                    penDownZMm: parseMachineNumber(e.target.value, settings.penDownZMm, -100, 200),
                  });
                } else {
                  onChange({
                    ...settings,
                    penDownServo: Math.round(
                      parseMachineNumber(e.target.value, settings.penDownServo, 0, 1000),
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

function DragKnifeZRow(props: {
  readonly settings: MachineExportSettings;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, onChange } = props;
  const downZMm = settings.knifeDownZMm ?? DEFAULT_KNIFE_DOWN_Z_MM;
  const upZMm = settings.knifeUpZMm ?? DEFAULT_KNIFE_UP_Z_MM;
  return (
    <div className="dlg-row" data-testid="machine-knife-z-row">
      <span className="dlg-row__label">Knife down / up</span>
      <div className="machine-dlg__pen-vals">
        <label className="machine-dlg__pen-val">
          <span>Down</span>
          <input
            type="number"
            step={0.1}
            aria-label="Knife down Z mm"
            data-testid="machine-knife-down"
            className="machine-dlg__num"
            value={downZMm}
            onChange={(e) => {
              onChange({
                ...settings,
                knifeDownZMm: parseMachineNumber(e.target.value, downZMm, -100, 200),
              });
            }}
          />
        </label>
        <label className="machine-dlg__pen-val">
          <span>Up</span>
          <input
            type="number"
            step={0.5}
            aria-label="Knife up Z mm"
            data-testid="machine-knife-up"
            className="machine-dlg__num"
            value={upZMm}
            onChange={(e) => {
              onChange({
                ...settings,
                knifeUpZMm: parseMachineNumber(e.target.value, upZMm, -100, 200),
              });
            }}
          />
        </label>
        <span className="machine-dlg__unit">mm</span>
      </div>
    </div>
  );
}

function DragKnifeRows(props: {
  readonly settings: MachineExportSettings;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, onChange } = props;
  const offsetMm = settings.knifeOffsetMm ?? DEFAULT_KNIFE_OFFSET_MM;
  const swivelDeg = settings.knifeSwivelDeg ?? DEFAULT_KNIFE_SWIVEL_DEG;
  const isGcode = (settings.knifeFormat ?? 'gcode') === 'gcode';
  return (
    <>
      <div className="dlg-row" data-testid="machine-knife-offset-row">
        <span className="dlg-row__label">Blade offset</span>
        <span className="machine-dlg__unit-field">
          <input
            type="number"
            min={MIN_KNIFE_OFFSET_MM}
            max={MAX_KNIFE_OFFSET_MM}
            step={0.01}
            aria-label="Blade offset mm"
            data-testid="machine-knife-offset"
            className="machine-dlg__num"
            value={offsetMm}
            onChange={(e) => {
              onChange({
                ...settings,
                knifeOffsetMm: parseMachineNumber(
                  e.target.value,
                  offsetMm,
                  MIN_KNIFE_OFFSET_MM,
                  MAX_KNIFE_OFFSET_MM,
                ),
              });
            }}
          />
          <span className="machine-dlg__unit">mm</span>
        </span>
      </div>
      <div className="dlg-row" data-testid="machine-knife-swivel-row">
        <span className="dlg-row__label">Swivel above</span>
        <span className="machine-dlg__unit-field">
          <input
            type="number"
            min={MIN_KNIFE_SWIVEL_DEG}
            max={MAX_KNIFE_SWIVEL_DEG}
            step={1}
            aria-label="Swivel above degrees"
            data-testid="machine-knife-swivel"
            className="machine-dlg__num"
            value={swivelDeg}
            onChange={(e) => {
              onChange({
                ...settings,
                knifeSwivelDeg: parseMachineNumber(
                  e.target.value,
                  swivelDeg,
                  MIN_KNIFE_SWIVEL_DEG,
                  MAX_KNIFE_SWIVEL_DEG,
                ),
              });
            }}
          />
          <span className="machine-dlg__unit">°</span>
        </span>
      </div>
      {isGcode ? <DragKnifeZRow settings={settings} onChange={onChange} /> : null}
    </>
  );
}

/** Mode-specific settings, cut ordering, and output filename rows for ExportMachineDialog. */
export function MachineBottomRows(props: {
  readonly settings: MachineExportSettings;
  readonly collapsedHoleCount: number;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { settings, collapsedHoleCount, onChange } = props;
  const isDxf = isMachineDxfFormat(settings);
  const fallbackFile = defaultExportFileName(
    undefined,
    machineFileExtension(
      settings.machine,
      settings.knifeFormat ?? 'gcode',
      settings.laserFormat ?? 'gcode',
    ),
  );
  return (
    <>
      {settings.machine === 'laser' ? (
        <LaserModeRows
          settings={settings}
          isDxf={isDxf}
          collapsedHoleCount={collapsedHoleCount}
          onChange={onChange}
        />
      ) : settings.machine === 'pen-plotter' ? (
        <PenLiftRows settings={settings} onChange={onChange} />
      ) : !isDxf ? (
        <DragKnifeRows settings={settings} onChange={onChange} />
      ) : null}
      {!isDxf ? (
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
      ) : null}
      <div className="dlg-row">
        <span className="dlg-row__label">File</span>
        <input
          type="text"
          aria-label="Output file name"
          data-testid="machine-file-name"
          className="machine-dlg__text"
          value={settings.fileName ?? fallbackFile}
          onChange={(e) => {
            onChange({ ...settings, fileName: e.target.value });
          }}
        />
      </div>
    </>
  );
}
