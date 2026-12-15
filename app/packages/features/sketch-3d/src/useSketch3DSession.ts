import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  is3DSketch,
  type CameraState,
  type FeatureHostContext,
  type NodeId,
  type ProjectDocument,
  type Sketch3DConstraintKind,
  type SketchNode,
  type ToolEvent,
  type Vec3Mm,
} from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type { AxisLock, Sketch3DToolDraft, WorkPlaneOrientation, WorkRay3D } from './tools3d';

export type Sketch3DPadBridge = {
  readonly isActive: () => boolean;
  readonly getFieldKeys: () => readonly string[];
  readonly getSpec: (key: string) => {
    readonly key: string;
    readonly label: string;
    readonly unit: 'mm';
    readonly precision: number;
    readonly initialValue: number;
    readonly allowNegative: boolean;
  } | null;
  readonly applyValue: (key: string, value: number) => void;
};

export type Sketch3DPreviewLinework = {
  readonly lines: readonly {
    readonly start: Vec3Mm;
    readonly end: Vec3Mm;
    readonly dashed?: boolean | undefined;
  }[];
  readonly polylines: readonly {
    readonly points: readonly Vec3Mm[];
    readonly closed?: boolean | undefined;
  }[];
};

export type Sketch3DFeatureModuleShape = {
  readonly resolvePointOnWorkPlane: (args: {
    readonly ray: WorkRay3D;
    readonly orientation: WorkPlaneOrientation;
    readonly anchorMm: Vec3Mm;
    readonly depthMm: number;
    readonly axisLock: AxisLock;
  }) => Vec3Mm | null;
  readonly findNearestSketchPoint3D: (
    sketch: SketchNode,
    point: Vec3Mm,
    radiusMm: number,
  ) => { readonly id: NodeId; readonly point: Vec3Mm } | null;
  readonly cycleWorkPlane: (cur: WorkPlaneOrientation) => WorkPlaneOrientation;
  readonly estimateSketch3DDof: (sketch: SketchNode) => number;
  readonly build3DPreviewLinework: (
    draft: Sketch3DToolDraft,
    activeToolId: string | null,
  ) => Sketch3DPreviewLinework | null;
};

export type Sketch3DSessionBridge<TMod extends Sketch3DFeatureModuleShape> = {
  readonly getLoadedMod: () => TMod | null;
  readonly loadMod: () => Promise<TMod>;
  readonly setEventInterceptor: (fn: ((event: ToolEvent) => boolean) | null) => void;
  readonly screenPointToWorldRay: (
    pt: { readonly x: number; readonly y: number },
    camera: CameraState,
    viewport: { readonly width: number; readonly height: number },
  ) => WorkRay3D;
  readonly placePoint: (args: {
    readonly mod: TMod;
    readonly sketch: SketchNode;
    readonly activeToolId: string | null;
    readonly draft: Sketch3DToolDraft;
    readonly pos: Vec3Mm;
    readonly snapPointId: NodeId | null;
  }) => Sketch3DToolDraft;
  readonly finishChain: (args: {
    readonly mod: TMod;
    readonly sketch: SketchNode;
    readonly activeToolId: string | null;
    readonly draft: Sketch3DToolDraft;
  }) => Sketch3DToolDraft;
  readonly create3DSketch: () => void;
  readonly applyConstraint: (args: {
    readonly mod: TMod;
    readonly sketch: SketchNode;
    readonly kind: Sketch3DConstraintKind | 'fix' | 'perpendicular';
  }) => void;
};

type Live3DStateRef<TMod extends Sketch3DFeatureModuleShape> = {
  readonly current: {
    readonly activeSketch: SketchNode | null;
    readonly mod: TMod | null;
    readonly draft: Sketch3DToolDraft;
    readonly coordsMm: Vec3Mm;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly activeToolId: string | null;
    readonly openMenu: OpenMenuKind;
  };
};

function initialDraft3D(): Sketch3DToolDraft {
  return {
    workPlane: 'XY',
    axisLock: 'free',
    depthMm: 0,
    anchorMm: { x: 0, y: 0, z: 0 },
    chainPointIds: [],
    pendingPoints: [],
    hoverMm: null,
    hoveredSnapPointId: null,
  };
}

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

