import { useEffect, useRef, type RefObject } from 'react';
import { freezeFrame, openCamera, stopCamera } from '../camera';
import { finishMeasureTool, withPhoto, type MeasureStore } from '../measureStore';

type Toast = (text: string, tone?: 'success' | 'warn') => void;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Runs the camera while `cameraOn` is set and always stops it again (also when the chrome unmounts). */
export function useCameraStream(
  store: MeasureStore,
  cameraOn: boolean,
  videoRef: RefObject<HTMLVideoElement | null>,
  onToast: Toast,
): void {
  const streamRef = useRef<MediaStream | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!cameraOn || !video) return;
    let cancelled = false;
    void openCamera(video)
      .then((stream) => {
        if (cancelled) stopCamera(stream);
        else streamRef.current = stream;
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        store.update((s) => ({ ...s, cameraOn: false }));
        onToast(error instanceof Error ? error.message : 'The camera could not start.', 'warn');
      });
    return () => {
      cancelled = true;
      stopCamera(streamRef.current);
      streamRef.current = null;
    };
  }, [cameraOn, store, videoRef, onToast]);
}

/** Handles the rail's `openPhoto` and `freeze` requests, which need this chrome's DOM. */
export function useMeasureCommands(
  store: MeasureStore,
  fileRef: RefObject<HTMLInputElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
  onToast: Toast,
): void {
  useEffect(
    () =>
      store.onCommand((name) => {
        if (name === 'openPhoto') {
          fileRef.current?.click();
          return;
        }
        if (name === 'camera') {
          store.update((s) => ({ ...s, cameraOn: !s.cameraOn }));
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        try {
          const photo = freezeFrame(video);
          store.update((s) => withPhoto(s, photo));
        } catch (error) {
          onToast(
            error instanceof Error ? error.message : 'Could not freeze the camera frame.',
            'warn',
          );
        }
      }),
    [store, fileRef, videoRef, onToast],
  );
}

/** Enter finishes a polyline or bolt circle; Escape or Backspace removes the last pick. */
export function useMeasureKeys(store: MeasureStore): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      if (event.key === 'Enter') {
        store.update(finishMeasureTool);
      } else if (event.key === 'Escape' || event.key === 'Backspace') {
        const s = store.getState();
        if (s.pending.length === 0 && s.calPoints.length === 0) return;
        store.update((cur) =>
          cur.step === 'calibrate'
            ? { ...cur, calPoints: cur.calPoints.slice(0, -1) }
            : { ...cur, pending: cur.pending.slice(0, -1) },
        );
      } else {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [store]);
}
