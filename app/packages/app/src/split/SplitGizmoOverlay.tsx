import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import type { CameraState, DisplayUnit } from '@3da/core';
import type { SplitDraft } from '../../../features/split/src/manifest';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { getLoadedWorldView } from '../world/worldViewLoader';
import {
  formatReadoutText,
  projectSplitGizmoGeometry,
  type ActiveHandleKind,
  type Pt,
} from './splitGizmoGeometry';
import { createGizmoDragHandlers, type DragSession } from './splitGizmoHandlers';
import type { SplitPlaneVisual } from './splitPlaneVisual';

export type SplitGizmoOverlayProps = {
  readonly visual: SplitPlaneVisual;
  readonly draft: SplitDraft;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly isTouch?: boolean | undefined;
  readonly onUpdateDraft: (patch: Partial<SplitDraft>) => void;
};

function GizmoHandle(args: {
  readonly testId: string;
  readonly pt: Pt;
  readonly isActive: boolean;
  readonly visR: number;
  readonly hitR: number;
  readonly color: string;
  readonly strokeW: number;
  readonly title: string;
  readonly onPointerDown: (e: ReactPointerEvent<SVGCircleElement>) => void;
  readonly onPointerMove: (e: ReactPointerEvent<SVGElement>) => void;
  readonly onPointerUp: (e: ReactPointerEvent<SVGElement>) => void;
}): ReactElement {
  return (
    <>
      <circle
        cx={args.pt.x}
        cy={args.pt.y}
        r={args.isActive ? args.visR + 1.5 : args.visR}
        fill={args.isActive ? '#ffd166' : args.color}
        stroke="#0d1f20"
        strokeWidth={args.strokeW}
      />
      <circle
        data-testid={args.testId}
        data-gizmo-handle="true"
        cx={args.pt.x}
        cy={args.pt.y}
        r={args.hitR}
        fill="transparent"
        style={{ pointerEvents: 'auto', cursor: 'grab', touchAction: 'none' }}
        onPointerDown={args.onPointerDown}
        onPointerMove={args.onPointerMove}
        onPointerUp={args.onPointerUp}
        onPointerCancel={args.onPointerUp}
        onLostPointerCapture={args.onPointerUp}
      >
        <title>{args.title}</title>
      </circle>
    </>
  );
}

