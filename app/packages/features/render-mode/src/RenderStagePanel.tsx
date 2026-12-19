import type { ReactElement } from 'react';
import { RenderCaptureControls, type RenderCaptureControlsProps } from './RenderCaptureControls';
import type { RenderModePrefs } from './renderModePresets';

export type RenderStagePanelProps = RenderCaptureControlsProps & {
  readonly onUpdatePrefs: (patch: Partial<RenderModePrefs>) => void;
};

export function RenderStagePanel(p: RenderStagePanelProps): ReactElement {
  return (
    <section
      className="render-card"
      data-testid="render-stage-panel"
      aria-label="Stage and Capture"
    >
      <header className="render-card__head">
        <span className="render-card__title">Stage &amp; Capture</span>
      </header>
      <label className="render-check">
        <input
          type="checkbox"
          checked={p.prefs.hideGrid}
          data-testid="render-hide-grid-toggle"
          onChange={(e) => {
            p.onUpdatePrefs({ hideGrid: e.target.checked });
          }}
        />
        <span>Hide grid, sketch lines &amp; marks</span>
      </label>
      <RenderCaptureControls {...p} />
    </section>
  );
}
