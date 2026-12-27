import './scanPanels.css';
import type { ReactElement } from 'react';
import type { BasePlaneName, ScanBoundsMm, ScanCropBoxMm, ScanNode } from '@3da/core';
import type { ScanPlaneClipState } from '../scanCleanupTypes';

export type ScanCropCleanPanelProps = {
  readonly mode: 'crop' | 'clean';
  readonly scan: ScanNode;
  readonly cropBox: ScanCropBoxMm;
  readonly sigma: number;
  readonly clipState?: ScanPlaneClipState | undefined;
  readonly fragMaxTris?: number | undefined;
  readonly fragPreviewCount?: number | null | undefined;
  readonly busy: boolean;
  readonly onChangeMode: (mode: 'crop' | 'clean') => void;
  readonly onChangeCropBox: (box: ScanCropBoxMm) => void;
  readonly onChangeSigma: (sigma: number) => void;
  readonly onChangeClipState?: ((next: ScanPlaneClipState) => void) | undefined;
  readonly onApplyClipPlane?: (() => void) | undefined;
  readonly onChangeFragMaxTris?: ((v: number) => void) | undefined;
  readonly onPreviewFragments?: (() => void) | undefined;
  readonly onRemoveFragments?: (() => void) | undefined;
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

function PlaneClipSection(props: {
  readonly clipState: ScanPlaneClipState;
  readonly hasMesh: boolean;
  readonly busy: boolean;
  readonly onChangeClipState: (next: ScanPlaneClipState) => void;
  readonly onApplyClipPlane: () => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__divider">Plane Clip</div>
      <div className="scan-panel__row">
        <span>Axis</span>
        <select
          className="scan-panel__select"
          data-testid="scan-clip-axis"
          value={props.clipState.axis}
          onChange={(e) => {
            props.onChangeClipState({
              ...props.clipState,
              axis: e.target.value as BasePlaneName,
            });
          }}
        >
          <option value="XY">XY (Z)</option>
          <option value="XZ">XZ (Y)</option>
          <option value="YZ">YZ (X)</option>
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Offset (mm)</span>
        <input
          type="number"
          step={0.5}
          className="scan-panel__input"
          data-testid="scan-clip-offset"
          value={props.clipState.offsetMm}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v)) props.onChangeClipState({ ...props.clipState, offsetMm: v });
          }}
        />
      </div>
      <div className="scan-panel__row">
        <span>Keep</span>
        <select
          className="scan-panel__select"
          data-testid="scan-clip-side"
          value={props.clipState.keepSide}
          onChange={(e) => {
            props.onChangeClipState({
              ...props.clipState,
              keepSide: e.target.value === 'negative' ? 'negative' : 'positive',
            });
          }}
        >
          <option value="positive">Positive (+)</option>
          <option value="negative">Negative (-)</option>
        </select>
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-clip-apply"
          disabled={!props.hasMesh || props.busy}
          onClick={props.onApplyClipPlane}
        >
          Clip Plane
        </button>
      </div>
    </>
  );
}

function FloatingFragmentsSection(props: {
  readonly hasMesh: boolean;
  readonly fragMaxTris: number;
  readonly fragPreviewCount: number | null;
  readonly busy: boolean;
  readonly onChangeFragMaxTris: (v: number) => void;
  readonly onPreviewFragments: () => void;
  readonly onRemoveFragments: () => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__divider">Floating Fragments</div>
      <div className="scan-panel__row">
        <span>Max tris</span>
        <input
          type="number"
          min={1}
          max={5000}
          className="scan-panel__input"
          data-testid="scan-frag-max-tris"
          value={props.fragMaxTris}
          onChange={(e) => {
            const v = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(v) && v >= 1) props.onChangeFragMaxTris(v);
          }}
        />
      </div>
      {props.fragPreviewCount !== null ? (
        <div className="scan-panel__badge" data-testid="scan-frag-status">
          Found {String(props.fragPreviewCount)} floating fragment(s)
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-frag-preview"
          disabled={!props.hasMesh || props.busy}
          onClick={props.onPreviewFragments}
        >
          Preview
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-frag-remove"
          disabled={!props.hasMesh || props.busy}
          onClick={props.onRemoveFragments}
        >
          Remove
        </button>
      </div>
    </>
  );
}

function CropCleanPanelBody(props: {
  readonly props: ScanCropCleanPanelProps;
  readonly hasMesh: boolean;
}): ReactElement {
  const p = props.props;
  if (p.mode === 'crop') {
    return (
      <>
        <CropModeBody
          scan={p.scan}
          cropBox={p.cropBox}
          busy={p.busy}
          onChangeCropBox={p.onChangeCropBox}
          onResetBox={p.onResetBox}
          onApplyCrop={p.onApplyCrop}
        />
        {p.clipState && p.onChangeClipState && p.onApplyClipPlane ? (
          <PlaneClipSection
            clipState={p.clipState}
            hasMesh={props.hasMesh}
            busy={p.busy}
            onChangeClipState={p.onChangeClipState}
            onApplyClipPlane={p.onApplyClipPlane}
          />
        ) : null}
      </>
    );
  }
  return (
    <>
      <CleanModeBody
        sigma={p.sigma}
        busy={p.busy}
        onChangeSigma={p.onChangeSigma}
        onApplyClean={p.onApplyClean}
        onClose={p.onClose}
      />
      {p.fragMaxTris !== undefined &&
      p.onChangeFragMaxTris &&
      p.onPreviewFragments &&
      p.onRemoveFragments ? (
        <FloatingFragmentsSection
          hasMesh={props.hasMesh}
          fragMaxTris={p.fragMaxTris}
          fragPreviewCount={p.fragPreviewCount ?? null}
          busy={p.busy}
          onChangeFragMaxTris={p.onChangeFragMaxTris}
          onPreviewFragments={p.onPreviewFragments}
          onRemoveFragments={p.onRemoveFragments}
        />
      ) : null}
    </>
  );
}

export function ScanCropCleanPanel(props: ScanCropCleanPanelProps): ReactElement {
  const apply = props.mode === 'crop' ? props.onApplyCrop : props.onApplyClean;
  const hasMesh = props.scan.reconstructed && props.scan.triangleCount > 0;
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
      <CropCleanPanelBody props={props} hasMesh={hasMesh} />
    </section>
  );
}
