import './scanPanels.css';
import type { ReactElement } from 'react';
import type { BasePlaneName } from '@3da/core';
import type { ScanSliceOptions } from '../scanTypes';

export type ScanSlicePanelProps = {
  readonly options: ScanSliceOptions;
  readonly loopCount: number;
  readonly onChangeOptions: (opts: ScanSliceOptions) => void;
  readonly onSendToSketch: () => void;
  readonly onClose: () => void;
};

const PLANES: readonly BasePlaneName[] = ['XY', 'XZ', 'YZ'];

function SliceFields(props: {
  readonly options: ScanSliceOptions;
  readonly loopCount: number;
  readonly onChangeOptions: (opts: ScanSliceOptions) => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Plane</span>
        <div className="scan-panel__seg">
          {PLANES.map((pl) => (
            <button
              key={pl}
              type="button"
              className={`scan-panel__segbtn${props.options.plane === pl ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-slice-plane-${pl}`}
              onClick={() => {
                props.onChangeOptions({ ...props.options, plane: pl });
              }}
            >
              {pl}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Offset (mm)</span>
        <input
          type="number"
          step={1}
          className="scan-panel__input"
          data-testid="scan-slice-offset"
          value={props.options.offsetMm}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v)) props.onChangeOptions({ ...props.options, offsetMm: v });
          }}
        />
      </div>
      <div className="scan-panel__row">
        <span>Contours</span>
        <div className="scan-panel__value" data-testid="scan-slice-loops">
          {props.loopCount} closed {props.loopCount === 1 ? 'loop' : 'loops'}
        </div>
      </div>
    </>
  );
}

export function ScanSlicePanel(props: ScanSlicePanelProps): ReactElement {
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
          if (props.loopCount > 0) props.onSendToSketch();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Section Slice</h3>
        <span className="scan-panel__sub">To Sketch</span>
      </div>
      <SliceFields
        options={props.options}
        loopCount={props.loopCount}
        onChangeOptions={props.onChangeOptions}
      />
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
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-slice-send"
          disabled={props.loopCount === 0}
          onClick={props.onSendToSketch}
        >
          Send to Sketch
        </button>
      </div>
    </section>
  );
}