function useSketch3DPointerInterceptor<TMod extends Sketch3DFeatureModuleShape>(args: {
  readonly active: boolean;
  readonly bridge: Sketch3DSessionBridge<TMod>;
  readonly stateRef: Live3DStateRef<TMod>;
  readonly setDraft: Dispatch<SetStateAction<Sketch3DToolDraft>>;
  readonly setCoordsMm: Dispatch<SetStateAction<Vec3Mm>>;
  readonly manualCoordsRef: { current: boolean };
  readonly placeAt: (pos: Vec3Mm, snapPointId?: NodeId | null) => void;
  readonly finishChain: () => void;
}): void {
  const { active, bridge, stateRef, setDraft, setCoordsMm, manualCoordsRef, placeAt, finishChain } =
    args;
  useEffect(() => {
    if (!active) {
      bridge.setEventInterceptor(null);
      return;
    }
    bridge.setEventInterceptor((event: ToolEvent) => {
      const cur = stateRef.current;
      if (!cur.activeSketch || !cur.mod || cur.openMenu !== 'none') return false;
      if (!isDraw3DTool(cur.activeToolId)) return false;
      if (event.kind === 'hoverEnd') {
        setDraft((p) => ({ ...p, hoverMm: null, hoveredSnapPointId: null }));
        return false;
      }
      if (event.kind !== 'hover' && event.kind !== 'tap' && event.kind !== 'doubleTap')
        return false;
      const ray = bridge.screenPointToWorldRay(event.position, cur.camera, cur.viewport);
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
      bridge.setEventInterceptor(null);
    };
  }, [active, bridge, finishChain, manualCoordsRef, placeAt, setCoordsMm, setDraft, stateRef]);
}

function useSketch3DShortcuts<TMod extends Sketch3DFeatureModuleShape>(args: {
  readonly active: boolean;
  readonly stateRef: Live3DStateRef<TMod>;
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
        if (cur.activeToolId === 'sketch.spline' && cur.draft.pendingPoints.length >= 2)
          finishChain();
        else placeAt(cur.coordsMm);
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

function useSketch3DCoreState<TMod extends Sketch3DFeatureModuleShape>(deps: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly activeToolId: string | null;
  readonly openMenu: OpenMenuKind;
  readonly bridge: Sketch3DSessionBridge<TMod>;
}) {
  const activeSketchRaw = deps.doc.activeSketchId
    ? deps.doc.nodes[deps.doc.activeSketchId]
    : undefined;
  const activeSketch =
    deps.uiMode === 'sketch' && is3DSketch(activeSketchRaw) ? activeSketchRaw : null;
  const active = activeSketch !== null;
  const [mod, setMod] = useState<TMod | null>(() => deps.bridge.getLoadedMod());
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
    void deps.bridge
      .loadMod()
      .then((loaded) => {
        if (alive) setMod(loaded);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [active, deps.bridge, mod]);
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

function useSketch3DPadBridge<TMod extends Sketch3DFeatureModuleShape>(
  stateRef: Live3DStateRef<TMod>,
  setCoordAxis: (axis: 'x' | 'y' | 'z', value: number) => void,
): Sketch3DPadBridge {
  return useMemo<Sketch3DPadBridge>(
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

function useSketch3DDraftActions<TMod extends Sketch3DFeatureModuleShape>(
  st: ReturnType<typeof useSketch3DCoreState<TMod>>,
  bridge: Sketch3DSessionBridge<TMod>,
) {
  const placeAt = useCallback(
    (pos: Vec3Mm, snapPointId: NodeId | null = null) => {
      const cur = st.stateRef.current;
      if (!cur.activeSketch || !cur.mod) return;
      st.manualCoordsRef.current = false;
      st.setDraft(
        bridge.placePoint({
          mod: cur.mod,
          sketch: cur.activeSketch,
          activeToolId: cur.activeToolId,
          draft: cur.draft,
          pos,
          snapPointId,
        }),
      );
      st.setCoordsMm(pos);
    },
    [bridge, st],
  );
  const finishChain = useCallback(() => {
    const cur = st.stateRef.current;
    if (!cur.activeSketch || !cur.mod) return;
    st.setDraft(
      bridge.finishChain({
        mod: cur.mod,
        sketch: cur.activeSketch,
        activeToolId: cur.activeToolId,
        draft: cur.draft,
      }),
    );
  }, [bridge, st]);
  const setCoordAxis = useCallback(
    (axis: 'x' | 'y' | 'z', value: number) => {
      st.manualCoordsRef.current = true;
      st.setCoordsMm((prev) => ({ ...prev, [axis]: value }));
    },
    [st],
  );
  return { placeAt, finishChain, setCoordAxis };
}

/** Feature-owned 3D Sketch session hook consuming `FeatureHostContext`. */
export function useSketch3DSession<TMod extends Sketch3DFeatureModuleShape>(deps: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly activeToolId: string | null;
  readonly openMenu: OpenMenuKind;
  readonly bridge: Sketch3DSessionBridge<TMod>;
}) {
  const { activeToolId, bridge } = deps;
  const st = useSketch3DCoreState(deps);
  const { placeAt, finishChain, setCoordAxis } = useSketch3DDraftActions(st, bridge);
  useSketch3DPointerInterceptor({
    active: st.active,
    bridge,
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
  const padBridge = useSketch3DPadBridge(st.stateRef, setCoordAxis);
  const dof = useMemo(
    () => (st.activeSketch && st.mod ? st.mod.estimateSketch3DDof(st.activeSketch) : 0),
    [st.activeSketch, st.mod],
  );
  const previewLinework = useMemo(
    () => (st.active && st.mod ? st.mod.build3DPreviewLinework(st.draft, activeToolId) : null),
    [st.active, activeToolId, st.draft, st.mod],
  );
  const applyConstraint = useCallback(
    (kind: Sketch3DConstraintKind | 'fix' | 'perpendicular') => {
      if (!st.activeSketch || !st.mod) return;
      bridge.applyConstraint({ mod: st.mod, sketch: st.activeSketch, kind });
    },
    [bridge, st.activeSketch, st.mod],
  );
  return {
    active: st.active,
    activeSketch: st.activeSketch,
    mod: st.mod,
    draft: st.draft,
    coordsMm: st.coordsMm,
    dof,
    setDraft: st.setDraft,
    setCoordAxis,
    placeAt,
    finishChain,
    applyConstraint,
    previewLinework,
    start3DSketch: bridge.create3DSketch,
    padBridge,
  };
}
