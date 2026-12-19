import type { ReactElement } from 'react';
import type { RenderFinishId } from '@3da/core';
import { RenderCaptureControls, type RenderCaptureControlsProps } from './RenderCaptureControls';
import { RENDER_FINISH_OPTIONS, type RenderModePrefs } from './renderModePresets';

export type RenderMaterialPanelProps = RenderCaptureControlsProps & {
  readonly onSelectFinish: (finish: RenderFinishId) => void;
  readonly onUpdatePrefs: (patch: Partial<RenderModePrefs>) => void;
};

export function RenderMaterialPanel(p: RenderMaterialPanelProps): ReactElement {
  return (
    <section
      className="render-card"
      data-testid="render-material-panel"
      aria-label="Material, Finish and Capture"
    >
      <header className="render-card__head">
        <span className="render-card__title">Material &amp; Finish</span>
      </header>
      <div className="render-pill-grid">
        {RENDER_FINISH_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`render-pill${p.prefs.finish === opt.id ? ' render-pill--active' : ''}`}
            data-testid={`render-finish-${opt.id}`}
            aria-pressed={p.prefs.finish === opt.id}
            onClick={() => {
              p.onSelectFinish(opt.id);
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <label className="render-check">
        <input
          type="checkbox"
          checked={p.prefs.slopeContrast}
          data-testid="render-slope-toggle"
          onChange={(e) => {
            p.onUpdatePrefs({ slopeContrast: e.target.checked });
          }}
        />
        <span>Slope-contrast shading (wall clarity)</span>
      </label>
      <label className="render-check">
        <input
          type="checkbox"
          checked={p.prefs.woodGrain}
          data-testid="render-grain-toggle"
          onChange={(e) => {
            p.onUpdatePrefs({ woodGrain: e.target.checked });
          }}
        />
        <span>Procedural wood grain</span>
      </label>
      <RenderCaptureControls {...p} />
    </section>
  );
}
