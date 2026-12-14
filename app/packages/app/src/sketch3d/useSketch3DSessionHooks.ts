import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactElement,
  type SetStateAction,
} from 'react';
import {
  is3DSketch,
  isFeatureEnabled,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type Sketch3DConstraintKind,
  type SketchNode,
  type ToolEvent,
  type Vec3Mm,
} from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type {
  AxisLock,
  Sketch3DToolDraft,
  WorkPlaneOrientation,
} from '../../../features/sketch-3d/src/index';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';
import { create3DSketch } from './create3DSketch';
import { screenPointToWorldRay } from './ray3d';
import { getLoadedSketch3D, loadSketch3D, type Sketch3DFeatureModule } from './sketch3dLoader';
import {
  applyConstraint3DInSketch,
  finishChain3DInSketch,
  initialDraft3D,
  placePoint3DInSketch,
} from './sketch3dSessionActions';

export type Live3DStateRef = {
  readonly current: {
    readonly activeSketch: SketchNode | null;
    readonly mod: Sketch3DFeatureModule | null;
    readonly draft: Sketch3DToolDraft;
    readonly coordsMm: Vec3Mm;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly activeToolId: string | null;
    readonly openMenu: OpenMenuKind;
  };
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function isDraw3DTool(toolId: string | null): boolean {
  return (
    toolId === 'sketch.line' ||
    toolId === 'sketch.node' ||
    toolId === 'sketch.arc' ||
    toolId === 'sketch.spline'
  );
}

export function useSketch3DPointerInterceptor(args: {
  readonly runtime: AppRuntime;
  readonly active: boolean;
  readonly stateRef: Live3DStateRef;
  readonly setDraft: Dispatch<SetStateAction<Sketch3DToolDraft>>;
  readonly setCoordsMm: Dispatch<SetStateAction<Vec3Mm>>;
  readonly manualCoordsRef: { current: boolean };
  readonly placeAt: (pos: Vec3Mm, snapPointId?: NodeId | null) => void;
  readonly finishChain: () => void;
}): void {
  const {
    runtime,
    active,
    stateRef,
    setDraft,
    setCoordsMm,
    manualCoordsRef,
    placeAt,
    finishChain,
  } = args;
  useEffect(() => {
    if (!active) {
      runtime.setSketch3DEventInterceptor(null);
      return;
    }
    runtime.setSketch3DEventInterceptor((event: ToolEvent) => {
      const cur = stateRef.current;
      if (!cur.activeSketch || !cur.mod || cur.openMenu !== 'none') return false;
      if (!isDraw3DTool(cur.activeToolId)) return false;
      if (event.kind === 'hoverEnd') {
        setDraft((p) => ({ ...p, hoverMm: null, hoveredSnapPointId: null }));
        return false;
      }
      if (event.kind !== 'hover' && event.kind !== 'tap' && event.kind !== 'doubleTap') {
        return false;
      }
      const ray = screenPointToWorldRay(event.position, cur.camera, cur.viewport);
      const hit = cur.mod.resolvePointOnWorkPlane({
        ray,
        orientation: cur.draft.workPlane,
        anchorMm: cur.draft.anchorMm,
        depthMm: cur.draft.depthMm,
        axisLock: cur.draft.axisLock,
      });
      if (!hit) return false;
      const snap = cur.mod.findNearestSketchPoint3D(cur.activeSketch, hit, 4);
      const resolved = snap ? snap.point : hit;
      const snapId = snap ? snap.id : null;
      if (event.kind === 'hover') {
        setDraft((p) => ({ ...p, hoverMm: resolved, hoveredSnapPointId: snapId }));
        if (!manualCoordsRef.current) setCoordsMm(resolved);
        return true;
      }
      if (event.kind === 'doubleTap' && cur.activeToolId === 'sketch.spline') {
        finishChain();
        return true;
      }
      placeAt(resolved, snapId);
      return true;
    });
    return () => {
      runtime.setSketch3DEventInterceptor(null);
    };
  }, [active, finishChain, manualCoordsRef, placeAt, runtime, setCoordsMm, setDraft, stateRef]);
}

export function useSketch3DShortcuts(args: {
  readonly active: boolean;
  readonly stateRef: Live3DStateRef;
  readonly setDraft: Dispatch<SetStateAction<Sketch3DToolDraft>>;
  readonly placeAt: (pos: Vec3Mm, snapPointId?: NodeId | null) => void;
  readonly finishChain: () => void;
}): void {
  const { active, stateRef, setDraft, placeAt, finishChain } = args;
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      const cur = stateRef.current;
      if (!cur.activeSketch || !cur.mod || cur.openMenu !== 'none') return;
      if (e.key === 'Enter' && (cur.draft.pendingPoints.length > 0 || isTypingTarget(e.target))) {
        e.preventDefault();
        if (cur.activeToolId === 'sketch.spline' && cur.draft.pendingPoints.length >= 2) {
          finishChain();
        } else {
          placeAt(cur.coordsMm);
        }
        return;
      }
      if (
        e.key === 'Escape' &&
        (cur.draft.chainPointIds.length > 0 || cur.draft.pendingPoints.length > 0)
      ) {
        e.preventDefault();
        e.stopPropagation();
        finishChain();
        return;
      }
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        setDraft((p) => ({
          ...p,
          workPlane: cur.mod ? cur.mod.cycleWorkPlane(p.workPlane) : 'XZ',
        }));
      } else if ('xyzXYZ'.includes(e.key) && e.key.length === 1) {
        e.preventDefault();
        const ax = e.key.toLowerCase() as 'x' | 'y' | 'z';
        setDraft((p) => ({ ...p, axisLock: p.axisLock === ax ? 'free' : ax }));
      } else if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        setDraft((p) => ({ ...p, depthMm: p.depthMm + (e.key === ']' ? 5 : -5) }));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [active, finishChain, placeAt, setDraft, stateRef]);
}

