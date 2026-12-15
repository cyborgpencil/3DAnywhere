import {
  createElement,
  useMemo,
  type Dispatch,
  type ReactElement,
  type SetStateAction,
} from 'react';
import {
  isFeatureEnabled,
  type CameraState,
  type ProjectDocument,
  type Sketch3DConstraintKind,
  type SketchNode,
  type ToolEvent,
  type Vec3Mm,
} from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type { WorldLineSeg, WorldPolyline } from '@3da/render';
import {
  useSketch3DSession as useFeatureSketch3DSession,
  type Sketch3DSessionBridge,
} from '../../../features/sketch-3d/src/useSketch3DSession';
import type { Sketch3DToolDraft } from '../../../features/sketch-3d/src/tools3d';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';
import { finishActiveSketch } from '../sketchViewCubeHandlers';
import { create3DSketch } from './create3DSketch';
import { screenPointToWorldRay } from './ray3d';
import { getLoadedSketch3D, loadSketch3D, type Sketch3DFeatureModule } from './sketch3dLoader';
import {
  applyConstraint3DInSketch,
  finishChain3DInSketch,
  placePoint3DInSketch,
} from './sketch3dSessionActions';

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

function renderSketch3DHud(args: {
  readonly activeSketch: SketchNode | null;
  readonly mod: Sketch3DFeatureModule | null;
  readonly draft: Sketch3DToolDraft;
  readonly coordsMm: Vec3Mm;
  readonly dof: number;
  readonly setDraft: Dispatch<SetStateAction<Sketch3DToolDraft>>;
  readonly setCoordAxis: (axis: 'x' | 'y' | 'z', value: number) => void;
  readonly onOpenPadField?: ((key: string) => void) | undefined;
  readonly placeAt: (pos: Vec3Mm) => void;
  readonly finishChain: () => void;
  readonly onFinishSketch?: (() => void) | undefined;
  readonly applyConstraint: (kind: Sketch3DConstraintKind | 'fix' | 'perpendicular') => void;
}): ReactElement | null {
  const {
    activeSketch,
    mod,
    draft,
    coordsMm,
    dof,
    setDraft,
    setCoordAxis,
    onOpenPadField: openPad,
    placeAt,
    finishChain,
    onFinishSketch,
    applyConstraint,
  } = args;
  if (!activeSketch || !mod) return null;
  return createElement(mod.Sketch3DHud, {
    dof,
    workPlane: draft.workPlane,
    axisLock: draft.axisLock,
    depthMm: draft.depthMm,
    coordsMm,
    canFinishChain: draft.chainPointIds.length > 0 || draft.pendingPoints.length > 0,
    canConstrain: Object.keys(activeSketch.entities).length > 0,
    onSetWorkPlane: (plane) => {
      setDraft((p) => ({ ...p, workPlane: plane }));
    },
    onSetAxisLock: (axis) => {
      setDraft((p) => ({ ...p, axisLock: axis }));
    },
    onStepDepth: (deltaMm) => {
      setDraft((p) => ({ ...p, depthMm: p.depthMm + deltaMm }));
    },
    onChangeCoord: setCoordAxis,
    onOpenCoordPad: openPad
      ? (axis) => {
          openPad(axis === 'x' ? 's3dX' : axis === 'y' ? 's3dY' : 's3dZ');
        }
      : undefined,
    onApplyConstraint: applyConstraint,
    onPlacePoint: () => {
      placeAt(coordsMm);
    },
    onFinishChain: finishChain,
    onFinishSketch,
  });
}

function createSketch3DBridge(
  runtime: AppRuntime,
  showToast: Sketch3DSessionDeps['showToast'],
): Sketch3DSessionBridge<Sketch3DFeatureModule> {
  return {
    getLoadedMod: getLoadedSketch3D,
    loadMod: loadSketch3D,
    setEventInterceptor: (fn: ((event: ToolEvent) => boolean) | null) => {
      runtime.setSketch3DEventInterceptor(fn);
    },
    screenPointToWorldRay: (ptPx, _cam, vp) =>
      screenPointToWorldRay(ptPx, runtime.store.getCamera(), vp),
    placePoint: ({ mod, sketch, activeToolId: tid, draft, pos, snapPointId }) =>
      placePoint3DInSketch({ runtime, mod, sketch, activeToolId: tid, draft, pos, snapPointId }),
    finishChain: ({ mod, sketch, activeToolId: tid, draft }) =>
      finishChain3DInSketch({ runtime, mod, sketch, activeToolId: tid, draft }),
    create3DSketch: () => {
      create3DSketch(runtime, { showToast });
    },
    applyConstraint: ({ mod, sketch, kind }) => {
      applyConstraint3DInSketch({ runtime, mod, sketch, kind, showToast });
    },
  };
}

/** App wrapper hosting the feature-owned lazy 3D Sketch session (`sketch3d-session`). */
export function useSketch3DSession(deps: Sketch3DSessionDeps): Sketch3DSession {
  const { runtime, doc, camera, viewport, uiMode, activeToolId, openMenu } = deps;
  const { showToast, onOpenPadField } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const bridge = useMemo(() => createSketch3DBridge(runtime, showToast), [runtime, showToast]);
  const core = useFeatureSketch3DSession({
    host,
    doc,
    camera,
    viewport,
    uiMode,
    activeToolId,
    openMenu,
    bridge,
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'sketch3d-session',
    featureId: 'sketch-3d',
    modeId: 'sketch',
    lazy: true,
    isActive: () => core.active,
  });

  const hudChrome = useMemo(() => {
    const onFinishSketch = isFeatureEnabled('drawMode')
      ? () => {
          if (core.draft.chainPointIds.length > 0 || core.draft.pendingPoints.length > 0) {
            core.finishChain();
          }
          finishActiveSketch(runtime);
        }
      : undefined;
    return renderSketch3DHud({
      activeSketch: core.activeSketch,
      mod: core.mod,
      draft: core.draft,
      coordsMm: core.coordsMm,
      dof: core.dof,
      setDraft: core.setDraft,
      setCoordAxis: core.setCoordAxis,
      onOpenPadField,
      placeAt: core.placeAt,
      finishChain: core.finishChain,
      onFinishSketch,
      applyConstraint: core.applyConstraint,
    });
  }, [core, onOpenPadField, runtime]);

  return {
    active: core.active,
    previewLinework: core.previewLinework,
    hudChrome,
    start3DSketch: core.start3DSketch,
    padBridge: core.padBridge,
  };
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