function GizmoReadoutChip(args: {
  readonly active: ActiveHandleKind | null;
  readonly anchor: Pt | null;
  readonly draft: SplitDraft;
  readonly displayUnit: DisplayUnit;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement | null {
  if (!args.active || !args.anchor) return null;
  const text = formatReadoutText(args.active, args.draft, args.displayUnit);
  const left = Math.max(96, Math.min(args.anchor.x + 16, Math.max(96, args.viewport.width - 230)));
  const top = Math.max(54, Math.min(args.anchor.y - 26, Math.max(54, args.viewport.height - 96)));
  return (
    <div className="move-readout-chip" data-testid="split-gizmo-readout" style={{ left, top }}>
      <span className="move-readout-chip__axis">{text.label}</span>
      <span>{text.value}</span>
    </div>
  );
}

function buildHandleSpecs(
  geom: ReturnType<typeof projectSplitGizmoGeometry>,
  visR: number,
  handlers: ReturnType<typeof createGizmoDragHandlers>,
) {
  return [
    {
      kind: 'offset-pos' as const,
      testId: 'split-gizmo-offset-handle',
      pt: geom.pos2d,
      r: visR,
      color: '#ff8a3d',
      w: 2,
      title: 'Drag along normal to move cutting plane',
      down: (e: ReactPointerEvent<SVGCircleElement>) => {
        handlers.onStartOffset('offset-pos', e);
      },
    },
    {
      kind: 'offset-neg' as const,
      testId: 'split-gizmo-offset-neg-handle',
      pt: geom.neg2d,
      r: visR,
      color: '#ff8a3d',
      w: 2,
      title: 'Drag along normal to move cutting plane',
      down: (e: ReactPointerEvent<SVGCircleElement>) => {
        handlers.onStartOffset('offset-neg', e);
      },
    },
    {
      kind: 'tilt-u' as const,
      testId: 'split-gizmo-tilt-u-handle',
      pt: geom.uGrip2d,
      r: visR - 1,
      color: '#e5534b',
      w: 1.8,
      title: 'Drag to tilt cutting plane (Tilt U)',
      down: (e: ReactPointerEvent<SVGCircleElement>) => {
        handlers.onStartTilt('tilt-u', e);
      },
    },
    {
      kind: 'tilt-v' as const,
      testId: 'split-gizmo-tilt-v-handle',
      pt: geom.vGrip2d,
      r: visR - 1,
      color: '#57ab5a',
      w: 1.8,
      title: 'Drag to tilt cutting plane (Tilt V)',
      down: (e: ReactPointerEvent<SVGCircleElement>) => {
        handlers.onStartTilt('tilt-v', e);
      },
    },
  ];
}

function SplitGizmoSvg(args: {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly geom: ReturnType<typeof projectSplitGizmoGeometry>;
  readonly active: ActiveHandleKind | null;
  readonly isTouch: boolean | undefined;
  readonly handlers: ReturnType<typeof createGizmoDragHandlers>;
}): ReactElement {
  const { viewport, geom, active, isTouch, handlers } = args;
  const { center2d, pos2d, neg2d, uArcPts, vArcPts } = geom;
  const hitR = isTouch ? 22 : 14;
  const visR = isTouch ? 10 : 7;
  const toPath = (pts: readonly Pt[]) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const specs = buildHandleSpecs(geom, visR, handlers);
  return (
    <svg
      width={viewport.width}
      height={viewport.height}
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}
    >
      <line
        x1={neg2d.x}
        y1={neg2d.y}
        x2={pos2d.x}
        y2={pos2d.y}
        stroke="#ff8a3d"
        strokeWidth={2.4}
        strokeDasharray={active === 'offset-pos' || active === 'offset-neg' ? undefined : '5 3'}
      />
      <path
        d={toPath(uArcPts)}
        fill="none"
        stroke="#e5534b"
        strokeWidth={active === 'tilt-u' ? 3.2 : 2.2}
        strokeLinecap="round"
      />
      <path
        d={toPath(vArcPts)}
        fill="none"
        stroke="#57ab5a"
        strokeWidth={active === 'tilt-v' ? 3.2 : 2.2}
        strokeLinecap="round"
      />
      <circle
        cx={center2d.x}
        cy={center2d.y}
        r={4.5}
        fill="#ffffff"
        stroke="#2ec4c6"
        strokeWidth={2}
      />
      {specs.map((s) => (
        <GizmoHandle
          key={s.testId}
          testId={s.testId}
          pt={s.pt}
          isActive={active === s.kind}
          visR={s.r}
          hitR={hitR}
          color={s.color}
          strokeW={s.w}
          title={s.title}
          onPointerDown={s.down}
          onPointerMove={handlers.onMove}
          onPointerUp={handlers.onEnd}
        />
      ))}
    </svg>
  );
}

/** Interactive 3D SVG gizmo overlay for sliding Split Offset along the normal and tilting U / V. */
export function SplitGizmoOverlay(props: SplitGizmoOverlayProps): ReactElement | null {
  const [active, setActive] = useState<ActiveHandleKind | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const lockRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      const release = lockRef.current;
      lockRef.current = null;
      release?.();
    },
    [],
  );
  const liveCamera = useLiveOverlayCamera(props.camera);
  const mod = getLoadedWorldView();
  if (!mod) return null;

  const { visual, draft, viewport, displayUnit, isTouch, onUpdateDraft } = props;
  const geom = projectSplitGizmoGeometry({ mod, visual, camera: liveCamera, viewport });
  if (!geom.center2d.visible) return null;

  const handlers = createGizmoDragHandlers({
    mod,
    visual,
    draft,
    camera: liveCamera,
    viewport,
    geom,
    dragRef,
    lockRef,
    setActive,
    onUpdateDraft,
  });
  const anchor =
    active === 'offset-pos'
      ? geom.pos2d
      : active === 'offset-neg'
        ? geom.neg2d
        : active === 'tilt-u'
          ? geom.uGrip2d
          : active === 'tilt-v'
            ? geom.vGrip2d
            : null;

  return (
    <div
      data-testid="split-gizmo-overlay"
      data-offset-mm={String(draft.offsetMm)}
      data-tilt-u-deg={String(draft.tiltUDeg)}
      data-tilt-v-deg={String(draft.tiltVDeg)}
      data-center-x={String(Math.round(geom.center2d.x))}
      data-center-y={String(Math.round(geom.center2d.y))}
      data-pos-x={String(Math.round(geom.pos2d.x))}
      data-pos-y={String(Math.round(geom.pos2d.y))}
      data-neg-x={String(Math.round(geom.neg2d.x))}
      data-neg-y={String(Math.round(geom.neg2d.y))}
      data-tilt-u-x={String(Math.round(geom.uGrip2d.x))}
      data-tilt-u-y={String(Math.round(geom.uGrip2d.y))}
      data-tilt-v-x={String(Math.round(geom.vGrip2d.x))}
      data-tilt-v-y={String(Math.round(geom.vGrip2d.y))}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 7 }}
    >
      <SplitGizmoSvg
        viewport={viewport}
        geom={geom}
        active={active}
        isTouch={isTouch}
        handlers={handlers}
      />
      <GizmoReadoutChip
        active={active}
        anchor={anchor}
        draft={draft}
        displayUnit={displayUnit}
        viewport={viewport}
      />
    </div>
  );
}
