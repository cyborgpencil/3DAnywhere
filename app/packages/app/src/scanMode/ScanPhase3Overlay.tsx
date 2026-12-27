import type { ReactElement } from 'react';
import type { Vec3, Vec3Mm } from '@3da/core';
import type { ScanViewportOverlayState } from '../../../features/scan-mode/src/useScanAlignMeasureActions';
import type { ProjectedViewportPoint } from '../camera/ViewportOverlayLayer';

type ProjFn = (pt: Vec3Mm) => ProjectedViewportPoint | null;

const fmtCoord = (n: number) => n.toFixed(1);
const axisEnd = (origin: Vec3Mm, axis: Vec3, len = 24): Vec3Mm => ({
  x: origin.x + axis.x * len,
  y: origin.y + axis.y * len,
  z: origin.z + axis.z * len,
});

function ProjectedPhase3Line(props: {
  readonly a: Vec3Mm;
  readonly b: Vec3Mm;
  readonly color: string;
  readonly dashed?: boolean | undefined;
  readonly proj: ProjFn;
}): ReactElement | null {
  const pa = props.proj(props.a);
  const pb = props.proj(props.b);
  if (!pa?.visible || !pb?.visible) return null;
  return (
    <line
      x1={pa.x}
      y1={pa.y}
      x2={pb.x}
      y2={pb.y}
      stroke={props.color}
      strokeWidth={2}
      strokeDasharray={props.dashed ? '5 4' : undefined}
    />
  );
}

function Phase3Badge(props: {
  readonly testId: string;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly border: string;
}): ReactElement {
  return (
    <div
      data-testid={props.testId}
      data-screen-x={fmtCoord(props.x)}
      data-screen-y={fmtCoord(props.y)}
      style={{
        position: 'absolute',
        left: `${fmtCoord(props.x)}px`,
        top: `${fmtCoord(props.y)}px`,
        transform: 'translate(-50%, -50%)',
        padding: '2px 7px',
        borderRadius: '10px',
        background: 'rgba(18, 22, 27, 0.94)',
        border: `1px solid ${props.border}`,
        color: '#edf2f7',
        fontSize: '11px',
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      {props.label}
    </div>
  );
}

/** SVG lines for Phase 3 registration point pairs, cylinder axis preview, and clearance offset loops. */
export function Phase3OverlayLines(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement {
  const { state, proj } = props;
  return (
    <>
      {state.registerPairs?.map((pair) => (
        <ProjectedPhase3Line
          key={`rp-${pair.id}`}
          a={pair.movingPtMm}
          b={pair.fixedPtMm}
          color="#ff8a3d"
          dashed
          proj={proj}
        />
      ))}
      {state.primitivePreview?.kind === 'cylinder' ? (
        <ProjectedPhase3Line
          a={axisEnd(
            state.primitivePreview.originMm,
            state.primitivePreview.axis,
            -Math.max(12, state.primitivePreview.heightMm * 0.6),
          )}
          b={axisEnd(
            state.primitivePreview.originMm,
            state.primitivePreview.axis,
            Math.max(12, state.primitivePreview.heightMm * 0.6),
          )}
          color="#2ec4c6"
          proj={proj}
        />
      ) : null}
      {state.offsetLoops3D?.map((loop, li) => {
        const pts = loop
          .map((p) => proj(p))
          .filter((s): s is ProjectedViewportPoint => Boolean(s?.visible))
          .map((s) => `${fmtCoord(s.x)},${fmtCoord(s.y)}`)
          .join(' ');
        return pts ? (
          <polygon
            key={`off-loop-${String(li)}`}
            points={pts}
            fill="none"
            stroke="#ff8a3d"
            strokeWidth={1.8}
            strokeDasharray="5 3"
          />
        ) : null;
      })}
    </>
  );
}

/** Screen-space badges for Phase 3 registration pairs and fitted cylinder diameter readout. */
export function Phase3OverlayBadges(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement {
  const { state, proj } = props;
  const primCenter =
    state.primitivePreview?.kind === 'cylinder' ? proj(state.primitivePreview.originMm) : null;
  return (
    <>
      {state.registerPairs?.map((pair, idx) => {
        const pm = proj(pair.movingPtMm);
        const pf = proj(pair.fixedPtMm);
        return (
          <span key={`reg-pin-${pair.id}`}>
            {pm?.visible ? (
              <Phase3Badge
                testId={`scan-reg-pin-m${String(idx + 1)}`}
                x={pm.x}
                y={pm.y}
                label={`M${String(idx + 1)}`}
                border="#ff8a3d"
              />
            ) : null}
            {pf?.visible ? (
              <Phase3Badge
                testId={`scan-reg-pin-f${String(idx + 1)}`}
                x={pf.x}
                y={pf.y}
                label={`F${String(idx + 1)}`}
                border="#2ec4c6"
              />
            ) : null}
          </span>
        );
      })}
      {state.primitivePreview?.kind === 'cylinder' && primCenter?.visible ? (
        <Phase3Badge
          testId="scan-prim-center-pin"
          x={primCenter.x}
          y={primCenter.y}
          label={`Ø ${state.primitivePreview.diameterMm.toFixed(2)} mm`}
          border="#2ec4c6"
        />
      ) : null}
    </>
  );
}
