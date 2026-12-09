import { useRef, useState, type ReactElement } from 'react';
import {
  isFeatureEnabled,
  type CamFixturePresetId,
  type CamOperation,
  type CamPostFlavor,
  type CamStockBox,
  type CamStockSetup,
  type CamTool,
  type CamWcsCode,
  type CamWcsOrigin,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import { CAM_MACHINE_PROFILE_LIST } from './machineProfiles';
import { CAM_10_POINT_ORIGINS, CAM_WCS_CODES, createFlipSetupRecord } from './wcsOrigins';
import { CamSetupSheetModal } from './CamSetupSheetModal';
import './camMode.css';

const STOCK_MODES = [
  { value: 'bbox-margin', label: 'BBox + Margin', testId: 'cam-stock-bbox' },
  { value: 'fixed', label: 'Fixed Size', testId: 'cam-stock-fixed' },
] as const;

const LEGACY_WCS_ORIGINS: ReadonlyArray<{ readonly value: CamWcsOrigin; readonly label: string }> =
  [
    { value: 'stock-top-center', label: 'Top Center' },
    { value: 'stock-top-front-left', label: 'Front-Left Top' },
    { value: 'part-origin', label: 'Part Origin' },
  ];

const LEGACY_MACHINES: ReadonlyArray<{ readonly value: CamPostFlavor; readonly label: string }> = [
  { value: 'carvera-air', label: 'Carvera Air' },
  { value: 'grbl', label: 'GRBL' },
  { value: 'linuxcnc', label: 'LinuxCNC' },
];

const FIXTURE_OPTIONS: ReadonlyArray<{
  readonly value: CamFixturePresetId;
  readonly label: string;
}> = [
  { value: 'none', label: 'None (Stock Only)' },
  { value: 'smw-plate', label: 'SMW 1/4"-20 Plate' },
  { value: 'hobby-mod-vise', label: 'Hobby Mod Vise' },
  { value: 'smw-and-vise', label: 'SMW Plate + Mod Vise' },
];

const FLIP_OPTIONS = [
  { value: 'off', label: 'Off', testId: 'cam-flip-off' },
  { value: 'x', label: 'Flip X', testId: 'cam-flip-x' },
  { value: 'y', label: 'Flip Y', testId: 'cam-flip-y' },
] as const;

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

function LegacySetupSelectRows(props: {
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
          {LEGACY_MACHINES.map((m) => (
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
            props.onChange({ wcsCode: e.target.value as CamWcsCode });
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
          {LEGACY_WCS_ORIGINS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

function SetupWcsAndFixturesRows(props: {
  readonly setup: CamStockSetup;
  readonly fixturePreset: CamFixturePresetId;
  readonly flipAxis: 'off' | 'x' | 'y';
  readonly onChange: (patch: Partial<CamStockSetup>) => void;
  readonly onChangeFixture: (preset: CamFixturePresetId) => void;
  readonly onChangeFlip: (axis: 'off' | 'x' | 'y') => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">WCS Code</span>
        <select
          className="cam-sel"
          data-testid="cam-setup-wcs-code"
          value={props.setup.wcsCode}
          onChange={(e) => {
            props.onChange({ wcsCode: e.target.value as CamWcsCode });
          }}
        >
          {CAM_WCS_CODES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </div>
      <div className="dlg-row__label" style={{ marginBottom: 4 }}>
        10-Point WCS Origin
      </div>
      <div className="cam-wcs-grid" data-testid="cam-setup-wcs-10pt">
        {CAM_10_POINT_ORIGINS.map((pt) => {
          const active = props.setup.wcsOrigin === pt.id;
          return (
            <button
              key={pt.id}
              type="button"
              title={pt.label}
              data-testid={`cam-wcs-pt-${pt.id}`}
              className={`cam-wcs-pt${active ? ' cam-wcs-pt--on' : ''}`}
              onClick={() => {
                props.onChange({ wcsOrigin: pt.id });
              }}
            >
              {pt.shortLabel}
            </button>
          );
        })}
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Fixtures</span>
        <select
          className="cam-sel"
          data-testid="cam-setup-fixture"
          value={props.fixturePreset}
          onChange={(e) => {
            props.onChangeFixture(e.target.value as CamFixturePresetId);
          }}
        >
          {FIXTURE_OPTIONS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>
      <DialogSegmentedRow
        label="Flip Setup"
        options={FLIP_OPTIONS}
        selectedValue={props.flipAxis}
        onSelect={(axis) => {
          props.onChangeFlip(axis as 'off' | 'x' | 'y');
        }}
      />
    </>
  );
}

function SetupV1ExtraControls(props: {
  readonly setup: CamStockSetup;
  readonly fixturePreset: CamFixturePresetId;
  readonly flipAxis: 'off' | 'x' | 'y';
  readonly onChange: (patch: Partial<CamStockSetup>) => void;
  readonly onChangeFixture: (preset: CamFixturePresetId) => void;
  readonly onChangeFlip: (axis: 'off' | 'x' | 'y') => void;
}): ReactElement {
  const fixed = props.setup.fixedSizeMm ?? { x: 100, y: 60, z: 19 };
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
          {CAM_MACHINE_PROFILE_LIST.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <DialogSegmentedRow
        label="Stock"
        options={STOCK_MODES}
        selectedValue={props.setup.mode}
        onSelect={(mode) => {
          const nextMode = mode as CamStockSetup['mode'];
          props.onChange({
            mode: nextMode,
            fixedSizeMm: nextMode === 'fixed' ? fixed : props.setup.fixedSizeMm,
          });
        }}
      />
      {props.setup.mode === 'fixed' ? (
        <div className="cam-fixed-grid">
          {(['x', 'y', 'z'] as const).map((axis) => (
            <label key={axis} className="cam-fixed-cell">
              <span>{axis.toUpperCase()} mm</span>
              <input
                type="number"
                min={1}
                step={1}
                className="cam-inp cam-inp--sm"
                data-testid={`cam-setup-fixed-${axis}`}
                value={fixed[axis]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 1) {
                    props.onChange({ fixedSizeMm: { ...fixed, [axis]: v } });
                  }
                }}
              />
            </label>
          ))}
        </div>
      ) : null}
      <SetupWcsAndFixturesRows
        setup={props.setup}
        fixturePreset={props.fixturePreset}
        flipAxis={props.flipAxis}
        onChange={props.onChange}
        onChangeFixture={props.onChangeFixture}
        onChangeFlip={props.onChangeFlip}
      />
    </>
  );
}

function SetupMarginInputs(props: {
  readonly setup: CamStockSetup;
  readonly onChange: (patch: Partial<CamStockSetup>) => void;
}): ReactElement {
  return (
    <>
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
    </>
  );
}

function SetupPanelFooter(props: {
  readonly v1: boolean;
  readonly stockPreview: CamStockBox;
  readonly wcsCode: string;
  readonly onOpenSheet: () => void;
  readonly onCancel: () => void;
  readonly onApply: () => void;
}): ReactElement {
  const sx = (props.stockPreview.max.x - props.stockPreview.min.x).toFixed(1);
  const sy = (props.stockPreview.max.y - props.stockPreview.min.y).toFixed(1);
  const sz = (props.stockPreview.max.z - props.stockPreview.min.z).toFixed(1);
  return (
    <>
      <div className="cam-summary" data-testid="cam-setup-stock-size">
        Stock: {sx} x {sy} x {sz} mm ({props.wcsCode})
      </div>
      {props.v1 ? (
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          style={{ width: '100%', marginTop: 6 }}
          data-testid="cam-setup-sheet-btn"
          onClick={props.onOpenSheet}
        >
          Setup Sheet…
        </button>
      ) : null}
      <DialogActionButtons
        cancelTestId="cam-setup-cancel"
        applyTestId="cam-setup-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </>
  );
}

/** Stock, Machine, Fixtures, and WCS Setup dialog (`C18`, `cam-mode-01` / `cam-mode-06` / `cam-mode-07`). */
export function CamSetupPanel(props: {
  readonly setup: CamStockSetup;
  readonly stockPreview: CamStockBox;
  readonly projectName?: string | undefined;
  readonly tools?: readonly CamTool[] | undefined;
  readonly operations?: readonly CamOperation[] | undefined;
  readonly onChange: (patch: Partial<CamStockSetup>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onCancel });
  const v1 = isFeatureEnabled('camV1');
  const [fixturePreset, setFixturePreset] = useState<CamFixturePresetId>('smw-and-vise');
  const [flipAxis, setFlipAxis] = useState<'off' | 'x' | 'y'>('off');
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleFlip = (axis: 'off' | 'x' | 'y') => {
    setFlipAxis(axis);
    if (axis !== 'off') {
      const flipped = createFlipSetupRecord(props.setup, axis);
      props.onChange({ wcsCode: flipped.setup.wcsCode, wcsOrigin: flipped.setup.wcsOrigin });
    }
  };

  return (
    <>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-label="CAM Stock & WCS Setup"
        className={`dlg-card cam-card${v1 ? ' cam-card--v1' : ''}`}
        data-testid="cam-setup-panel"
        onKeyDown={(e) => {
          handleDialogContainerKeyDown(e, false, props.onApply);
        }}
      >
        {v1 ? (
          <SetupV1ExtraControls
            setup={props.setup}
            fixturePreset={fixturePreset}
            flipAxis={flipAxis}
            onChange={props.onChange}
            onChangeFixture={setFixturePreset}
            onChangeFlip={handleFlip}
          />
        ) : (
          <LegacySetupSelectRows setup={props.setup} onChange={props.onChange} />
        )}
        <SetupMarginInputs setup={props.setup} onChange={props.onChange} />
        <SetupPanelFooter
          v1={v1}
          stockPreview={props.stockPreview}
          wcsCode={props.setup.wcsCode}
          onOpenSheet={() => {
            setSheetOpen(true);
          }}
          onCancel={props.onCancel}
          onApply={props.onApply}
        />
      </div>
      {v1 && sheetOpen ? (
        <CamSetupSheetModal
          projectName={props.projectName ?? 'Project CAM'}
          setup={props.setup}
          stock={props.stockPreview}
          fixturePreset={fixturePreset}
          flipAxis={flipAxis}
          tools={props.tools ?? []}
          operations={props.operations ?? []}
          onClose={() => {
            setSheetOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