export function useSketch3DPadBridge(
  stateRef: Live3DStateRef,
  setCoordAxis: (axis: 'x' | 'y' | 'z', value: number) => void,
): CustomNumberPadBridge {
  return useMemo<CustomNumberPadBridge>(
    () => ({
      isActive: () => stateRef.current.activeSketch !== null,
      getFieldKeys: () => ['s3dX', 's3dY', 's3dZ'],
      getSpec: (key) => {
        if (key !== 's3dX' && key !== 's3dY' && key !== 's3dZ') return null;
        const axis = key === 's3dX' ? 'x' : key === 's3dY' ? 'y' : 'z';
        return {
          key,
          label: axis.toUpperCase(),
          unit: 'mm',
          precision: 2,
          initialValue: stateRef.current.coordsMm[axis],
          allowNegative: true,
        };
      },
      applyValue: (key, value) => {
        if (key === 's3dX') setCoordAxis('x', value);
        else if (key === 's3dY') setCoordAxis('y', value);
        else if (key === 's3dZ') setCoordAxis('z', value);
      },
    }),
    [setCoordAxis, stateRef],
  );
}

export function useSketch3DActions(args: {
  readonly runtime: AppRuntime;
  readonly stateRef: Live3DStateRef;
  readonly setDraft: Dispatch<SetStateAction<Sketch3DToolDraft>>;
  readonly setCoordsMm: Dispatch<SetStateAction<Vec3Mm>>;
  readonly manualCoordsRef: { current: boolean };
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, stateRef, setDraft, setCoordsMm, manualCoordsRef, showToast } = args;
  const placeAt = useCallback(
    (pos: Vec3Mm, snapPointId: NodeId | null = null) => {
      const cur = stateRef.current;
      if (!cur.activeSketch || !cur.mod) return;
      manualCoordsRef.current = false;
      setDraft(
        placePoint3DInSketch({
          runtime,
          mod: cur.mod,
          sketch: cur.activeSketch,
          activeToolId: cur.activeToolId,
          draft: cur.draft,
          pos,
          snapPointId,
        }),
      );
      setCoordsMm(pos);
    },
    [manualCoordsRef, runtime, setCoordsMm, setDraft, stateRef],
  );
  const finishChain = useCallback(() => {
    const cur = stateRef.current;
    if (!cur.activeSketch || !cur.mod) return;
    setDraft(
      finishChain3DInSketch({
        runtime,
        mod: cur.mod,
        sketch: cur.activeSketch,
        activeToolId: cur.activeToolId,
        draft: cur.draft,
      }),
    );
  }, [runtime, setDraft, stateRef]);
  const start3DSketch = useCallback(() => {
    create3DSketch(runtime, { showToast });
  }, [runtime, showToast]);
  return { placeAt, finishChain, start3DSketch };
}

