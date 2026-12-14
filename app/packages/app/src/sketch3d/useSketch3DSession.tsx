import { useCallback, useMemo, type ReactElement } from 'react';
import type { CameraState, ProjectDocument } from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type { WorldLineSeg, WorldPolyline } from '@3da/render';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';
import {
  renderSketch3DHudElement,
  useSketch3DActions,
  useSketch3DCoreState,
  useSketch3DPadBridge,
  useSketch3DPointerInterceptor,
  useSketch3DShortcuts,
} from './useSketch3DSessionHooks';

export type Sketch3DSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly activeToolId: string | null;
  readonly openMenu: OpenMenuKind;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onOpenPadField?: ((key: string) => void) | undefined;
};

export type Sketch3DSession = {
  readonly active: boolean;
  readonly previewLinework: {
    readonly lines: readonly WorldLineSeg[];
    readonly polylines: readonly WorldPolyline[];
  } | null;
  readonly hudChrome: ReactElement | null;
  readonly start3DSketch: () => void;
  readonly padBridge: CustomNumberPadBridge;
};

/** Coordinates free-space 3D sketching (lazy solver/HUD, triad raycast, shortcuts & Global Undo). */
export function useSketch3DSession(deps: Sketch3DSessionDeps): Sketch3DSession {
  const { runtime, activeToolId, showToast, onOpenPadField } = deps;
  const st = useSketch3DCoreState(deps);
  const { placeAt, finishChain, start3DSketch } = useSketch3DActions({
    runtime,
    stateRef: st.stateRef,
    setDraft: st.setDraft,
    setCoordsMm: st.setCoordsMm,
    manualCoordsRef: st.manualCoordsRef,
    showToast,
  });
  useSketch3DPointerInterceptor({
    runtime,
    active: st.active,
    stateRef: st.stateRef,
    setDraft: st.setDraft,
    setCoordsMm: st.setCoordsMm,
    manualCoordsRef: st.manualCoordsRef,
    placeAt,
    finishChain,
  });
  useSketch3DShortcuts({
    active: st.active,
    stateRef: st.stateRef,
    setDraft: st.setDraft,
    placeAt,
    finishChain,
  });
  const setCoordAxis = useCallback(
    (axis: 'x' | 'y' | 'z', value: number) => {
      st.manualCoordsRef.current = true;
      st.setCoordsMm((prev) => ({ ...prev, [axis]: value }));
    },
    [st],
  );
  const padBridge = useSketch3DPadBridge(st.stateRef, setCoordAxis);
  const dof = useMemo(
    () => (st.activeSketch && st.mod ? st.mod.estimateSketch3DDof(st.activeSketch) : 0),
    [st.activeSketch, st.mod],
  );
  const previewLinework = useMemo(
    () => (st.active && st.mod ? st.mod.build3DPreviewLinework(st.draft, activeToolId) : null),
    [st.active, activeToolId, st.draft, st.mod],
  );
  const hudChrome = useMemo(
    () =>
      renderSketch3DHudElement({
        runtime,
        activeSketch: st.activeSketch,
        mod: st.mod,
        draft: st.draft,
        coordsMm: st.coordsMm,
        dof,
        setDraft: st.setDraft,
        setCoordAxis,
        onOpenPadField,
        placeAt,
        finishChain,
        showToast,
      }),
    [
      st.activeSketch,
      st.coordsMm,
      dof,
      st.draft,
      finishChain,
      st.mod,
      onOpenPadField,
      placeAt,
      runtime,
      setCoordAxis,
      st.setDraft,
      showToast,
    ],
  );
  return { active: st.active, previewLinework, hudChrome, start3DSketch, padBridge };
}

/** Controller helper keeping `useSketchAppController` concise while binding 3D Sketch refs. */
export function useWiredSketch3DSession(deps: {
  readonly runtime: AppRuntime;
  readonly rt: {
    readonly doc: ProjectDocument;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly toolSnapshot: { readonly activeToolId: string | null };
  };
  readonly uiMode: 'sketch' | 'part';
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (m: OpenMenuKind) => void;
  readonly setAppMode: (m: 'sketch' | 'model') => void;
  readonly onOpenPadField: (key: string) => void;
  readonly start3DSketchRef: { current: () => void };
  readonly padBridgeRef: { current: CustomNumberPadBridge | null };
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): Sketch3DSession {
  const session = useSketch3DSession({
    runtime: deps.runtime,
    doc: deps.rt.doc,
    camera: deps.rt.camera,
    viewport: deps.rt.viewport,
    uiMode: deps.uiMode,
    activeToolId: deps.rt.toolSnapshot.activeToolId,
    openMenu: deps.openMenu,
    showToast: deps.showToast,
    onOpenPadField: deps.onOpenPadField,
  });
  deps.padBridgeRef.current = session.padBridge;
  deps.start3DSketchRef.current = () => {
    deps.setOpenMenu('none');
    deps.setAppMode('sketch');
    session.start3DSketch();
  };
  return session;
}
