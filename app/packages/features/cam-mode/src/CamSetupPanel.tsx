import { useRef, useState, type ReactElement } from 'react';
import {
  type CamFixturePresetId,
  type CamOperation,
  type CamPlateGridKind,
  type CamPostFlavor,
  type CamSetupRecord,
  type CamStockBox,
  type CamStockSetup,
  type CamTool,
  type CamWcsCode,
} from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import { CAM_MACHINE_PROFILE_LIST } from './machineProfiles';
import { CAM_10_POINT_ORIGINS, CAM_WCS_CODES, createFlipSetupRecord } from './wcsOrigins';
import { CamSavedSetupsBar } from './CamSavedSetupsBar';
import {
  CamSetupMetaFields,
  CamSetupSmwPlateFields,
  CamSetupTravelInfoBanner,
  DraftNumberInput,
} from './CamSetupExtraFields';
import { CamSetupSheetModal } from './CamSetupSheetModal';
import './camMode.css';

const STOCK_MODES = [
  { value: 'bbox-margin', label: 'BBox + Margin', testId: 'cam-stock-bbox' },
  { value: 'fixed', label: 'Fixed Size', testId: 'cam-stock-fixed' },
] as const;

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
      <DraftNumberInput
        className="cam-inp"
        testId={props.testId}
        value={props.value}
        min={props.min}
        step={props.step}
        onChange={props.onChange}
      />
    </div>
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
              <DraftNumberInput
                className="cam-inp cam-inp--sm"
                testId={`cam-setup-fixed-${axis}`}
                ariaLabel={`Stock ${axis.toUpperCase()} mm`}
                value={fixed[axis]}
                min={1}
                step={1}
                onChange={(v) => {
                  props.onChange({ fixedSizeMm: { ...fixed, [axis]: v } });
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
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        style={{ width: '100%', marginTop: 6 }}
        data-testid="cam-setup-sheet-btn"
        onClick={props.onOpenSheet}
      >
        Setup Sheet…
      </button>
      <DialogActionButtons
        cancelTestId="cam-setup-cancel"
        applyTestId="cam-setup-apply"
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </>
  );
}

export type CamSetupMetaPatch = {
  readonly materialId?: string | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly flipAxis?: 'off' | 'x' | 'y' | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly clamps?: string | undefined;
  readonly notes?: string | undefined;
};

