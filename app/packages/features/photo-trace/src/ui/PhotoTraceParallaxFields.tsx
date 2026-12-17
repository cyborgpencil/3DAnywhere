import type { ReactElement } from 'react';
import type { PhotoTraceParams } from '../photoTraceTypes';

/** Compact Z-offset parallax inputs (`Face Z offset mm` & `Camera height mm`) for raised faces. */
export function PhotoTraceParallaxFields({
  params,
  updateParams,
}: {
  readonly params: PhotoTraceParams;
  readonly updateParams: (patch: Partial<PhotoTraceParams>) => void;
}): ReactElement {
  const validH = params.cameraHeightMm > Math.abs(params.zOffsetMm);
  const scale = validH ? (params.cameraHeightMm - params.zOffsetMm) / params.cameraHeightMm : 1;
  const pct = (scale - 1) * 100;
  return (
    <div className="ptr-card">
      <div className="ptr-grid2">
        <label className="ptr-field">
          <span>Face Z offset (mm)</span>
          <input
            className="ptr-input"
            type="number"
            step={0.5}
            data-testid="photo-trace-z-offset"
            value={params.zOffsetMm}
            onChange={(e) => {
              updateParams({ zOffsetMm: Number(e.target.value) || 0 });
            }}
          />
        </label>
        <label className="ptr-field">
          <span>Camera height (mm)</span>
          <input
            className="ptr-input"
            type="number"
            min={40}
            step={10}
            data-testid="photo-trace-cam-height"
            value={params.cameraHeightMm}
            onChange={(e) => {
              updateParams({ cameraHeightMm: Math.max(40, Number(e.target.value) || 350) });
            }}
          />
        </label>
      </div>
      <div className="ptr-meta" data-testid="photo-trace-parallax-readout">
        Parallax scale: {scale.toFixed(3)}x (
        {pct >= 0 ? `+${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`})
      </div>
    </div>
  );
}
