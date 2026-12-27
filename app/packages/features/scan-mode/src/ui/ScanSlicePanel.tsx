import './scanPanels.css';
import type { ReactElement } from 'react';
import type { BasePlaneName, PlaneNode, ScanSelectionSet } from '@3da/core';
import type { ScanSliceOptions } from '../scanTypes';

export type ScanSlicePanelProps = {
  readonly options: ScanSliceOptions;
  readonly loopCount: number;
  readonly openChainCount?: number | undefined;
  readonly minOffsetMm?: number | undefined;
  readonly maxOffsetMm?: number | undefined;
  readonly datumPlanes?: readonly PlaneNode[] | undefined;
  readonly selectionSets?: readonly ScanSelectionSet[] | undefined;
  readonly pickingNormal?: boolean | undefined;
  readonly linkedSketchName?: string | null | undefined;
  readonly onChangeOptions: (opts: ScanSliceOptions) => void;
  readonly onTogglePickNormal?: (() => void) | undefined;
  readonly onSendToSketch: () => void;
  readonly onUpdateLinkedSketch?: (() => void) | undefined;
  readonly onClose: () => void;
};

const PLANES: readonly BasePlaneName[] = ['XY', 'XZ', 'YZ'];

function PlaneSourceRow(props: ScanSlicePanelProps): ReactElement {
  const mode = props.options.sourceMode ?? 'world';
  return (
    <div className="scan-panel__row">
      <span>Plane</span>
      <div className="scan-panel__seg">
        {PLANES.map((pl) => (
          <button
            key={pl}
            type="button"
            className={`scan-panel__segbtn${mode === 'world' && props.options.plane === pl ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-slice-plane-${pl}`}
            onClick={() => {
              props.onChangeOptions({
                ...props.options,
                sourceMode: 'world',
                datumPlaneId: null,
                plane: pl,
              });
            }}
          >
            {pl}
          </button>
        ))}
        {props.datumPlanes && props.datumPlanes.length > 0 ? (
          <button
            type="button"
            className={`scan-panel__segbtn${mode === 'datum-plane' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-slice-plane-datum"
            onClick={() => {
              const first = props.datumPlanes?.[0];
              if (!first) return;
              props.onChangeOptions({
                ...props.options,
                sourceMode: 'datum-plane',
                datumPlaneId: first.id,
                customOriginMm: first.originMm,
                customNormal: first.normal,
                customXAxis: first.xAxis,
                offsetMm: 0,
              });
            }}
          >
            Datum
          </button>
        ) : null}
        {props.onTogglePickNormal ? (
          <button
            type="button"
            className={`scan-panel__segbtn${mode === 'picked-normal' || props.pickingNormal ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-slice-plane-picked"
            onClick={props.onTogglePickNormal}
          >
            2-Pt
          </button>
        ) : null}
      </div>
    </div>
  );
}

function SliceOffsetControls(props: ScanSlicePanelProps): ReactElement {
  const minOff = props.minOffsetMm ?? -100;
  const maxOff = props.maxOffsetMm ?? 100;
  return (
    <>
      <div className="scan-panel__row">
        <span>Offset (mm)</span>
        <input
          type="number"
          step={0.5}
          className="scan-panel__input"
          data-testid="scan-slice-offset"
          value={Number(props.options.offsetMm.toFixed(2))}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v)) props.onChangeOptions({ ...props.options, offsetMm: v });
          }}
        />
      </div>
      <div className="scan-slice__slider-row">
        <input
          type="range"
          min={minOff}
          max={maxOff}
          step={0.5}
          aria-label="Section slice offset slider"
          data-testid="scan-slice-slider"
          value={Math.max(minOff, Math.min(maxOff, props.options.offsetMm))}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v)) props.onChangeOptions({ ...props.options, offsetMm: v });
          }}
        />
      </div>
    </>
  );
}

function SliceFiltersRow(props: ScanSlicePanelProps): ReactElement {
  const openCount = props.openChainCount ?? 0;
  return (
    <>
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          data-testid="scan-slice-all-visible"
          checked={Boolean(props.options.includeAllVisibleScans)}
          onChange={(e) => {
            props.onChangeOptions({
              ...props.options,
              includeAllVisibleScans: e.target.checked,
            });
          }}
        />
        <span>All visible scans</span>
      </label>
      {props.selectionSets && props.selectionSets.length > 0 ? (
        <div className="scan-panel__row">
          <span>Region</span>
          <select
            className="scan-panel__select"
            data-testid="scan-slice-region-select"
            value={props.options.selectionSetId ?? ''}
            onChange={(e) => {
              props.onChangeOptions({ ...props.options, selectionSetId: e.target.value || null });
            }}
          >
            <option value="">Entire scan</option>
            {props.selectionSets.map((sel) => (
              <option key={sel.id} value={sel.id}>
                {sel.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="scan-panel__row">
        <span>Contours</span>
        <div className="scan-panel__value" data-testid="scan-slice-loops">
          {props.loopCount} closed {props.loopCount === 1 ? 'loop' : 'loops'}
          {openCount > 0 ? ` · ${String(openCount)} open` : ''}
        </div>
      </div>
      {props.linkedSketchName ? (
        <div className="scan-panel__badge" data-testid="scan-slice-linked-badge">
          {`Linked: ${props.linkedSketchName}`}
        </div>
      ) : null}
    </>
  );
}

function DatumSelectRow(props: ScanSlicePanelProps): ReactElement | null {
  if (props.options.sourceMode !== 'datum-plane' || !props.datumPlanes?.length) return null;
  return (
    <div className="scan-panel__row">
      <span>Datum</span>
      <select
        className="scan-panel__select"
        data-testid="scan-slice-datum-select"
        value={props.options.datumPlaneId ?? ''}
        onChange={(e) => {
          const pl = props.datumPlanes?.find((p) => p.id === e.target.value);
          if (!pl) return;
          props.onChangeOptions({
            ...props.options,
            sourceMode: 'datum-plane',
            datumPlaneId: pl.id,
            customOriginMm: pl.originMm,
            customNormal: pl.normal,
            customXAxis: pl.xAxis,
            offsetMm: 0,
          });
        }}
      >
        {props.datumPlanes.map((pl) => (
          <option key={pl.id} value={pl.id}>
            {pl.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Interactive cross-section slice panel supporting world/datum/2-pt planes and linked sketches. */
export function ScanSlicePanel(props: ScanSlicePanelProps): ReactElement {
  const hasContours = props.loopCount + (props.openChainCount ?? 0) > 0;
  return (
    <section
      className="scan-panel"
      data-testid="scan-slice-panel"
      aria-label="Section Slice"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          if (hasContours) props.onSendToSketch();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Section Slice</h3>
        <span className="scan-panel__sub">To Sketch</span>
      </div>
      <PlaneSourceRow {...props} />
      <DatumSelectRow {...props} />
      <SliceOffsetControls {...props} />
      <SliceFiltersRow {...props} />
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-slice-flip"
          onClick={() => {
            props.onChangeOptions({ ...props.options, flip: !props.options.flip });
          }}
        >
          Flip
        </button>
        {props.linkedSketchName && props.onUpdateLinkedSketch ? (
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-slice-update-linked"
            disabled={!hasContours}
            onClick={props.onUpdateLinkedSketch}
          >
            Update Sketch
          </button>
        ) : null}
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-slice-send"
          disabled={!hasContours}
          onClick={props.onSendToSketch}
        >
          Send to Sketch
        </button>
      </div>
    </section>
  );
}
