import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import type { Point2 } from '../../../photo-calibration/src/index';
import type { PhotoTraceImage, PhotoTraceResult, PhotoTraceSeed } from '../photoTraceTypes';
import type { PhotoTraceSessionApi } from './usePhotoTraceSession';

type ViewTransform = { readonly scale: number; readonly ox: number; readonly oy: number };

function fitTransform(wrapW: number, wrapH: number, imgW: number, imgH: number): ViewTransform {
  if (wrapW <= 0 || wrapH <= 0 || imgW <= 0 || imgH <= 0) return { scale: 1, ox: 0, oy: 0 };
  const pad = 24;
  const scale = Math.min((wrapW - pad * 2) / imgW, (wrapH - pad * 2) / imgH);
  return { scale, ox: (wrapW - imgW * scale) / 2, oy: (wrapH - imgH * scale) / 2 };
}

function imageToCanvas(img: PhotoTraceImage): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (ctx)
    ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
}

function drawCalibrationOverlay(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  session: PhotoTraceSessionApi,
): void {
  const toScreen = (p: Point2): Point2 => ({
    x: view.ox + p.x * view.scale,
    y: view.oy + p.y * view.scale,
  });

  if (session.calibration) {
    for (const m of session.calibration.detectedMarkers) {
      const pts = m.corners.map(toScreen);
      const first = pts[0];
      if (pts.length === 4 && first) {
        ctx.strokeStyle = '#2ec4b6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < 4; i += 1) {
          const corner = pts[i];
          if (corner) ctx.lineTo(corner.x, corner.y);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
  }

  const pts = session.calMethod === 'scale-bar' ? session.scalePoints : session.quadPoints;
  if (pts.length === 0) return;
  const screenPts = pts.map(toScreen);
  const firstScreen = screenPts[0];
  if (!firstScreen) return;
  ctx.strokeStyle = '#ff9f1c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(firstScreen.x, firstScreen.y);
  for (let i = 1; i < screenPts.length; i += 1) {
    const sp = screenPts[i];
    if (sp) ctx.lineTo(sp.x, sp.y);
  }
  if (session.calMethod === 'manual-quad' && screenPts.length === 4) ctx.closePath();
  ctx.stroke();

  screenPts.forEach((p, idx) => {
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(String(idx + 1), p.x + 8, p.y - 6);
  });
}

function drawTraceOverlay(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  pxPerMm: number,
  result: PhotoTraceResult,
  seeds: readonly PhotoTraceSeed[],
): void {
  const colorMap = { outside: '#2ec4b6', inside: '#ff9f1c', centerline: '#56cfe1' } as const;
  if (result.primitives.length > 0) {
    for (const prim of result.primitives) {
      ctx.strokeStyle = colorMap[prim.pathKind];
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (prim.kind === 'line') {
        ctx.moveTo(
          view.ox + prim.a.x * pxPerMm * view.scale,
          view.oy + prim.a.y * pxPerMm * view.scale,
        );
        ctx.lineTo(
          view.ox + prim.b.x * pxPerMm * view.scale,
          view.oy + prim.b.y * pxPerMm * view.scale,
        );
      } else if (prim.kind === 'circle') {
        ctx.arc(
          view.ox + prim.center.x * pxPerMm * view.scale,
          view.oy + prim.center.y * pxPerMm * view.scale,
          prim.radiusMm * pxPerMm * view.scale,
          0,
          Math.PI * 2,
        );
      } else if (prim.kind === 'arc') {
        const a0 = Math.atan2(prim.start.y - prim.center.y, prim.start.x - prim.center.x);
        const a1 = a0 + prim.sweepRad;
        ctx.arc(
          view.ox + prim.center.x * pxPerMm * view.scale,
          view.oy + prim.center.y * pxPerMm * view.scale,
          prim.radiusMm * pxPerMm * view.scale,
          a0,
          a1,
          prim.sweepRad < 0,
        );
      } else if (prim.controlPoints.length >= 2) {
        prim.controlPoints.forEach((pt, idx) => {
          const sx = view.ox + pt.x * pxPerMm * view.scale;
          const sy = view.oy + pt.y * pxPerMm * view.scale;
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
      }
      ctx.stroke();
    }
  } else {
    for (const path of result.paths) {
      if (path.pointsMm.length < 2) continue;
      ctx.strokeStyle = colorMap[path.kind];
      ctx.lineWidth = 2;
      ctx.beginPath();
      path.pointsMm.forEach((pt, idx) => {
        const sx = view.ox + pt.x * pxPerMm * view.scale;
        const sy = view.oy + pt.y * pxPerMm * view.scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      if (path.closed) ctx.closePath();
      ctx.stroke();
    }
  }
  for (const seed of seeds) {
    const sx = view.ox + seed.xMm * pxPerMm * view.scale;
    const sy = view.oy + seed.yMm * pxPerMm * view.scale;
    ctx.fillStyle = seed.kind === 'fg' ? '#2ec4b6' : '#ff9f1c';
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function StageZoomControls({
  onZoomIn,
  onZoomOut,
  onFit,
}: {
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onFit: () => void;
}): ReactElement {
  return (
    <div
      className="ptr-zoom"
      role="group"
      aria-label="Zoom"
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
    >
      <button type="button" data-testid="photo-trace-zoom-in" title="Zoom in" onClick={onZoomIn}>
        +
      </button>
      <button type="button" data-testid="photo-trace-zoom-out" title="Zoom out" onClick={onZoomOut}>
        {'\u2212'}
      </button>
      <button type="button" data-testid="photo-trace-zoom-fit" title="Fit photo" onClick={onFit}>
        Fit
      </button>
    </div>
  );
}

function useStageCanvasSurface(
  wrapRef: RefObject<HTMLDivElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  session: PhotoTraceSessionApi,
  activeImage: PhotoTraceImage | null,
  zoomMul: number,
) {
  const [size, setSize] = useState({ w: 600, h: 500 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = (): void => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(100, Math.round(r.width)), h: Math.max(100, Math.round(r.height)) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [wrapRef]);

  const sourceCanvas = useMemo(
    () => (activeImage ? imageToCanvas(activeImage) : null),
    [activeImage],
  );

  const view = useMemo<ViewTransform | null>(() => {
    if (!activeImage) return null;
    const base = fitTransform(size.w, size.h, activeImage.width, activeImage.height);
    const s = base.scale * zoomMul;
    return {
      scale: s,
      ox: (size.w - activeImage.width * s) / 2,
      oy: (size.h - activeImage.height * s) / 2,
    };
  }, [activeImage, size.h, size.w, zoomMul]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = size.w;
    canvas.height = size.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size.w, size.h);
    if (!sourceCanvas || !view) return;
    ctx.drawImage(
      sourceCanvas,
      view.ox,
      view.oy,
      sourceCanvas.width * view.scale,
      sourceCanvas.height * view.scale,
    );
    if (session.step === 'calibrate') drawCalibrationOverlay(ctx, view, session);
    else if (session.rectified && session.result)
      drawTraceOverlay(
        ctx,
        view,
        session.rectified.pxPerMm,
        session.result,
        session.params.foregroundSeeds,
      );
  }, [canvasRef, session, size.h, size.w, sourceCanvas, view]);

  return { size, view };
}

function pickPointFromStageEvent(
  event: PointerEvent<HTMLDivElement>,
  view: ViewTransform | null,
  activeImage: PhotoTraceImage | null,
  session: PhotoTraceSessionApi,
): void {
  if (event.button !== 0 || !view || !activeImage || session.cameraOn) return;
  const canPickTraceSeed = session.step === 'trace' && session.ai.seedMode !== 'off';
  if (session.step !== 'calibrate' && !canPickTraceSeed) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const rawX = (event.clientX - rect.left - view.ox) / view.scale;
  const rawY = (event.clientY - rect.top - view.oy) / view.scale;
  if (rawX >= -8 && rawY >= -8 && rawX <= activeImage.width + 8 && rawY <= activeImage.height + 8) {
    session.addPickedPoint({
      x: Math.max(0, Math.min(activeImage.width, rawX)),
      y: Math.max(0, Math.min(activeImage.height, rawY)),
    });
  }
}

/** Interactive stage rendering either the calibration photo or the rectified 1:1 trace preview. */
export function PhotoTraceStage({
  session,
}: {
  readonly session: PhotoTraceSessionApi;
}): ReactElement {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomMul, setZoomMul] = useState(1);

  const activeImage =
    session.step === 'trace' && session.rectified ? session.rectified.image : session.photo;
  const { size, view } = useStageCanvasSurface(wrapRef, canvasRef, session, activeImage, zoomMul);

  return (
    <div
      ref={wrapRef}
      className="ptr-stage"
      data-testid="photo-trace-stage"
      data-view-scale={view ? view.scale.toFixed(4) : ''}
      data-origin={
        view ? `${Math.round(view.ox).toString()},${Math.round(view.oy).toString()}` : ''
      }
      onPointerDown={(e) => {
        pickPointFromStageEvent(e, view, activeImage, session);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
    >
      <video
        ref={session.videoRef}
        className="ptr-video"
        data-testid="photo-trace-video"
        hidden={!session.cameraOn}
        playsInline
        muted
      />
      <canvas
        ref={canvasRef}
        className="ptr-canvas"
        data-testid="photo-trace-canvas"
        style={{ width: size.w, height: size.h }}
      />
      {activeImage && !session.cameraOn ? (
        <StageZoomControls
          onZoomIn={() => {
            setZoomMul((z) => Math.min(8, z * 1.4));
          }}
          onZoomOut={() => {
            setZoomMul((z) => Math.max(0.4, z / 1.4));
          }}
          onFit={() => {
            setZoomMul(1);
          }}
        />
      ) : null}
      {!activeImage && !session.cameraOn ? (
        <p className="ptr-empty" data-testid="photo-trace-empty">
          Open a photo or start the camera.
          <br />
          Place 4 corner markers, click 4 known corners, or set a known scale bar.
        </p>
      ) : null}
    </div>
  );
}