export function useSketch3DCoreState(deps: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly activeToolId: string | null;
  readonly openMenu: OpenMenuKind;
}) {
  const activeSketchRaw = deps.doc.activeSketchId
    ? deps.doc.nodes[deps.doc.activeSketchId]
    : undefined;
  const activeSketch =
    isFeatureEnabled('sketch3d') && deps.uiMode === 'sketch' && is3DSketch(activeSketchRaw)
      ? activeSketchRaw
      : null;
  const active = activeSketch !== null;
  const [mod, setMod] = useState<Sketch3DFeatureModule | null>(() => getLoadedSketch3D());
  const [draft, setDraft] = useState<Sketch3DToolDraft>(initialDraft3D);
  const [coordsMm, setCoordsMm] = useState<Vec3Mm>({ x: 0, y: 0, z: 0 });
  const manualCoordsRef = useRef(false);
  const stateRef = useRef({
    activeSketch,
    mod,
    draft,
    coordsMm,
    camera: deps.camera,
    viewport: deps.viewport,
    activeToolId: deps.activeToolId,
    openMenu: deps.openMenu,
  });
  stateRef.current = {
    activeSketch,
    mod,
    draft,
    coordsMm,
    camera: deps.camera,
    viewport: deps.viewport,
    activeToolId: deps.activeToolId,
    openMenu: deps.openMenu,
  };
  useEffect(() => {
    if (!active || mod) return;
    let alive = true;
    void loadSketch3D()
      .then((loaded) => {
        if (alive) setMod(loaded);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [active, mod]);
  useEffect(() => {
    setDraft((prev) =>
      prev.chainPointIds.length === 0 && prev.pendingPoints.length === 0
        ? prev
        : { ...prev, chainPointIds: [], pendingPoints: [] },
    );
  }, [activeSketch?.id, deps.activeToolId]);
  return {
    active,
    activeSketch,
    mod,
    draft,
    setDraft,
    coordsMm,
    setCoordsMm,
    manualCoordsRef,
    stateRef,
  };
}

export function renderSketch3DHudElement(args: {
  readonly runtime: AppRuntime;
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
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement | null {
  const {
    runtime,
    activeSketch,
    mod,
    draft,
    coordsMm,
    dof,
    setDraft,
    setCoordAxis,
    onOpenPadField,
    placeAt,
    finishChain,
    showToast,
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
    onSetWorkPlane: (plane: WorkPlaneOrientation) => {
      setDraft((p) => ({ ...p, workPlane: plane }));
    },
    onSetAxisLock: (axis: AxisLock) => {
      setDraft((p) => ({ ...p, axisLock: axis }));
    },
    onStepDepth: (deltaMm: number) => {
      setDraft((p) => ({ ...p, depthMm: p.depthMm + deltaMm }));
    },
    onChangeCoord: setCoordAxis,
    onOpenCoordPad: onOpenPadField
      ? (axis) => {
          onOpenPadField(axis === 'x' ? 's3dX' : axis === 'y' ? 's3dY' : 's3dZ');
        }
      : undefined,
    onApplyConstraint: (kind: Sketch3DConstraintKind | 'fix' | 'perpendicular') => {
      applyConstraint3DInSketch({ runtime, mod, sketch: activeSketch, kind, showToast });
    },
    onPlacePoint: () => {
      placeAt(coordsMm);
    },
    onFinishChain: finishChain,
  });
}
