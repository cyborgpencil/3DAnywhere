import { useRef, type ReactElement } from 'react';
import type { ImageNode, NodeId, SketchLayer } from '@3da/core';
import {
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
} from '@3da/ui';
import {
  TRACE_MAX_NODES,
  type TraceLayerTarget,
  type TraceParams,
  type TracePresetId,
  type TraceResult,
} from './traceTypes';
import './tracePanel.css';

export type TraceBoundarySource = 'draw' | 'pick';

export type TracePanelProps = {
  readonly subtitle: string;
  readonly images: readonly ImageNode[];
  readonly selectedImageId: NodeId | null;
  readonly layers: readonly SketchLayer[];
  readonly targetLayerId: NodeId;
  readonly boundarySource: TraceBoundarySource;
  readonly boundaryClosed: boolean;
  readonly excludeCount: number;
  readonly drawingExclude: boolean;
  readonly params: TraceParams;
  readonly result: TraceResult | null;
  readonly tracing: boolean;
  readonly allowOverCap: boolean;
  readonly canApply: boolean;
  readonly onSelectImage: (imageId: NodeId) => void;
  readonly onSelectTargetLayer: (layerId: NodeId, putOn: TraceLayerTarget) => void;
  readonly onChangeBoundarySource: (source: TraceBoundarySource) => void;
  readonly onClearBoundary: () => void;
  readonly onToggleDrawExclude: () => void;
  readonly onClearExcludes: () => void;
  readonly onSelectPreset: (preset: Exclude<TracePresetId, 'custom'>) => void;
  readonly onUpdateParams: (patch: Partial<TraceParams>) => void;
  readonly onConfirmOverCap: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const PRESET_OPTIONS: readonly { readonly id: TracePresetId; readonly label: string }[] = [
  { id: 'logo', label: 'Logo' },
  { id: 'line-art', label: 'Line art' },
  { id: 'part-photo', label: 'Part photo' },
  { id: 'drawing', label: 'Drawing' },
  { id: 'custom', label: 'Custom' },
];

const MODE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'outline', label: 'Outline', testId: 'trace-mode-outline' },
  { value: 'centerline', label: 'Centerline', testId: 'trace-mode-centerline' },
  { value: 'edge', label: 'Edge', testId: 'trace-mode-edge' },
];

const FIT_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'free-curves', label: 'Free curves', testId: 'trace-fit-curves' },
  { value: 'lines-arcs', label: 'Lines + arcs', testId: 'trace-fit-lines' },
];

type SliderSpec = {
  readonly fieldKey: string;
  readonly label: string;
  readonly valueText: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly disabled?: boolean | undefined;
  readonly onChange: (val: number) => void;
};

function TraceSliderCell(props: SliderSpec): ReactElement {
  return (
    <label
      className={`trace-panel__cell${props.disabled ? ' trace-panel__cell--dim' : ''}`}
      data-testid={`trace-slider-${props.fieldKey}`}
    >
      <span className="trace-panel__cell-hd">
        <span>{props.label}</span>
        <b>{props.valueText}</b>
      </span>
      <input
        type="range"
        className="trace-panel__slider"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        aria-label={props.label}
        data-testid={`trace-input-${props.fieldKey}`}
        onChange={(e) => {
          props.onChange(Number(e.target.value));
        }}
      />
    </label>
  );
}

function TraceSourceSelectRows(props: TracePanelProps): ReactElement {
  const selectedImg = props.images.find((img) => img.id === props.selectedImageId) ?? null;
  const unscaled = selectedImg !== null && selectedImg.mmPerPixel === null;
  const layerValue = props.params.putOn === 'new' ? '__new__' : props.targetLayerId;

  return (
    <>
      <div className="trace-panel__two">
        <div className="trace-panel__row">
          <span className="trace-panel__label">Image</span>
          <select
            className="trace-panel__select"
            aria-label="Image"
            data-testid="trace-image-select"
            value={props.selectedImageId ?? ''}
            onChange={(e) => {
              props.onSelectImage(e.target.value);
            }}
          >
            {props.images.length === 0 ? (
              <option value="">No images</option>
            ) : (
              props.images.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.fileName}
                </option>
              ))
            )}
          </select>
        </div>
        <div className="trace-panel__row">
          <span className="trace-panel__label">Put on</span>
          <select
            className="trace-panel__select"
            aria-label="Put on layer"
            data-testid="trace-layer-select"
            value={layerValue}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__new__') props.onSelectTargetLayer(props.targetLayerId, 'new');
              else props.onSelectTargetLayer(val, 'same');
            }}
          >
            {props.layers.map((layer) => (
              <option key={layer.id} value={layer.id}>
                {layer.name}
              </option>
            ))}
            <option value="__new__">New layer (Traced)</option>
          </select>
        </div>
      </div>
      {unscaled ? (
        <div className="trace-panel__hint" data-testid="trace-unscaled-hint">
          Image is unscaled (using 96 dpi). Set scale in Outliner › Images for exact mm.
        </div>
      ) : null}
    </>
  );
}

