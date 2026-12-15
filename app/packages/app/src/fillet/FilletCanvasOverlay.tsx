import type { ReactElement } from 'react';
import type { CameraState, DisplayUnit } from '@3da/core';
import type { FilletDraft } from '../../../features/fillet/src/types';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import type { BodyMeshView } from '../model/rebuildController';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { filletLabelText, pickedEdgeSegments } from './filletOverlayGeometry';

type Viewport = { readonly width: number; readonly height: number };
type ScreenSeg = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

const BAND_COLOR = 'rgba(46, 196, 198, 0.42)';
const CORE_COLOR = '#2ec4c6';
const LABEL_BG = '#f29a38';

function projectEdges(
  draft: FilletDraft,
  meshes: readonly BodyMeshView[],
  camera: CameraState,
  viewport: Viewport,
): ScreenSeg[][] {
  const worldView = getLoadedWorldView();
  if (!worldView) return [];
  return pickedEdgeSegments(draft.edges, meshes).map((segs) =>
    segs.flatMap((seg) => {
      const a = worldView.projectWorldToScreen(seg.a, camera, viewport);
      const b = worldView.projectWorldToScreen(seg.b, camera, viewport);
      return a.visible && b.visible ? [{ x1: a.x, y1: a.y, x2: b.x, y2: b.y }] : [];
    }),
  );
}

function labelAnchor(edges: readonly ScreenSeg[][]): { x: number; y: number } | null {
  let best: ScreenSeg | null = null;
  let bestLen = -1;
  for (const seg of edges[0] ?? []) {
    const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
    if (len > bestLen) {
      best = seg;
      bestLen = len;
    }
  }
  return best ? { x: (best.x1 + best.x2) / 2, y: (best.y1 + best.y2) / 2 } : null;
}

/** Turquoise preview bands on the picked edges and the orange size label (frame `solid-07`). */
export function FilletCanvasOverlay(props: {
  readonly draft: FilletDraft;
  readonly meshes: readonly BodyMeshView[];
  readonly camera: CameraState;
  readonly viewport: Viewport;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
}): ReactElement | null {
  const { viewport } = props;
  const camera = useLiveOverlayCamera(props.camera);
  const edges = projectEdges(props.draft, props.meshes, camera, viewport);
  const segs = edges.flat();
  if (segs.length === 0) return null;
  const anchor = labelAnchor(edges);
  const text = filletLabelText(props.draft, props.displayUnit, props.displayPrecision);
  return (
    <div
      data-testid="fillet-canvas-overlay"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 7,
      }}
    >
      <svg width={viewport.width} height={viewport.height} data-testid="fillet-edge-bands">
        {segs.map((s, i) => (
          <line
            key={`b${String(i)}`}
            {...s}
            stroke={BAND_COLOR}
            strokeWidth={12}
            strokeLinecap="round"
          />
        ))}
        {segs.map((s, i) => (
          <line
            key={`c${String(i)}`}
            {...s}
            stroke={CORE_COLOR}
            strokeWidth={2}
            strokeLinecap="round"
          />
        ))}
      </svg>
      {anchor ? (
        <div
          data-testid="fillet-size-label"
          style={{
            position: 'absolute',
            left: Math.min(Math.max(8, anchor.x - 44), viewport.width - 120),
            top: Math.min(Math.max(8, anchor.y + 14), viewport.height - 36),
            background: LABEL_BG,
            color: '#1b1d20',
            font: '600 12px/1 Inter, system-ui, sans-serif',
            padding: '6px 10px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
          }}
        >
          {text}
        </div>
      ) : null}
    </div>
  );
}
