import { useSyncExternalStore, type ReactElement } from 'react';
import type { MotionProjectData, TimeCursorState, TimeCursorStore } from '@3da/core';
import { formatMotionTime } from '../motionFormat';
import './motionPanels.css';

export type BoxAnimatePreviewBarProps = {
  readonly title: string;
  readonly motion: MotionProjectData;
  readonly timeCursor: TimeCursorStore;
  readonly onEditInMotion: () => void;
  readonly onClose: () => void;
};

const STEP_SEC = 0.1;
const SPEEDS: readonly number[] = [0.5, 1, 2];

function useCursorState(timeCursor: TimeCursorStore): TimeCursorState {
  return useSyncExternalStore(timeCursor.subscribe, timeCursor.getSnapshot);
}

function previewStageLabel(timeSec: number, durationSec: number): string {
  const frac = durationSec > 0 ? timeSec / durationSec : 0;
  if (frac < 0.02) return 'Closed · ready';
  if (frac < 0.2) return 'Latches unlatching';
  if (frac < 0.45) return 'Lid opening 105°';
  if (frac < 0.58) return 'Box open · hold';
  if (frac < 0.82) return 'Lid closing';
  if (frac < 0.96) return 'Latches locking';
  return 'Closed';
}

function PreviewPlayIcon(props: { readonly playing: boolean }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
      {props.playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
    </svg>
  );
}

function PreviewBarHeader(props: {
  readonly title: string;
  readonly onEditInMotion: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div className="mot-preview-bar__top">
      <div className="mot-preview-bar__title-row">
        <strong className="mot-preview-bar__title">{props.title}</strong>
        <span className="mot-preview-badge" data-testid="box-animate-preview-badge">
          preview only · geometry unchanged
        </span>
      </div>
      <div className="mot-preview-bar__actions">
        <button
          type="button"
          className="mot-chip-btn mot-chip-btn--accent"
          data-testid="box-animate-edit-motion"
          data-tooltip="Keep joints and edit keyframes in Motion Mode"
          onClick={props.onEditInMotion}
        >
          Edit in Motion
        </button>
        <button
          type="button"
          className="mot-chip-btn"
          data-testid="box-animate-close"
          data-tooltip="Close animation preview and restore saved pose"
          onClick={props.onClose}
        >
          Close Preview
        </button>
      </div>
    </div>
  );
}

function PreviewTransportButtons(props: {
  readonly state: TimeCursorState;
  readonly timeCursor: TimeCursorStore;
}): ReactElement {
  const { state, timeCursor } = props;
  return (
    <>
      <button
        type="button"
        className="mot-icon"
        data-testid="box-animate-reset"
        data-tooltip="Reset to 0:00"
        aria-label="Reset preview"
        onClick={() => {
          timeCursor.pause();
          timeCursor.setTime(0);
        }}
      >
        ⏮
      </button>
      <button
        type="button"
        className="mot-icon"
        data-testid="box-animate-step-back"
        data-tooltip="Step back 0.1 s"
        aria-label="Step back 0.1 s"
        onClick={() => {
          timeCursor.pause();
          timeCursor.setTime(state.timeSec - STEP_SEC);
        }}
      >
        ◀
      </button>
      <button
        type="button"
        className={`mot-play${state.playing ? ' mot-play--on' : ''}`}
        data-testid="box-animate-play"
        data-tooltip={state.playing ? 'Pause preview' : 'Play preview'}
        aria-label={state.playing ? 'Pause preview' : 'Play preview'}
        aria-pressed={state.playing}
        onClick={timeCursor.togglePlay}
      >
        <PreviewPlayIcon playing={state.playing} />
      </button>
      <button
        type="button"
        className="mot-icon"
        data-testid="box-animate-step-fwd"
        data-tooltip="Step forward 0.1 s"
        aria-label="Step forward 0.1 s"
        onClick={() => {
          timeCursor.pause();
          timeCursor.setTime(state.timeSec + STEP_SEC);
        }}
      >
        ▶
      </button>
    </>
  );
}

function PreviewBarControls(props: {
  readonly state: TimeCursorState;
  readonly durationSec: number;
  readonly timeCursor: TimeCursorStore;
}): ReactElement {
  const { state, timeCursor, durationSec } = props;
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length] ?? 1;
  const stage = previewStageLabel(state.timeSec, durationSec);
  return (
    <div className="mot-preview-bar__controls">
      <PreviewTransportButtons state={state} timeCursor={timeCursor} />
      <button
        type="button"
        className={`mot-icon mot-icon--wide${state.loop ? ' mot-icon--on' : ''}`}
        data-testid="box-animate-loop"
        data-tooltip="Loop preview"
        aria-pressed={state.loop}
        onClick={() => {
          timeCursor.setLoop(!state.loop);
        }}
      >
        Loop
      </button>
      <input
        type="range"
        className="mot-range mot-preview-bar__scrub"
        data-testid="box-animate-scrub"
        aria-label="Preview playhead"
        min={0}
        max={durationSec}
        step={0.01}
        value={state.timeSec}
        onChange={(e) => {
          timeCursor.pause();
          timeCursor.setTime(Number(e.target.value));
        }}
      />
      <span className="mot-val mot-val--wide" data-testid="box-animate-time">
        {formatMotionTime(state.timeSec)} / {formatMotionTime(durationSec)}
      </span>
      <span className="mot-preview-bar__stage" data-testid="box-animate-stage">
        {stage}
      </span>
      <button
        type="button"
        className="mot-icon mot-icon--wide"
        data-testid="box-animate-speed"
        data-tooltip="Playback speed"
        onClick={() => {
          timeCursor.setSpeed(nextSpeed);
        }}
      >
        {String(state.speed)}×
      </button>
    </div>
  );
}

/** Floating playback bar for previewing Parametric Box latch & lid animation in Part mode. */
export function BoxAnimatePreviewBar(props: BoxAnimatePreviewBarProps): ReactElement {
  const state = useCursorState(props.timeCursor);
  return (
    <section
      className="mot-preview-bar"
      data-testid="box-animate-preview-bar"
      aria-label="Box animate preview"
    >
      <PreviewBarHeader
        title={props.title}
        onEditInMotion={props.onEditInMotion}
        onClose={props.onClose}
      />
      <PreviewBarControls
        state={state}
        durationSec={props.motion.durationSec}
        timeCursor={props.timeCursor}
      />
    </section>
  );
}
