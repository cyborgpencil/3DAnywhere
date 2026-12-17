import { useRef, type ReactElement, type RefObject } from 'react';
import type { OverlayItem } from '../measureOverlay';
import type { MeasureStore } from '../measureStore';
import type { MeasureState } from '../measureTypes';
import { photoToScreen } from '../stageView';
import { useElementSize, usePhotoCanvas, useStageView } from './useStageSurface';
import { useStageDraw } from './useStageDraw';
import { useStagePointer } from './useStagePointer';

export type MeasureStageProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly items: readonly OverlayItem[];
  readonly videoRef: RefObject<HTMLVideoElement | null>;
};

function ZoomControls(props: {
  readonly onZoom: (factor: number) => void;
  readonly onFit: () => void;
}): ReactElement {
  const { onZoom, onFit } = props;
  return (
    <div
      className="meas-zoom"
      role="group"
      aria-label="Zoom"
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        data-testid="measure-zoom-in"
        aria-label="Zoom in"
        onClick={() => {
          onZoom(1.5);
        }}
      >
        +
      </button>
      <button
        type="button"
        data-testid="measure-zoom-out"
        aria-label="Zoom out"
        onClick={() => {
          onZoom(1 / 1.5);
        }}
      >
        {'\u2212'}
      </button>
      <button type="button" data-testid="measure-zoom-fit" aria-label="Fit photo" onClick={onFit}>
        Fit
      </button>
    </div>
  );
}
/** The photo stage: pan and zoom, pick points with a loupe and edge snap, draw the overlay. */
export function MeasureStage(props: MeasureStageProps): ReactElement {
  const { store, state, items, videoRef } = props;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const size = useElementSize(wrapRef);
  const source = usePhotoCanvas(state.photo);
  const { view, setView, zoomBy, fit } = useStageView(wrapRef, state.photo, size);
  const pointers = useStagePointer({ wrapRef, store, state, view, setView });
  useStageDraw({ canvasRef, size, state, view, source, items, pointer: pointers.pointer });

  const origin = view ? photoToScreen(view, { x: 0, y: 0 }) : null;
  return (
    <div
      ref={wrapRef}
      className="meas-stage"
      data-testid="measure-stage"
      data-view-scale={view ? view.scale.toFixed(4) : ''}
      data-origin={
        origin ? `${Math.round(origin.x).toString()},${Math.round(origin.y).toString()}` : ''
      }
      onPointerDown={pointers.onPointerDown}
      onPointerMove={pointers.onPointerMove}
      onPointerUp={pointers.onPointerUp}
      onPointerLeave={pointers.onPointerLeave}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
    >
      <video
        ref={videoRef}
        className="meas-video"
        data-testid="measure-video"
        hidden={!state.cameraOn}
        playsInline
        muted
      />
      <canvas
        ref={canvasRef}
        className="meas-canvas"
        data-testid="measure-canvas"
        style={{ width: size.w, height: size.h }}
      />
      {state.photo && !state.cameraOn ? <ZoomControls onZoom={zoomBy} onFit={fit} /> : null}
      {!state.photo && !state.cameraOn ? (
        <p className="meas-empty" data-testid="measure-empty">
          Open a photo or start the camera.
          <br />
          Put a known length (a ruler, a card or the printed sheet) in the shot.
        </p>
      ) : null}
    </div>
  );
}
