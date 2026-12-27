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

function ProjectedP6Line(props: {
  readonly a: Vec3Mm;
  readonly b: Vec3Mm;
  readonly color: string;
  readonly dashed?: boolean | undefined;
  readonly strokeWidth?: number | undefined;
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
      strokeWidth={props.strokeWidth ?? 1.8}
      strokeDasharray={props.dashed ? '5 4' : undefined}
    />
  );
}

function Phase6Badge(props: {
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
        transform: 'translate(-50%, -125%)',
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

function SymmetryPlaneLines(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement | null {
  const sym = props.state.symmetryPreview;
  if (!sym) return null;
  const { originMm: o, xAxis: x, yAxis: y, normal: n } = sym.plane;
  const half = sym.halfSpanMm ?? 22;
  const corner = (sx: number, sy: number): Vec3Mm => ({
    x: o.x + x.x * half * sx + y.x * half * sy,
    y: o.y + x.y * half * sx + y.y * half * sy,
    z: o.z + x.z * half * sx + y.z * half * sy,
  });
  const pts = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
    .map((p) => props.proj(p))
    .filter((s): s is ProjectedViewportPoint => Boolean(s?.visible))
    .map((s) => `${fmtCoord(s.x)},${fmtCoord(s.y)}`)
    .join(' ');
  return (
    <>
      {pts ? (
        <polygon
          points={pts}
          fill="rgba(46, 196, 198, 0.10)"
          stroke="#2ec4c6"
          strokeWidth={1.6}
          strokeDasharray="6 3"
        />
      ) : null}
      <ProjectedP6Line a={o} b={axisEnd(o, n, half * 0.7)} color="#ff8a3d" proj={props.proj} />
    </>
  );
}

function ExtendedPrimitiveLines(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement | null {
  const prim = props.state.primitivePreview;
  if (!prim) return null;
  if (prim.kind === 'cone') {
    const end = axisEnd(prim.originMm, prim.axis, Math.max(12, prim.heightMm * 0.6));
    return <ProjectedP6Line a={prim.apexMm} b={end} color="#2ec4c6" proj={props.proj} />;
  }
  if (prim.kind === 'torus') {
    const a = axisEnd(prim.centerMm, prim.axis, -Math.max(10, prim.majorRadiusMm * 0.7));
    const b = axisEnd(prim.centerMm, prim.axis, Math.max(10, prim.majorRadiusMm * 0.7));
    return <ProjectedP6Line a={a} b={b} color="#2ec4c6" proj={props.proj} />;
  }
  return null;
}

/** SVG geometry for Phase 6 symmetry planes, multi-sections, silhouettes, and extended primitives. */
export function Phase6OverlayLines(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement {
  const { state, proj } = props;
  const toPts = (arr: readonly Vec3[]) =>
    arr
      .map((p) => proj(p))
      .filter((s): s is ProjectedViewportPoint => Boolean(s?.visible))
      .map((s) => `${fmtCoord(s.x)},${fmtCoord(s.y)}`)
      .join(' ');
  return (
    <>
      <SymmetryPlaneLines state={state} proj={proj} />
      {state.multiSectionLoops3D?.map((loop, idx) => {
        const pts = toPts(loop);
        return pts ? (
          <polygon
            key={`ms-loop-${String(idx)}`}
            points={pts}
            fill="none"
            stroke="#2ec4c6"
            strokeWidth={1.6}
          />
        ) : null;
      })}
      {state.silhouetteLoops3D?.map((loop, idx) => {
        const pts = toPts(loop);
        return pts ? (
          <polygon
            key={`sil-loop-${String(idx)}`}
            points={pts}
            fill="none"
            stroke="#ff8a3d"
            strokeWidth={2}
            strokeDasharray="6 3"
          />
        ) : null;
      })}
      <ExtendedPrimitiveLines state={state} proj={proj} />
    </>
  );
}

/** Screen-space badges for Phase 6 symmetry plane, multi-section summary, and cone/sphere/torus fits. */
export function Phase6OverlayBadges(props: {
  readonly state: ScanViewportOverlayState;
  readonly proj: ProjFn;
}): ReactElement {
  const { state, proj } = props;
  const symOrigin = state.symmetryPreview ? proj(state.symmetryPreview.plane.originMm) : null;
  const msAnchor = state.multiSectionBadge ? proj(state.multiSectionBadge.anchorMm) : null;
  const prim = state.primitivePreview;
  const conePin = prim?.kind === 'cone' ? proj(prim.apexMm) : null;
  const spherePin = prim?.kind === 'sphere' ? proj(prim.centerMm) : null;
  const torusPin = prim?.kind === 'torus' ? proj(prim.centerMm) : null;
  return (
    <>
      {state.symmetryPreview && symOrigin?.visible ? (
        <Phase6Badge
          testId="scan-symmetry-badge"
          x={symOrigin.x}
          y={symOrigin.y}
          label={`Sym RMS ${state.symmetryPreview.rmsErrorMm.toFixed(2)} mm`}
          border="#2ec4c6"
        />
      ) : null}
      {state.symmetryPicks?.map((pt, idx) => {
        const p = proj(pt);
        return p?.visible ? (
          <Phase6Badge
            key={`sym-p-${String(idx)}`}
            testId={`scan-symmetry-pick-${String(idx + 1)}`}
            x={p.x}
            y={p.y}
            label={`S${String(idx + 1)}`}
            border="#ff8a3d"
          />
        ) : null;
      })}
      {state.multiSectionBadge && msAnchor?.visible ? (
        <Phase6Badge
          testId="scan-multisection-badge"
          x={msAnchor.x}
          y={msAnchor.y}
          label={state.multiSectionBadge.label}
          border="#2ec4c6"
        />
      ) : null}
      {prim?.kind === 'cone' && conePin?.visible ? (
        <Phase6Badge
          testId="scan-prim-cone-pin"
          x={conePin.x}
          y={conePin.y}
          label={`Cone ${prim.halfAngleDeg.toFixed(1)}°`}
          border="#2ec4c6"
        />
      ) : null}
      {prim?.kind === 'sphere' && spherePin?.visible ? (
        <Phase6Badge
          testId="scan-prim-sphere-pin"
          x={spherePin.x}
          y={spherePin.y}
          label={`Sphere Ø ${prim.diameterMm.toFixed(2)} mm`}
          border="#2ec4c6"
        />
      ) : null}
      {prim?.kind === 'torus' && torusPin?.visible ? (
        <Phase6Badge
          testId="scan-prim-torus-pin"
          x={torusPin.x}
          y={torusPin.y}
          label={`Torus R ${prim.majorRadiusMm.toFixed(1)} / r ${prim.minorRadiusMm.toFixed(1)}`}
          border="#2ec4c6"
        />
      ) : null}
    </>
  );
}
