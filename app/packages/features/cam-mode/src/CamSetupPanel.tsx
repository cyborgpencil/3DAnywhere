import { useRef, type ReactElement } from 'react';
import type { CamPostFlavor, CamStockBox, CamStockSetup, CamWcsOrigin } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import './camMode.css';

const STOCK_MODES = [
  { value: 'bbox-margin', label: 'BBox + Margin', testId: 'cam-stock-bbox' },
  { value: 'fixed', label: 'Fixed Size', testId: 'cam-stock-fixed' },
] as const;

const WCS_ORIGINS: ReadonlyArray<{ readonly value: CamWcsOrigin; readonly label: string }> = [
  { value: 'stock-top-center', label: 'Top Center' },
  { value: 'stock-top-front-left', label: 'Front-Left Top' },
  { value: 'part-origin', label: 'Part Origin' },
];

const MACHINES: ReadonlyArray<{ readonly value: CamPostFlavor; readonly label: string }> = [
  { value: 'carvera-air', label: 'Carvera Air' },
  { value: 'grbl', label: 'GRBL' },
  { value: 'linuxcnc', label: 'LinuxCNC' },
];

function SetupNumInput(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly step: number;
  readonly onChange: (n: number) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">{props.label}</span>
      <input
        type="number"
        min={props.min}
        step={props.step}
        className="cam-inp"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= props.min) props.onChange(v);
        }}
      />
    </div>
  );
}

function SetupSelectRows(props: {
  readonly setup: CamStockSetup;
  readonly onChange: (patch: Partial<CamStockSetup>) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Machine</span>
        <select
          className="cam-sel"
          data-testid="cam-setup-machine"
          value={props.setup.machine}
          onChange={(e) => {
            props.onChange({ machine: e.target.value as CamPostFlavor });
          }}
        >
          {MACHINES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <DialogSegmentedRow
        label="Stock"
        options={STOCK_MODES}
        selectedValue={props.setup.mode}
        onSelect={(mode) => {
          props.onChange({ mode: mode as CamStockSetup['mode'] });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">WCS Code</span>
        <select
          className="cam-sel"
          data-testid="cam-setup-wcs-code"
          value={props.setup.wcsCode}
          onChange={(e) => {
            props.onChange({ wcsCode: e.target.value as CamStockSetup['wcsCode'] });
          }}
        >
          <option value="G54">G54</option>
          <option value="G55">G55</option>
          <option value="G56">G56</option>
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">WCS Origin</span>
        <select
          className="cam-sel"
          data-testid="cam-setup-wcs-origin"
          value={props.setup.wcsOrigin}
          onChange={(e) => {
            props.onChange({ wcsOrigin: e.target.value as CamWcsOrigin });
          }}
        >
          {WCS_ORIGINS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** Stock, Machine, and WCS Setup dialog (`C18`, `cam-mode-01-setup-wcs`). */
export function CamSetupPanel(props: {
  readonly setup: CamStockSetup;
  readonly stockPreview: CamStockBox;
  readonly onChange: (patch: Partial<CamStockSetup>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onCancel });
  const sx = (props.stockPreview.max.x - props.stockPreview.min.x).toFixed(1);
  const sy = (props.stockPreview.max.y - props.stockPreview.min.y).toFixed(1);
  const sz = (props.stockPreview.max.z - props.stockPreview.min.z).toFixed(1);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="CAM Stock & WCS Setup"
      className="dlg-card cam-card"
      data-testid="cam-setup-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, false, props.onApply);
      }}
    >
      <div className="cam-card__hd">
        <h2 className="cam-card__title">Stock &amp; WCS Setup</h2>
      </div>
      <SetupSelectRows setup={props.setup} onChange={props.onChange} />
      <SetupNumInput
        label="XY margin mm"
        testId="cam-setup-margin-xy"
        value={props.setup.marginXyMm}
        min={0}
        step={0.5}
        onChange={(v) => {
          props.onChange({ marginXyMm: v });
        }}
      />
      <SetupNumInput
        label="Z top margin mm"
        testId="cam-setup-margin-ztop"
        value={props.setup.marginZTopMm}
        min={0}
        step={0.5}
        onChange={(v) => {
          props.onChange({ marginZTopMm: v });
        }}
      />
      <SetupNumInput
        label="Safe Z mm"
        testId="cam-setup-safez"
        value={props.setup.safeZMm}
        min={1}
        step={1}
        onChange={(v) => {
          props.onChange({ safeZMm: v });
        }}
      />
      <div className="cam-summary" data-testid="cam-setup-stock-size">
        Stock: {sx} x {sy} x {sz} mm ({props.setup.wcsCode})
      </div>
      <DialogActionButtons
        cancelTestId="cam-setup-cancel"
        applyTestId="cam-setup-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </div>
  );
}