export type CamSetupPanelProps = {
  readonly setup: CamStockSetup;
  readonly stockPreview: CamStockBox;
  readonly projectName?: string | undefined;
  readonly tools?: readonly CamTool[] | undefined;
  readonly operations?: readonly CamOperation[] | undefined;
  readonly savedSetups?: readonly CamSetupRecord[] | undefined;
  readonly activeSetupId?: string | undefined;
  readonly materialId?: string | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly flipAxis?: 'off' | 'x' | 'y' | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly clamps?: string | undefined;
  readonly notes?: string | undefined;
  readonly onSelectSavedSetup?: ((id: string) => void) | undefined;
  readonly onSaveSetup?: (() => void) | undefined;
  readonly onSaveSetupAs?: ((name: string) => void) | undefined;
  readonly onDuplicateSetup?: ((id: string) => void) | undefined;
  readonly onRenameSetup?: ((id: string, name: string) => void) | undefined;
  readonly onDeleteSetup?: ((id: string) => void) | undefined;
  readonly onChangeMeta?: ((patch: CamSetupMetaPatch) => void) | undefined;
  readonly onChange: (patch: Partial<CamStockSetup>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

function useCamSetupPanelMeta(props: CamSetupPanelProps) {
  const [local, setLocal] = useState({
    fixturePreset: 'smw-and-vise' as CamFixturePresetId,
    flipAxis: 'off' as 'off' | 'x' | 'y',
    materialId: 'plywood',
    showPlateGrid: false,
    plateGridKind: 'inch-quarter-20' as CamPlateGridKind,
    clamps: '',
    notes: '',
  });
  const merged = {
    fixturePreset: props.fixturePreset ?? local.fixturePreset,
    flipAxis: props.flipAxis ?? local.flipAxis,
    materialId: props.materialId ?? local.materialId,
    showPlateGrid: props.showPlateGrid ?? local.showPlateGrid,
    plateGridKind: props.plateGridKind ?? local.plateGridKind,
    clamps: props.clamps ?? local.clamps,
    notes: props.notes ?? local.notes,
  };
  const updateMeta = (patch: CamSetupMetaPatch) => {
    setLocal((cur) => ({
      fixturePreset: patch.fixturePreset ?? cur.fixturePreset,
      flipAxis: patch.flipAxis ?? cur.flipAxis,
      materialId: patch.materialId ?? cur.materialId,
      showPlateGrid: patch.showPlateGrid ?? cur.showPlateGrid,
      plateGridKind: patch.plateGridKind ?? cur.plateGridKind,
      clamps: patch.clamps ?? cur.clamps,
      notes: patch.notes ?? cur.notes,
    }));
    props.onChangeMeta?.(patch);
  };
  return { ...merged, updateMeta };
}

function renderSavedSetupsSection(props: CamSetupPanelProps): ReactElement | null {
  if (!props.savedSetups || props.savedSetups.length === 0 || !props.activeSetupId) return null;
  return (
    <CamSavedSetupsBar
      setups={props.savedSetups}
      activeSetupId={props.activeSetupId}
      onSelect={(id) => {
        props.onSelectSavedSetup?.(id);
      }}
      onSave={() => {
        props.onSaveSetup?.();
      }}
      onSaveAs={(name) => {
        props.onSaveSetupAs?.(name);
      }}
      onDuplicate={(id) => {
        props.onDuplicateSetup?.(id);
      }}
      onRename={(id, name) => {
        props.onRenameSetup?.(id, name);
      }}
      onDelete={(id) => {
        props.onDeleteSetup?.(id);
      }}
    />
  );
}

function CamSetupDialogSections(props: {
  readonly panelProps: CamSetupPanelProps;
  readonly meta: ReturnType<typeof useCamSetupPanelMeta>;
  readonly onFlip: (axis: 'off' | 'x' | 'y') => void;
  readonly onOpenSheet: () => void;
}): ReactElement {
  const { panelProps: p, meta } = props;
  return (
    <>
      {renderSavedSetupsSection(p)}
      <SetupV1ExtraControls
        setup={p.setup}
        fixturePreset={meta.fixturePreset}
        flipAxis={meta.flipAxis}
        onChange={p.onChange}
        onChangeFixture={(preset) => {
          meta.updateMeta({ fixturePreset: preset });
        }}
        onChangeFlip={props.onFlip}
      />
      <CamSetupTravelInfoBanner stockPreview={p.stockPreview} machine={p.setup.machine} />
      <CamSetupSmwPlateFields
        fixturePreset={meta.fixturePreset}
        showPlateGrid={meta.showPlateGrid}
        plateGridKind={meta.plateGridKind}
        onChangeShowPlateGrid={(show) => {
          meta.updateMeta({ showPlateGrid: show });
        }}
        onChangePlateGridKind={(kind) => {
          meta.updateMeta({ plateGridKind: kind });
        }}
      />
      <SetupMarginInputs setup={p.setup} onChange={p.onChange} />
      <CamSetupMetaFields
        materialId={meta.materialId}
        clamps={meta.clamps}
        notes={meta.notes}
        onChangeMaterial={(id) => {
          meta.updateMeta({ materialId: id });
        }}
        onChangeClamps={(text) => {
          meta.updateMeta({ clamps: text });
        }}
        onChangeNotes={(text) => {
          meta.updateMeta({ notes: text });
        }}
      />
      <SetupPanelFooter
        stockPreview={p.stockPreview}
        wcsCode={p.setup.wcsCode}
        onOpenSheet={props.onOpenSheet}
        onCancel={p.onCancel}
        onApply={p.onApply}
      />
    </>
  );
}

/** Stock, Machine, Fixtures, Saved Setups, and WCS Setup dialog (`C18`, `cam-mode-01` / `cam-mode-06` / `cam-mode-07` / `cam-saved-setups-01..06`). */
export function CamSetupPanel(props: CamSetupPanelProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onCancel });
  const meta = useCamSetupPanelMeta(props);
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleFlip = (axis: 'off' | 'x' | 'y') => {
    meta.updateMeta({ flipAxis: axis });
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
        className="dlg-card cam-card cam-card--v1"
        data-testid="cam-setup-panel"
        onKeyDown={(e) => {
          handleDialogContainerKeyDown(e, false, props.onApply);
        }}
      >
        <CamSetupDialogSections
          panelProps={props}
          meta={meta}
          onFlip={handleFlip}
          onOpenSheet={() => {
            setSheetOpen(true);
          }}
        />
      </div>
      {sheetOpen ? (
        <CamSetupSheetModal
          projectName={props.projectName ?? 'Project CAM'}
          setup={props.setup}
          stock={props.stockPreview}
          fixturePreset={meta.fixturePreset}
          flipAxis={meta.flipAxis}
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
