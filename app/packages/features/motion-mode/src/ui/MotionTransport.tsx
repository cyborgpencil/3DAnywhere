import { useEffect, useSyncExternalStore, type ReactElement } from 'react';
import type { MotionProjectData, TimeCursorState, TimeCursorStore } from '@3da/core';
import { formatMotionTime } from '../motionFormat';
import './motionPanels.css';

export type MotionTransportProps = {
  readonly motion: MotionProjectData | undefined;
  readonly timeCursor: TimeCursorStore;
  readonly onSetDuration: (durationSec: number) => void;
};

const STEP_SEC = 0.1;
const SPEEDS: readonly number[] = [0.5, 1, 2];

function useCursorState(timeCursor: TimeCursorStore): TimeCursorState {
  return useSyncExternalStore(timeCursor.subscribe, timeCursor.getSnapshot);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Space plays or pauses, Left / Right step 0.1 s, Home goes to 0:00. Off while typing. */
function useMotionTransportKeys(timeCursor: TimeCursorStore): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      const state = timeCursor.getState();
      if (event.key === ' ') timeCursor.togglePlay();
      else if (event.key === 'ArrowLeft') timeCursor.setTime(state.timeSec - STEP_SEC);
      else if (event.key === 'ArrowRight') timeCursor.setTime(state.timeSec + STEP_SEC);
      else if (event.key === 'Home') timeCursor.setTime(0);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [timeCursor]);
}

function keyTimes(motion: MotionProjectData | undefined): readonly number[] {
  const times = new Set<number>();
  for (const track of motion?.tracks ?? []) {
    for (const key of track.keys) times.add(Math.round(key.t * 1000) / 1000);
  }
  return [...times].sort((a, b) => a - b);
}

function PlayIcon(props: { readonly playing: boolean }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
      {props.playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
    </svg>
  );
}

function ScrubBar(props: {
  readonly state: TimeCursorState;
  readonly motion: MotionProjectData | undefined;
  readonly timeCursor: TimeCursorStore;
}): ReactElement {
  const { state } = props;
  const duration = Math.max(state.durationSec, 0.001);
  return (
    <div className="mot-scrub">
      <div className="mot-scrub__keys" aria-hidden="true">
        {keyTimes(props.motion).map((t) => (
          <span
            key={t}
            className="mot-scrub__key"
            style={{ left: `${String((t / duration) * 100)}%` }}
          >
            ◆
          </span>
        ))}
      </div>
      <input
        type="range"
        className="mot-range mot-scrub__range"
        data-testid="motion-scrub"
        aria-label="Playhead"
        min={0}
        max={state.durationSec}
        step={0.01}
        value={state.timeSec}
        onChange={(e) => {
          props.timeCursor.pause();
          props.timeCursor.setTime(Number(e.target.value));
        }}
      />
    </div>
  );
}

function TransportStepButtons(props: {
  readonly state: TimeCursorState;
  readonly timeCursor: TimeCursorStore;
}): ReactElement {
  const { state, timeCursor } = props;
  return (
    <>
      <button
        type="button"
        className="mot-icon"
        data-testid="motion-reset"
        aria-label="Reset playhead"
        data-tooltip="Reset to 0:00 (Home)"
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
        data-testid="motion-step-back"
        aria-label="Step back 0.1 s"
        data-tooltip="Step back 0.1 s (Left)"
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
        data-testid="motion-play"
        aria-pressed={state.playing}
        data-tooltip={state.playing ? 'Pause (Space)' : 'Play (Space)'}
        onClick={timeCursor.togglePlay}
      >
        <PlayIcon playing={state.playing} />
      </button>
      <button
        type="button"
        className="mot-icon"
        data-testid="motion-step-fwd"
        aria-label="Step forward 0.1 s"
        data-tooltip="Step forward 0.1 s (Right)"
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

/** Bottom playback bar: play, step, loop, speed, scrub with key diamonds, time and length. */
export function MotionTransport(props: MotionTransportProps): ReactElement {
  const { timeCursor } = props;
  const state = useCursorState(timeCursor);
  useMotionTransportKeys(timeCursor);
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length] ?? 1;
  return (
    <section className="mot-transport" data-testid="motion-transport" aria-label="Playback">
      <TransportStepButtons state={state} timeCursor={timeCursor} />
      <button
        type="button"
        className={`mot-icon${state.loop ? ' mot-icon--on' : ''}`}
        data-testid="motion-loop"
        aria-pressed={state.loop}
        data-tooltip="Loop"
        onClick={() => {
          timeCursor.setLoop(!state.loop);
        }}
      >
        ⟲
      </button>
      <ScrubBar state={state} motion={props.motion} timeCursor={timeCursor} />
      <span className="mot-time" data-testid="motion-time">
        {formatMotionTime(state.timeSec)} / {formatMotionTime(state.durationSec)}
      </span>
      <button
        type="button"
        className="mot-icon mot-icon--wide"
        data-testid="motion-speed"
        data-tooltip="Playback speed"
        onClick={() => {
          timeCursor.setSpeed(nextSpeed);
        }}
      >
        {String(state.speed)}×
      </button>
      <label className="mot-dur" data-tooltip="Timeline length (seconds)">
        <span className="mot-cell__lab">Len</span>
        <input
          type="number"
          min={0.5}
          max={600}
          step={0.5}
          className="mot-input mot-input--small"
          data-testid="motion-duration"
          value={props.motion?.durationSec ?? state.durationSec}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0.5) props.onSetDuration(v);
          }}
        />
      </label>
    </section>
  );
}