function TraceBoundaryRow(props: TracePanelProps): ReactElement {
  return (
    <div className="trace-panel__two">
      <div className="trace-panel__row">
        <span className="trace-panel__label">Boundary</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`trace-panel__btn${props.boundarySource === 'draw' ? ' trace-panel__btn--active' : ''}`}
            data-testid="trace-boundary-draw"
            data-tooltip="Draw boundary polygon on canvas"
            onClick={() => {
              props.onChangeBoundarySource('draw');
            }}
          >
            Draw
          </button>
          <button
            type="button"
            className={`trace-panel__btn${props.boundarySource === 'pick' ? ' trace-panel__btn--active' : ''}`}
            data-testid="trace-boundary-pick"
            data-tooltip="Click a closed sketch region as boundary"
            onClick={() => {
              props.onChangeBoundarySource('pick');
            }}
          >
            Pick
          </button>
          {props.boundaryClosed ? (
            <button
              type="button"
              className="trace-panel__btn"
              data-testid="trace-boundary-clear"
              data-tooltip="Clear boundary"
              onClick={props.onClearBoundary}
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>
      <div className="trace-panel__row">
        <span className="trace-panel__label">Exclude areas</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`trace-panel__btn${props.drawingExclude ? ' trace-panel__btn--active' : ''}`}
            data-testid="trace-exclude-add"
            disabled={!props.boundaryClosed}
            data-tooltip="Draw an exclude area inside the boundary"
            onClick={props.onToggleDrawExclude}
          >
            {props.drawingExclude
              ? 'Drawing…'
              : `${String(props.excludeCount)} ${props.excludeCount === 1 ? 'area' : 'areas'}`}
          </button>
          {props.excludeCount > 0 ? (
            <button
              type="button"
              className="trace-panel__btn"
              data-testid="trace-exclude-clear"
              data-tooltip="Clear exclude areas"
              onClick={props.onClearExcludes}
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function buildSliderSpecs(
  params: TraceParams,
  onUpdateParams: (patch: Partial<TraceParams>) => void,
): readonly SliderSpec[] {
  return [
    {
      fieldKey: 'threshold',
      label: 'Threshold',
      valueText: `${String(params.thresholdPct)} %`,
      min: 5,
      max: 95,
      step: 1,
      value: params.thresholdPct,
      onChange: (thresholdPct) => {
        onUpdateParams({ thresholdPct });
      },
    },
    {
      fieldKey: 'blur',
      label: 'Blur',
      valueText: `${params.blurPx.toFixed(1)} px`,
      min: 0,
      max: 8,
      step: 0.5,
      value: params.blurPx,
      disabled: params.mode !== 'edge',
      onChange: (blurPx) => {
        onUpdateParams({ blurPx });
      },
    },
    {
      fieldKey: 'specks',
      label: 'Ignore specks',
      valueText: `${String(params.ignoreSpecksPx)} px`,
      min: 0,
      max: 100,
      step: 1,
      value: params.ignoreSpecksPx,
      onChange: (ignoreSpecksPx) => {
        onUpdateParams({ ignoreSpecksPx });
      },
    },
    {
      fieldKey: 'smoothing',
      label: 'Smoothing',
      valueText: `${String(params.smoothingPct)} %`,
      min: 0,
      max: 100,
      step: 5,
      value: params.smoothingPct,
      onChange: (smoothingPct) => {
        onUpdateParams({ smoothingPct });
      },
    },
    {
      fieldKey: 'corner',
      label: 'Corner angle',
      valueText: `${String(params.cornerAngleDeg)}°`,
      min: 10,
      max: 150,
      step: 5,
      value: params.cornerAngleDeg,
      onChange: (cornerAngleDeg) => {
        onUpdateParams({ cornerAngleDeg });
      },
    },
    {
      fieldKey: 'simplify',
      label: 'Simplify',
      valueText: `${params.simplifyMm.toFixed(2)} mm`,
      min: 0.02,
      max: 1.0,
      step: 0.02,
      value: params.simplifyMm,
      onChange: (simplifyMm) => {
        onUpdateParams({ simplifyMm });
      },
    },
  ];
}

function TraceSlidersGrid(props: TracePanelProps): ReactElement {
  const specs = buildSliderSpecs(props.params, props.onUpdateParams);
  return (
    <div className="trace-panel__sliders">
      {specs.map((spec) => (
        <TraceSliderCell
          key={spec.fieldKey}
          {...spec}
          disabled={!props.boundaryClosed || Boolean(spec.disabled)}
        />
      ))}
    </div>
  );
}

function TraceChecksRow(props: {
  readonly params: TraceParams;
  readonly boundaryClosed: boolean;
  readonly onUpdateParams: (patch: Partial<TraceParams>) => void;
}): ReactElement {
  const { params, boundaryClosed, onUpdateParams } = props;
  return (
    <div className="trace-panel__checks">
      <label className="trace-panel__check">
        <input
          type="checkbox"
          checked={params.invert}
          disabled={!boundaryClosed}
          data-testid="trace-check-invert"
          onChange={(e) => {
            onUpdateParams({ invert: e.target.checked });
          }}
        />
        Invert
      </label>
      <label className="trace-panel__check">
        <input
          type="checkbox"
          checked={params.autoStraighten}
          disabled={!boundaryClosed}
          data-testid="trace-check-straighten"
          onChange={(e) => {
            onUpdateParams({ autoStraighten: e.target.checked });
          }}
        />
        Auto straighten
      </label>
      <label className="trace-panel__check">
        <input
          type="checkbox"
          checked={params.skipText}
          disabled={!boundaryClosed}
          data-testid="trace-check-skiptext"
          onChange={(e) => {
            onUpdateParams({ skipText: e.target.checked });
          }}
        />
        Skip text
      </label>
    </div>
  );
}

function TraceTuningSection(props: TracePanelProps): ReactElement {
  const { params, boundaryClosed, onUpdateParams } = props;
  return (
    <div className={boundaryClosed ? '' : 'trace-panel__body--dim'}>
      <div className="trace-panel__sec">Preset</div>
      <div className="trace-panel__chips" role="group" aria-label="Preset">
        {PRESET_OPTIONS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`trace-panel__chip${params.preset === p.id ? ' trace-panel__chip--sel' : ''}`}
            disabled={!boundaryClosed || p.id === 'custom'}
            data-testid={`trace-preset-${p.id}`}
            aria-pressed={params.preset === p.id}
            onClick={() => {
              if (p.id !== 'custom') props.onSelectPreset(p.id);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <DialogSegmentedRow
        label="Mode"
        testId="trace-mode-row"
        options={MODE_OPTIONS}
        selectedValue={params.mode}
        onSelect={(val) => {
          if (boundaryClosed && (val === 'outline' || val === 'centerline' || val === 'edge')) {
            onUpdateParams({ mode: val });
          }
        }}
      />
      <TraceSlidersGrid {...props} />
      <DialogSegmentedRow
        label="Fit to"
        testId="trace-fit-row"
        options={FIT_OPTIONS}
        selectedValue={params.fitTo}
        onSelect={(val) => {
          if (boundaryClosed && (val === 'free-curves' || val === 'lines-arcs')) {
            onUpdateParams({ fitTo: val });
          }
        }}
      />
      <TraceChecksRow
        params={params}
        boundaryClosed={boundaryClosed}
        onUpdateParams={onUpdateParams}
      />
    </div>
  );
}

/** Floating Trace image panel (`design/trace/README.md`, `svg-mode-04-trace.html`). */
export function TracePanel(props: TracePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, { trapFocus: false });
  const overCap = Boolean(props.result?.exceedsMaxNodes && !props.allowOverCap);
  const applyDisabled = !props.canApply || overCap || props.tracing;

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Trace image"
      className="trace-panel"
      data-testid="trace-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="trace-panel__hd">
        <h2 className="trace-panel__title">Trace image</h2>
        <span className="trace-panel__sub" data-testid="trace-subtitle">
          {props.subtitle}
        </span>
      </div>
      <TraceSourceSelectRows {...props} />
      <TraceBoundaryRow {...props} />
      <TraceTuningSection {...props} />
      {overCap && props.result ? (
        <div className="trace-panel__hint" role="alert" data-testid="trace-cap-warning">
          Large trace ({String(props.result.nodeCount)} &gt; {String(TRACE_MAX_NODES)} nodes).{' '}
          <button
            type="button"
            className="trace-panel__btn"
            data-testid="trace-confirm-overcap"
            onClick={props.onConfirmOverCap}
          >
            Allow anyway
          </button>
        </div>
      ) : null}
      <div className="trace-panel__actions">
        <button
          type="button"
          className="trace-panel__cancel"
          data-testid="trace-cancel"
          data-tooltip="Cancel (Esc)"
          onClick={props.onCancel}
        >
          ✗ Cancel
        </button>
        <button
          type="button"
          className="trace-panel__apply"
          data-testid="trace-apply"
          disabled={applyDisabled}
          title={
            !props.boundaryClosed
              ? 'Draw or pick a closed boundary first'
              : overCap
                ? 'Confirm large trace or raise Simplify'
                : 'Add traced geometry (Enter)'
          }
          onClick={props.onApply}
        >
          ✓ Trace
        </button>
      </div>
    </section>
  );
}
