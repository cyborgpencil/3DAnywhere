import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanBoundsMm, ScanCropBoxMm, ScanNode } from '@3da/core';

export type ScanCropCleanPanelProps = {
  readonly mode: 'crop' | 'clean';
  readonly scan: ScanNode;
  readonly cropBox: ScanCropBoxMm;
  readonly sigma: number;
  readonly busy: boolean;
  readonly onChangeMode: (mode: 'crop' | 'clean') => void;
  readonly onChangeCropBox: (box: ScanCropBoxMm) => void;
  readonly onChangeSigma: (sigma: number) => void;
  readonly onResetBox: () => void;
  readonly onApplyCrop: () => void;
  readonly onApplyClean: () => void;
  readonly onClose: () => void;
};

function clampPadBox(bounds: ScanBoundsMm, insetFrac: number): ScanCropBoxMm {
  const dx = (bounds.maxX - bounds.minX) * insetFrac;
  const dy = (bounds.maxY - bounds.minY) * insetFrac;
  const dz = (bounds.maxZ - bounds.minZ) * insetFrac;
  return {
    minX: bounds.minX + dx,
    minY: bounds.minY + dy,
    minZ: bounds.minZ + dz,
    maxX: bounds.maxX - dx,
    maxY: bounds.maxY - dy,
    maxZ: bounds.maxZ - dz,
  };
}

function CropModeBody(props: {
  readonly scan: ScanNode;
  readonly cropBox: ScanCropBoxMm;
  readonly busy: boolean;
  readonly onChangeCropBox: (box: ScanCropBoxMm) => void;
  readonly onResetBox: () => void;
  readonly onApplyCrop: () => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Max X (mm)</span>
        <input
          type="number"
          className="scan-panel__input"
          data-testid="scan-crop-maxx"
          value={Number(props.cropBox.maxX.toFixed(1))}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v)) props.onChangeCropBox({ ...props.cropBox, maxX: v });
          }}
        />
      </div>
      <div className="scan-panel__row">
        <span>Min X (mm)</span>
        <input
          type="number"
          className="scan-panel__input"
          data-testid="scan-crop-minx"
          value={Number(props.cropBox.minX.toFixed(1))}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v)) props.onChangeCropBox({ ...props.cropBox, minX: v });
          }}
        />
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-crop-tighten"
          onClick={() => {
            props.onChangeCropBox(clampPadBox(props.scan.boundsMm, 0.2));
          }}
        >
          Trim 20%
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-crop-reset"
          onClick={props.onResetBox}
        >
          Reset
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-crop-apply"
          disabled={props.busy}
          onClick={props.onApplyCrop}
        >
          Apply Crop
        </button>
      </div>
    </>
  );
}

function CleanModeBody(props: {
  readonly sigma: number;
  readonly busy: boolean;
  readonly onChangeSigma: (sigma: number) => void;
  readonly onApplyClean: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Sigma</span>
        <input
          type="number"
          step={0.2}
          min={0.5}
          max={6}
          className="scan-panel__input"
          data-testid="scan-clean-sigma"
          value={props.sigma}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v > 0) props.onChangeSigma(v);
          }}
        />
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-clean-cancel"
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-clean-apply"
          disabled={props.busy}
          onClick={props.onApplyClean}
        >
          Clean Outliers
        </button>
      </div>
    </>
  );
}

export function ScanCropCleanPanel(props: ScanCropCleanPanelProps): ReactElement {
  const apply = props.mode === 'crop' ? props.onApplyCrop : props.onApplyClean;
  return (
    <section
      className="scan-panel"
      data-testid="scan-crop-clean-panel"
      aria-label="Crop and Clean"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          apply();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Crop &amp; Clean</h3>
        <span className="scan-panel__sub">Worker</span>
      </div>
      <div className="scan-panel__row">
        <span>Action</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className={`scan-panel__segbtn${props.mode === 'crop' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-mode-crop"
            onClick={() => {
              props.onChangeMode('crop');
            }}
          >
            Crop Box
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${props.mode === 'clean' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-mode-clean"
            onClick={() => {
              props.onChangeMode('clean');
            }}
          >
            Outliers
          </button>
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Points</span>
        <div className="scan-panel__value" data-testid="scan-crop-points">
          {props.scan.pointCount.toLocaleString('en-US')} pts
        </div>
      </div>
      {props.mode === 'crop' ? (
        <CropModeBody
          scan={props.scan}
          cropBox={props.cropBox}
          busy={props.busy}
          onChangeCropBox={props.onChangeCropBox}
          onResetBox={props.onResetBox}
          onApplyCrop={props.onApplyCrop}
        />
      ) : (
        <CleanModeBody
          sigma={props.sigma}
          busy={props.busy}
          onChangeSigma={props.onChangeSigma}
          onApplyClean={props.onApplyClean}
          onClose={props.onClose}
        />
      )}
    </section>
  );
}
