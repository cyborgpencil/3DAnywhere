import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanNode, ScanTransform, Vec3 } from '@3da/core';
import type { Datum321Result, DatumAxisName } from '../scanAlignment';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';
import { ScanSymmetrySection, type ScanSymmetrySectionProps } from './ScanSymmetrySection';

export type ScanAlignTab = 'manual' | 'datum' | 'symmetry';
export type ScanDatumPickTarget = 'primary' | 'secondary' | 'tertiary' | null;

export type ScanAlignPanelProps = {
  readonly scan: ScanNode;
  readonly tab: ScanAlignTab;
  readonly manualTransform: ScanTransform;
  readonly primaryPts: readonly Vec3[];
  readonly primaryAxis: DatumAxisName;
  readonly primaryFlip: boolean;
  readonly primaryOffsetMm: number;
  readonly secondaryPts: readonly Vec3[];
  readonly secondaryAxis: DatumAxisName;
  readonly secondaryFlip: boolean;
  readonly secondaryOffsetMm: number;
  readonly tertiaryPt: Vec3 | null;
  readonly pickTarget: ScanDatumPickTarget;
  readonly datumPreview: Datum321Result | null;
  readonly datumError: string | null;
  readonly onChangeTab: (tab: ScanAlignTab) => void;
  readonly onChangeManualTransform: (t: ScanTransform) => void;
  readonly onApplyManualTransform: () => void;
  readonly onPcaAutoOrient: () => void;
  readonly onAlignToView: () => void;
  readonly onResetTransform: () => void;
  readonly onChangePickTarget: (target: ScanDatumPickTarget) => void;
  readonly onChangePrimaryAxis: (axis: DatumAxisName) => void;
  readonly onTogglePrimaryFlip: () => void;
  readonly onChangePrimaryOffset: (offsetMm: number) => void;
  readonly onFitPrimaryFromScan: () => void;
  readonly onClearPrimary: () => void;
  readonly onChangeSecondaryAxis: (axis: DatumAxisName) => void;
  readonly onToggleSecondaryFlip: () => void;
  readonly onChangeSecondaryOffset: (offsetMm: number) => void;
  readonly onClearSecondary: () => void;
  readonly onUseCentroidOrigin: () => void;
  readonly onClearTertiary: () => void;
  readonly onCreateDatumPlane: () => void;
  readonly onApplyDatum321: () => void;
  readonly symmetryProps?: ScanSymmetrySectionProps | undefined;
  readonly onClose: () => void;
};

const AXES: readonly DatumAxisName[] = ['X', 'Y', 'Z'];

function AxisFieldRow(props: {
  readonly label: string;
  readonly testPrefix: string;
  readonly value: Vec3;
  readonly step: number;
  readonly onChange: (next: Vec3) => void;
}): ReactElement {
  return (
    <div className="scan-align__xyz">
      <span className="scan-align__xyz-lbl">{props.label}</span>
      {(['x', 'y', 'z'] as const).map((k) => (
        <label key={k} className="scan-align__axis-field">
          <span>{k.toUpperCase()}</span>
          <ScanDraftNumberInput
            testId={`${props.testPrefix}-${k}`}
            ariaLabel={`${props.label} ${k.toUpperCase()}`}
            className="scan-panel__input scan-align__input-sm"
            value={Number(props.value[k].toFixed(2))}
            min={-5000}
            max={5000}
            step={props.step}
            onCommit={(v) => {
              props.onChange({ ...props.value, [k]: v });
            }}
          />
        </label>
      ))}
    </div>
  );
}

function ManualAlignBody(props: ScanAlignPanelProps): ReactElement {
  const locked = props.scan.locked;
  return (
    <>
      <AxisFieldRow
        label="Pos (mm)"
        testPrefix="scan-align-pos"
        value={props.manualTransform.positionMm}
        step={1}
        onChange={(positionMm) => {
          props.onChangeManualTransform({ ...props.manualTransform, positionMm });
        }}
      />
      <AxisFieldRow
        label="Rot (deg)"
        testPrefix="scan-align-rot"
        value={props.manualTransform.rotationDeg}
        step={5}
        onChange={(rotationDeg) => {
          props.onChangeManualTransform({ ...props.manualTransform, rotationDeg });
        }}
      />
      <div className="scan-panel__actions scan-align__quick">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-align-pca"
          disabled={locked}
          title={locked ? 'Unlock scan to auto-orient' : 'Align principal axes to world XYZ'}
          onClick={props.onPcaAutoOrient}
        >
          PCA Orient
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-align-view"
          disabled={locked}
          title={locked ? 'Unlock scan to align' : 'Orient front to current camera view'}
          onClick={props.onAlignToView}
        >
          To View
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-align-reset"
          disabled={locked}
          title="Reset transform to identity"
          onClick={props.onResetTransform}
        >
          Reset
        </button>
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-align-cancel"
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-align-apply-manual"
          disabled={locked}
          onClick={props.onApplyManualTransform}
        >
          Apply Transform
        </button>
      </div>
    </>
  );
}

