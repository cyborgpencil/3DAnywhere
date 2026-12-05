import type { ReactElement } from 'react';
import { formatMmSs } from './cncSimulation';
import type { SimSpeed } from './useCncSimulation';
import './cnc-simulation.css';

export type CncSimulationPlayerProps = {
  readonly disabled: boolean;
  readonly isPlaying: boolean;
  readonly speed: SimSpeed;
  readonly scrubValue: number;
  readonly timeSec: number;
  readonly totalCutTimeSec: number;
  readonly line: number;
  readonly totalLines: number;
  readonly onTogglePlay: () => void;
  readonly onStepBack: () => void;
  readonly onStepForward: () => void;
  readonly onSpeedChange: (speed: SimSpeed) => void;
  readonly onScrub: (value: number) => void;
};

const SPEEDS: readonly SimSpeed[] = [1, 10, 60, 300];

function SpeedSelectorGroup(props: {
  readonly disabled: boolean;
  readonly speed: SimSpeed;
  readonly onSpeedChange: (speed: SimSpeed) => void;
}): ReactElement {
  return (
    <div className="machine-sim-player__speeds" role="group" aria-label="Playback speed">
      {SPEEDS.map((s) => (
        <button
          key={s}
          type="button"
          className={`machine-sim-player__speed${props.speed === s ? ' machine-sim-player__speed--on' : ''}`}
          disabled={props.disabled}
          aria-pressed={props.speed === s}
          data-tooltip={`${String(s)}× speed`}
          data-testid={`machine-sim-speed-${String(s)}`}
          onClick={() => {
            props.onSpeedChange(s);
          }}
        >
          {String(s)}×
        </button>
      ))}
    </div>
  );
}

/** Bottom-centre 2.5D simulation playback bar matching frame svg-out-06. */
export function CncSimulationPlayer(props: CncSimulationPlayerProps): ReactElement {
  const { disabled, isPlaying, speed, scrubValue, timeSec, totalCutTimeSec, line, totalLines } =
    props;

  return (
    <div
      className="machine-sim-player"
      role="region"
      aria-label="Simulation playback"
      data-testid="machine-sim-player"
    >
      <button
        type="button"
        className="machine-sim-player__btn machine-sim-player__play"
        disabled={disabled}
        aria-pressed={isPlaying}
        data-tooltip={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
        data-testid="machine-sim-play"
        onClick={props.onTogglePlay}
      >
        {isPlaying ? '⏸ Pause' : '▶ Play'}
      </button>
      <button
        type="button"
        className="machine-sim-player__btn"
        disabled={disabled}
        aria-label="Step back one move"
        data-tooltip="Step back one move"
        data-testid="machine-sim-step-back"
        onClick={props.onStepBack}
      >
        ⏮
      </button>
      <button
        type="button"
        className="machine-sim-player__btn"
        disabled={disabled}
        aria-label="Step forward one move"
        data-tooltip="Step forward one move"
        data-testid="machine-sim-step-forward"
        onClick={props.onStepForward}
      >
        ⏭
      </button>
      <SpeedSelectorGroup disabled={disabled} speed={speed} onSpeedChange={props.onSpeedChange} />
      <input
        type="range"
        min={0}
        max={1000}
        step={1}
        disabled={disabled}
        aria-label="Simulation timeline"
        data-testid="machine-sim-scrub"
        className="machine-sim-player__scrub"
        value={scrubValue}
        onChange={(e) => {
          props.onScrub(Number(e.target.value));
        }}
      />
      <span className="machine-sim-player__meta">
        <span data-testid="machine-sim-time">
          {formatMmSs(timeSec)} / {formatMmSs(totalCutTimeSec)}
        </span>
        <span>·</span>
        <span data-testid="machine-sim-line">
          line {String(line)} / {String(totalLines)}
        </span>
      </span>
    </div>
  );
}
