import type { ReactElement } from 'react';
import {
  CNC_TOOLS,
  MAX_CNC_DEPTH_MM,
  MAX_CNC_FEED_MM_PER_MIN,
  MAX_CNC_PLUNGE_MM_PER_MIN,
  MAX_CNC_SAFE_Z_MM,
  MAX_CNC_SPINDLE_RPM,
  MAX_CNC_STEPOVER_PERCENT,
  MAX_CNC_STEP_DOWN_MM,
  MAX_CNC_STOCK_MARGIN_MM,
  MAX_CNC_STOCK_Z_MM,
  MIN_CNC_DEPTH_MM,
  MIN_CNC_FEED_MM_PER_MIN,
  MIN_CNC_PLUNGE_MM_PER_MIN,
  MIN_CNC_SAFE_Z_MM,
  MIN_CNC_SPINDLE_RPM,
  MIN_CNC_STEPOVER_PERCENT,
  MIN_CNC_STEP_DOWN_MM,
  MIN_CNC_STOCK_MARGIN_MM,
  MIN_CNC_STOCK_Z_MM,
  defaultCncLayerOperationFor,
  reconcileCncSettings,
  type CncExportSettings,
  type CncLayerOperation,
  type CncMachineProfile,
  type CncOperation,
  type CncToolId,
  type MachineExportSettings,
  type SketchLayer,
} from '@3da/core';
import { DialogSegmentedRow, UiIcon } from '@3da/ui';
import { parseMachineNumber } from './sketchPaths';
import type { CncPlan } from './types';

function CncNumInput(props: {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly label: string;
  readonly testId: string;
  readonly round?: boolean;
  readonly onValue: (val: number) => void;
}): ReactElement {
  return (
    <input
      type="number"
      min={props.min}
      max={props.max}
      step={props.step}
      aria-label={props.label}
      data-testid={props.testId}
      className="machine-dlg__num"
      value={props.value}
      onChange={(e) => {
        const parsed = parseMachineNumber(e.target.value, props.value, props.min, props.max);
        props.onValue(props.round ? Math.round(parsed) : parsed);
      }}
    />
  );
}

function CncProfileAndStockRows(props: {
  readonly cnc: CncExportSettings;
  readonly onPatchCnc: (patch: Partial<CncExportSettings>) => void;
}): ReactElement {
  const { cnc, onPatchCnc } = props;
  return (
    <>
      <div className="dlg-row" data-testid="machine-cnc-profile-row">
        <span className="dlg-row__label">Profile</span>
        <select
          aria-label="CNC profile"
          data-testid="machine-cnc-profile"
          className="machine-dlg__select machine-dlg__select--profile"
          value={cnc.profile}
          onChange={(e) => {
            onPatchCnc({ profile: e.target.value as CncMachineProfile });
          }}
        >
          <option value="carvera-air">Carvera Air</option>
        </select>
      </div>
      <div className="dlg-row" data-testid="machine-cnc-stock-row">
        <span className="dlg-row__label">Stock</span>
        <div className="machine-dlg__cnc-pair">
          <label className="machine-dlg__pen-val">
            <span>Z</span>
            <CncNumInput
              value={cnc.stockZMm}
              min={MIN_CNC_STOCK_Z_MM}
              max={MAX_CNC_STOCK_Z_MM}
              step={0.5}
              label="Stock thickness Z mm"
              testId="machine-cnc-stock-z"
              onValue={(stockZMm) => {
                onPatchCnc({ stockZMm });
              }}
            />
          </label>
          <label className="machine-dlg__pen-val">
            <span>Margin</span>
            <CncNumInput
              value={cnc.stockMarginMm}
              min={MIN_CNC_STOCK_MARGIN_MM}
              max={MAX_CNC_STOCK_MARGIN_MM}
              step={1}
              label="Stock margin mm"
              testId="machine-cnc-margin"
              onValue={(stockMarginMm) => {
                onPatchCnc({ stockMarginMm });
              }}
            />
          </label>
          <span className="machine-dlg__unit">mm</span>
        </div>
      </div>
    </>
  );
}