function DofStrip(props: { readonly preview: Datum321Result | null }): ReactElement {
  const locked = props.preview?.lockedDof ?? {
    tx: false,
    ty: false,
    tz: false,
    rx: false,
    ry: false,
    rz: false,
  };
  const free = props.preview?.freeDofCount ?? 6;
  const chips: readonly (readonly [string, boolean])[] = [
    ['Tx', locked.tx],
    ['Ty', locked.ty],
    ['Tz', locked.tz],
    ['Rx', locked.rx],
    ['Ry', locked.ry],
    ['Rz', locked.rz],
  ];
  return (
    <div className="scan-align__dof">
      <div className="scan-align__dof-chips" data-testid="scan-datum-dof-chips">
        {chips.map(([lbl, on]) => (
          <span
            key={lbl}
            className={`scan-align__dof-chip${on ? ' scan-align__dof-chip--on' : ''}`}
          >
            {lbl}
          </span>
        ))}
      </div>
      <div className="scan-panel__badge" data-testid="scan-datum-free-dof">
        {free === 0 ? '0 free DOF — Fully constrained' : `${String(free)} free DOF remaining`}
      </div>
    </div>
  );
}

function DatumStepPrimary(props: ScanAlignPanelProps): ReactElement {
  const active = props.pickTarget === 'primary';
  return (
    <div className="scan-align__step">
      <div className="scan-align__step-hd">
        <strong>1. Primary Plane (3 DOF)</strong>
        <span data-testid="scan-datum-primary-count">{props.primaryPts.length}/3 pts</span>
      </div>
      <div className="scan-panel__row">
        <span>Axis</span>
        <div className="scan-panel__seg">
          {AXES.map((a) => (
            <button
              key={a}
              type="button"
              className={`scan-panel__segbtn${props.primaryAxis === a ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-datum-primary-axis-${a}`}
              onClick={() => {
                props.onChangePrimaryAxis(a);
              }}
            >
              {a}
            </button>
          ))}
          <button
            type="button"
            className={`scan-panel__segbtn${props.primaryFlip ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-datum-primary-flip"
            onClick={props.onTogglePrimaryFlip}
          >
            {props.primaryFlip ? '-' : '+'}
          </button>
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Offset (mm)</span>
        <ScanDraftNumberInput
          testId="scan-datum-primary-offset"
          ariaLabel="Primary plane offset in mm"
          value={props.primaryOffsetMm}
          min={-5000}
          max={5000}
          step={0.5}
          onCommit={props.onChangePrimaryOffset}
        />
      </div>
      <div className="scan-align__step-btns">
        <button
          type="button"
          className={`scan-layer__chip${active ? ' scan-layer__chip--on' : ''}`}
          data-testid="scan-datum-pick-primary"
          onClick={() => {
            props.onChangePickTarget(active ? null : 'primary');
          }}
        >
          {active ? 'Picking…' : 'Pick 3'}
        </button>
        <button
          type="button"
          className="scan-layer__chip"
          data-testid="scan-datum-fit-primary"
          onClick={props.onFitPrimaryFromScan}
        >
          Fit Scan
        </button>
        <button
          type="button"
          className="scan-layer__chip"
          data-testid="scan-datum-clear-primary"
          onClick={props.onClearPrimary}
        >
          Clear
        </button>
      </div>
    </div>
  );
}

function DatumStepSecondary(props: ScanAlignPanelProps): ReactElement {
  const active = props.pickTarget === 'secondary';
  return (
    <div className="scan-align__step">
      <div className="scan-align__step-hd">
        <strong>2. Secondary Axis (2 DOF)</strong>
        <span data-testid="scan-datum-secondary-count">{props.secondaryPts.length}/2 pts</span>
      </div>
      <div className="scan-panel__row">
        <span>Axis</span>
        <div className="scan-panel__seg">
          {AXES.map((a) => (
            <button
              key={a}
              type="button"
              disabled={a === props.primaryAxis}
              className={`scan-panel__segbtn${props.secondaryAxis === a ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-datum-secondary-axis-${a}`}
              onClick={() => {
                props.onChangeSecondaryAxis(a);
              }}
            >
              {a}
            </button>
          ))}
          <button
            type="button"
            className={`scan-panel__segbtn${props.secondaryFlip ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-datum-secondary-flip"
            onClick={props.onToggleSecondaryFlip}
          >
            {props.secondaryFlip ? '-' : '+'}
          </button>
        </div>
      </div>
      <div className="scan-align__step-btns">
        <button
          type="button"
          className={`scan-layer__chip${active ? ' scan-layer__chip--on' : ''}`}
          data-testid="scan-datum-pick-secondary"
          onClick={() => {
            props.onChangePickTarget(active ? null : 'secondary');
          }}
        >
          {active ? 'Picking…' : 'Pick 2'}
        </button>
        <ScanDraftNumberInput
          testId="scan-datum-secondary-offset"
          ariaLabel="Secondary axis offset mm"
          className="scan-panel__input scan-align__input-sm"
          value={props.secondaryOffsetMm}
          min={-5000}
          max={5000}
          step={0.5}
          onCommit={props.onChangeSecondaryOffset}
        />
        <button
          type="button"
          className="scan-layer__chip"
          data-testid="scan-datum-clear-secondary"
          onClick={props.onClearSecondary}
        >
          Clear
        </button>
      </div>
    </div>
  );
}

function DatumAlignBody(props: ScanAlignPanelProps): ReactElement {
  const locked = props.scan.locked;
  const pickOrigin = props.pickTarget === 'tertiary';
  return (
    <>
      <DofStrip preview={props.datumPreview} />
      <DatumStepPrimary {...props} />
      <DatumStepSecondary {...props} />
      <div className="scan-align__step">
        <div className="scan-align__step-hd">
          <strong>3. Tertiary Origin (1 DOF)</strong>
          <span data-testid="scan-datum-tertiary-count">{props.tertiaryPt ? '1/1' : '0/1'} pt</span>
        </div>
        <div className="scan-align__step-btns">
          <button
            type="button"
            className={`scan-layer__chip${pickOrigin ? ' scan-layer__chip--on' : ''}`}
            data-testid="scan-datum-pick-tertiary"
            onClick={() => {
              props.onChangePickTarget(pickOrigin ? null : 'tertiary');
            }}
          >
            {pickOrigin ? 'Picking…' : 'Pick 1'}
          </button>
          <button
            type="button"
            className="scan-layer__chip"
            data-testid="scan-datum-use-centroid"
            onClick={props.onUseCentroidOrigin}
          >
            Centroid
          </button>
          <button
            type="button"
            className="scan-layer__chip"
            data-testid="scan-datum-clear-tertiary"
            onClick={props.onClearTertiary}
          >
            Clear
          </button>
        </div>
      </div>
      {props.datumError ? (
        <div className="scan-panel__error" data-testid="scan-datum-error">
          {props.datumError}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-datum-create-plane"
          disabled={!props.datumPreview}
          onClick={props.onCreateDatumPlane}
        >
          Datum Plane
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-datum-apply"
          disabled={locked || !props.datumPreview}
          onClick={props.onApplyDatum321}
        >
          Apply 3-2-1
        </button>
      </div>
    </>
  );
}

/** Scan Mode Align & 3-2-1 Datum Alignment panel (manual transforms, PCA, plane-axis-origin). */
export function ScanAlignPanel(props: ScanAlignPanelProps): ReactElement {
  return (
    <section
      className="scan-panel"
      data-testid="scan-align-panel"
      aria-label="Scan Align and Datum"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Align &amp; Datum</h3>
        <span className="scan-panel__sub">{props.scan.name}</span>
      </div>
      <div className="scan-panel__row">
        <span>Mode</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className={`scan-panel__segbtn${props.tab === 'manual' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-align-tab-manual"
            onClick={() => {
              props.onChangeTab('manual');
            }}
          >
            Manual
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${props.tab === 'datum' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-align-tab-datum"
            onClick={() => {
              props.onChangeTab('datum');
            }}
          >
            3-2-1
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${props.tab === 'symmetry' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-align-tab-symmetry"
            onClick={() => {
              props.onChangeTab('symmetry');
            }}
          >
            Sym
          </button>
        </div>
      </div>
      {props.scan.locked && props.tab !== 'symmetry' ? (
        <div className="scan-panel__error" data-testid="scan-align-locked-warn">
          Scan is locked. Unlock it in Layers before transforming.
        </div>
      ) : null}
      {props.tab === 'manual' ? (
        <ManualAlignBody {...props} />
      ) : props.tab === 'symmetry' && props.symmetryProps ? (
        <ScanSymmetrySection {...props.symmetryProps} />
      ) : (
        <DatumAlignBody {...props} />
      )}
    </section>
  );
}
