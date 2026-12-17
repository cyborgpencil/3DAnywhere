import {
  useCallback,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { rgbaToGray, type GrayImage, type Point2 } from '../../../photo-calibration/src/index';
import { snapToEdge } from '../edgeSnap';
import { pickMeasurePoint, type MeasureStore } from '../measureStore';
import type { MeasurePhoto, MeasureState } from '../measureTypes';
import { panView, screenToPhoto, type StageView } from '../stageView';

/** Pointer position on the stage in CSS pixels, with whether the primary button is held. */
export type StagePointer = { readonly sx: number; readonly sy: number; readonly down: boolean };

type Args = {
  readonly wrapRef: RefObject<HTMLElement | null>;
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly view: StageView | null;
  readonly setView: (view: StageView) => void;
};

function inside(photo: MeasurePhoto, p: Point2): boolean {
  return p.x >= 0 && p.y >= 0 && p.x <= photo.width && p.y <= photo.height;
}

/**
 * Stage pointer handling: a press shows the loupe, a release picks the point (snapped to a nearby
 * image edge when edge snap is on), and middle or right drag pans.
 */
export function useStagePointer(args: Args) {
  const { wrapRef, store, state, view, setView } = args;
  const [pointer, setPointer] = useState<StagePointer | null>(null);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const grayRef = useRef<{ photo: MeasurePhoto; gray: GrayImage } | null>(null);

  const locate = useCallback(
    (event: ReactPointerEvent): StagePointer => {
      const rect = wrapRef.current?.getBoundingClientRect();
      return {
        sx: event.clientX - (rect?.left ?? 0),
        sy: event.clientY - (rect?.top ?? 0),
        down: event.buttons === 1,
      };
    },
    [wrapRef],
  );

  const resolvePick = useCallback(
    (p: Point2): Point2 => {
      const photo = state.photo;
      if (!photo || !state.edgeSnap) return p;
      if (grayRef.current?.photo !== photo) grayRef.current = { photo, gray: rgbaToGray(photo) };
      const radiusPx = Math.max(4, Math.round(8 / Math.max(0.5, view?.scale ?? 1)));
      return snapToEdge(grayRef.current.gray, p, { radiusPx });
    },
    [state.photo, state.edgeSnap, view?.scale],
  );

  const onPointerDown = (event: ReactPointerEvent): void => {
    if (!view) return;
    wrapRef.current?.setPointerCapture(event.pointerId);
    if (event.button === 1 || event.button === 2) {
      panRef.current = { x: event.clientX, y: event.clientY };
      return;
    }
    setPointer(locate(event));
  };

  const onPointerMove = (event: ReactPointerEvent): void => {
    if (panRef.current && view) {
      setView(panView(view, event.clientX - panRef.current.x, event.clientY - panRef.current.y));
      panRef.current = { x: event.clientX, y: event.clientY };
      return;
    }
    setPointer(locate(event));
  };

  const onPointerUp = (event: ReactPointerEvent): void => {
    if (panRef.current) {
      panRef.current = null;
      return;
    }
    const photo = state.photo;
    if (view && photo && pointer?.down && event.button === 0) {
      const raw = screenToPhoto(view, pointer.sx, pointer.sy);
      if (inside(photo, raw)) {
        const p = resolvePick(raw);
        store.update((s) => pickMeasurePoint(s, p));
      }
    }
    setPointer({ ...locate(event), down: false });
  };

  const onPointerLeave = (): void => {
    setPointer(null);
  };

  return { pointer, onPointerDown, onPointerMove, onPointerUp, onPointerLeave };
}