function CncLayerRow(props: {
  readonly layer: SketchLayer;
  readonly layerOp: CncLayerOperation;
  readonly onPatch: (patch: Partial<CncLayerOperation>) => void;
}): ReactElement {
  const { layer, layerOp, onPatch } = props;
  const isOff = layerOp.operation === 'off';
  return (
    <div className="machine-dlg__layer" data-testid={`machine-cnc-layer-row-${layer.id}`}>
      <span className="machine-dlg__layer-label">
        <span className="machine-dlg__swatch" style={{ background: layer.color }} />
        <span>{layer.name}</span>
      </span>
      <div className="machine-dlg__layer-fields machine-dlg__layer-fields--cnc">
        <select
          aria-label={`${layer.name} operation`}
          data-testid={`machine-cnc-op-${layer.id}`}
          className="machine-dlg__select"
          value={layerOp.operation}
          onChange={(e) => {
            onPatch({ operation: e.target.value as CncOperation });
          }}
        >
          <option value="off">Off</option>
          <option value="profile-outside">Profile outside</option>
          <option value="profile-inside">Profile inside</option>
          <option value="pocket">Pocket</option>
          <option value="engrave">Engrave</option>
        </select>
        <input
          type="number"
          min={MIN_CNC_DEPTH_MM}
          max={MAX_CNC_DEPTH_MM}
          step={0.1}
          disabled={isOff}
          aria-label={`${layer.name} depth mm`}
          data-testid={`machine-cnc-depth-${layer.id}`}
          className="machine-dlg__num"
          value={layerOp.depthMm}
          onChange={(e) => {
            onPatch({
              depthMm: parseMachineNumber(
                e.target.value,
                layerOp.depthMm,
                MIN_CNC_DEPTH_MM,
                MAX_CNC_DEPTH_MM,
              ),
            });
          }}
        />
        <select
          disabled={isOff}
          aria-label={`${layer.name} tool`}
          data-testid={`machine-cnc-tool-${layer.id}`}
          className="machine-dlg__select"
          value={layerOp.tool}
          onChange={(e) => {
            onPatch({ tool: e.target.value as CncToolId });
          }}
        >
          {CNC_TOOLS.map((tool) => (
            <option key={tool.id} value={tool.id}>
              {tool.shortLabel}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function CncStepAndModeRows(props: {
  readonly cnc: CncExportSettings;
  readonly onPatchCnc: (patch: Partial<CncExportSettings>) => void;
}): ReactElement {
  const { cnc, onPatchCnc } = props;
  return (
    <>
      <div className="dlg-row" data-testid="machine-cnc-step-row">
        <span className="dlg-row__label">Step-down · stepover</span>
        <div className="machine-dlg__cnc-pair">
          <label className="machine-dlg__pen-val">
            <CncNumInput
              value={cnc.stepDownMm}
              min={MIN_CNC_STEP_DOWN_MM}
              max={MAX_CNC_STEP_DOWN_MM}
              step={0.1}
              label="Step-down mm"
              testId="machine-cnc-stepdown"
              onValue={(stepDownMm) => {
                onPatchCnc({ stepDownMm });
              }}
            />
            <span className="machine-dlg__unit">mm</span>
          </label>
          <label className="machine-dlg__pen-val">
            <CncNumInput
              value={cnc.stepoverPercent}
              min={MIN_CNC_STEPOVER_PERCENT}
              max={MAX_CNC_STEPOVER_PERCENT}
              step={5}
              label="Stepover percent"
              testId="machine-cnc-stepover"
              onValue={(stepoverPercent) => {
                onPatchCnc({ stepoverPercent });
              }}
            />
            <span className="machine-dlg__unit">%</span>
          </label>
        </div>
      </div>
      <DialogSegmentedRow
        label="Direction"
        testId="machine-cnc-direction-row"
        selectedValue={cnc.climb ? 'climb' : 'conventional'}
        options={[
          { value: 'climb', label: 'Climb', testId: 'machine-cnc-direction-climb' },
          {
            value: 'conventional',
            label: 'Conventional',
            testId: 'machine-cnc-direction-conventional',
          },
        ]}
        onSelect={(val) => {
          onPatchCnc({ climb: val === 'climb' });
        }}
      />
      <DialogSegmentedRow
        label="Tabs"
        testId="machine-cnc-tabs-row"
        selectedValue={cnc.tabsEnabled ? 'on' : 'off'}
        options={[
          { value: 'off', label: 'Off', testId: 'machine-cnc-tabs-off' },
          { value: 'on', label: 'On', testId: 'machine-cnc-tabs-on' },
        ]}
        onSelect={(val) => {
          onPatchCnc({ tabsEnabled: val === 'on' });
        }}
      />
    </>
  );
}

function CncFeedAndSafeZRows(props: {
  readonly cnc: CncExportSettings;
  readonly onPatchCnc: (patch: Partial<CncExportSettings>) => void;
}): ReactElement {
  const { cnc, onPatchCnc } = props;
  return (
    <>
      <div className="dlg-row" data-testid="machine-cnc-feeds-row">
        <span className="dlg-row__label">Feed · plunge · rpm</span>
        <div className="machine-dlg__cnc-triple">
          <CncNumInput
            value={cnc.feedMmPerMin}
            min={MIN_CNC_FEED_MM_PER_MIN}
            max={MAX_CNC_FEED_MM_PER_MIN}
            step={50}
            label="Feed mm per min"
            testId="machine-cnc-feed"
            round
            onValue={(feedMmPerMin) => {
              onPatchCnc({ feedMmPerMin });
            }}
          />
          <CncNumInput
            value={cnc.plungeMmPerMin}
            min={MIN_CNC_PLUNGE_MM_PER_MIN}
            max={MAX_CNC_PLUNGE_MM_PER_MIN}
            step={25}
            label="Plunge mm per min"
            testId="machine-cnc-plunge"
            round
            onValue={(plungeMmPerMin) => {
              onPatchCnc({ plungeMmPerMin });
            }}
          />
          <CncNumInput
            value={cnc.spindleRpm}
            min={MIN_CNC_SPINDLE_RPM}
            max={MAX_CNC_SPINDLE_RPM}
            step={500}
            label="Spindle rpm"
            testId="machine-cnc-rpm"
            round
            onValue={(spindleRpm) => {
              onPatchCnc({ spindleRpm });
            }}
          />
        </div>
      </div>
      <div className="dlg-row" data-testid="machine-cnc-safez-row">
        <span className="dlg-row__label">Safe Z</span>
        <span className="machine-dlg__unit-field">
          <CncNumInput
            value={cnc.safeZMm}
            min={MIN_CNC_SAFE_Z_MM}
            max={MAX_CNC_SAFE_Z_MM}
            step={0.5}
            label="Safe Z mm"
            testId="machine-cnc-safez"
            onValue={(safeZMm) => {
              onPatchCnc({ safeZMm });
            }}
          />
          <span className="machine-dlg__unit">mm</span>
        </span>
      </div>
    </>
  );
}

/** CNC router (Carvera Air) rows for ExportMachineDialog matching frame svg-out-05. */
export function ExportMachineCncRows(props: {
  readonly layers: readonly SketchLayer[];
  readonly settings: MachineExportSettings;
  readonly cncPlan: CncPlan | undefined;
  readonly fallbackFile: string;
  readonly onChange: (next: MachineExportSettings) => void;
}): ReactElement {
  const { layers, settings, cncPlan, fallbackFile, onChange } = props;
  const cnc = reconcileCncSettings(settings.cnc, layers);
  const patchCnc = (patch: Partial<CncExportSettings>): void => {
    onChange({ ...settings, cnc: { ...cnc, ...patch } });
  };
  const patchLayerOp = (layerId: string, patch: Partial<CncLayerOperation>): void => {
    const layer = layers.find((l) => l.id === layerId);
    const cur =
      cnc.layers[layerId] ?? defaultCncLayerOperationFor(layer?.intent ?? 'cut', cnc.stockZMm);
    patchCnc({ layers: { ...cnc.layers, [layerId]: { ...cur, ...patch } } });
  };

  return (
    <>
      <CncProfileAndStockRows cnc={cnc} onPatchCnc={patchCnc} />
      <div className="machine-dlg__cols" data-testid="machine-cnc-layers-header">
        <span>Layer</span>
        <span className="machine-dlg__cols-right machine-dlg__cols-right--cnc">
          <span>Operation</span>
          <span>Depth</span>
          <span>Tool</span>
        </span>
      </div>
      {layers.map((layer) => {
        const layerOp =
          cnc.layers[layer.id] ?? defaultCncLayerOperationFor(layer.intent, cnc.stockZMm);
        return (
          <CncLayerRow
            key={layer.id}
            layer={layer}
            layerOp={layerOp}
            onPatch={(patch) => {
              patchLayerOp(layer.id, patch);
            }}
          />
        );
      })}
      <CncStepAndModeRows cnc={cnc} onPatchCnc={patchCnc} />
      <CncFeedAndSafeZRows cnc={cnc} onPatchCnc={patchCnc} />
      {cncPlan?.warnings.map((msg, idx) => (
        <div
          key={`cnc-warn-${String(idx)}`}
          className="machine-dlg__warn"
          role="status"
          data-testid="machine-cnc-warning"
        >
          {msg}
        </div>
      ))}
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

/** Action bar for CNC router with Cancel, Simulate, and Export buttons. */
export function CncDialogActionButtons(props: {
  readonly simulateDisabled: boolean;
  readonly exportDisabled: boolean;
  readonly onCancel: () => void;
  readonly onSimulate?: (() => void) | undefined;
  readonly onExport: () => void;
}): ReactElement {
  const { simulateDisabled, exportDisabled, onCancel, onSimulate, onExport } = props;
  const simBtn = (
    <button
      type="button"
      className="dlg-btn dlg-btn--no"
      data-tooltip={simulateDisabled ? undefined : '2.5D simulation'}
      disabled={simulateDisabled}
      aria-disabled={simulateDisabled}
      onClick={onSimulate}
      data-testid="machine-simulate"
    >
      <span>▶ Simulate</span>
    </button>
  );
  const okBtn = (
    <button
      type="button"
      className={`dlg-btn dlg-btn--ok${!exportDisabled ? ' dlg-btn--ok-glow' : ''}`}
      data-tooltip={exportDisabled ? undefined : 'Export (Enter)'}
      disabled={exportDisabled}
      aria-disabled={exportDisabled}
      onClick={onExport}
      data-testid="machine-export-apply"
    >
      <UiIcon name="check" size={14} strokeWidth={2.5} />
      <span>Export</span>
    </button>
  );
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-tooltip="Cancel (Esc)"
        onClick={onCancel}
        data-testid="machine-export-cancel"
      >
        <UiIcon name="x" size={14} strokeWidth={2.5} />
        <span>Cancel</span>
      </button>
      {simulateDisabled ? (
        <span
          className="btn-tip-slot"
          data-tooltip="Enable at least one layer with exportable geometry"
        >
          {simBtn}
        </span>
      ) : (
        simBtn
      )}
      {exportDisabled ? (
        <span
          className="btn-tip-slot"
          data-tooltip="Enable at least one layer with exportable geometry"
        >
          {okBtn}
        </span>
      ) : (
        okBtn
      )}
    </div>
  );
}
