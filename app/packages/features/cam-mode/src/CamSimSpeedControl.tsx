import type { ReactElement } from 'react';
import {
  SIM_SPEED_PRESETS,
  formatFullPlay,
  formatSimSpeed,
  simSliderToSpeed,
  simSpeedToSlider,
} from './camSimPlayback';
import './camMode.css';

/** Playback speed presets, slow-motion slider and full-play hint (`cam-sim-speed-01..03`). */
export function CamSimSpeedControl(props: {
  readonly speed: number;
  readonly onChange: (speed: number) => void;
  readonly testIdPrefix: string;
}): ReactElement {
  const { speed, onChange, testIdPrefix } = props;
  return (
    <div data-testid={`${testIdPrefix}-speed`}>
      <div className="dlg-row">
        <span className="dlg-row__label">Speed ({formatSimSpeed(speed)})</span>
        <div className="cam-seg" role="group" aria-label="Simulation speed presets">
          {SIM_SPEED_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              className={`cam-seg__btn${p === speed ? ' cam-seg__btn--on' : ''}`}
              data-testid={`${testIdPrefix}-speed-${String(p)}`}
              aria-pressed={p === speed}
              onPointerDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                onChange(p);
              }}
            >
              {formatSimSpeed(p)}
            </button>
          ))}
        </div>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Slow-mo</span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          aria-label="Simulation speed slider"
          data-testid={`${testIdPrefix}-speed-slider`}
          value={simSpeedToSlider(speed)}
          onChange={(e) => {
            onChange(simSliderToSpeed(Number(e.target.value)));
          }}
        />
      </div>
      <div className="cam-summary" data-testid={`${testIdPrefix}-speed-hint`}>
        Full play {formatFullPlay(speed)} at {formatSimSpeed(speed)}
      </div>
    </div>
  );
}
