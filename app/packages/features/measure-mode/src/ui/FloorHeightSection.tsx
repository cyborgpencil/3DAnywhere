import { useState, type ReactElement } from 'react';
import { computeFloorHeight, type FloorHeightResult } from '../floorHeight';
import type { MeasureHostPorts } from '../hostPorts';
import type { MeasureStore } from '../measureStore';
import type { MeasureEntry, MeasureState } from '../measureTypes';
import './measurePhase3.css';

export type FloorHeightSectionProps = {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function orderVerticalPair(a: { x: number; y: number }, b: { x: number; y: number }) {
  return a.y >= b.y ? ([a, b] as const) : ([b, a] as const);
}

function applyLastTwoLines(store: MeasureStore, p2pEntries: readonly MeasureEntry[]): void {
  const ref = p2pEntries[p2pEntries.length - 2];
  const tgt = p2pEntries[p2pEntries.length - 1];
  if (!ref?.points[0] || !ref.points[1] || !tgt?.points[0] || !tgt.points[1]) return;
  const [r0, r1] = orderVerticalPair(ref.points[0], ref.points[1]);
  const [t0, t1] = orderVerticalPair(tgt.points[0], tgt.points[1]);
  store.update((s) => ({
    ...s,
    floorHeightPicking: false,
    floorHeightPoints: [r0, r1, t0, t1],
    status: 'Floor height computed from last two Distance lines.',
  }));
}

function FloorHeightResultCard(props: {
  readonly result: FloorHeightResult;
  readonly hasPorts: boolean;
  readonly onSendParam: () => void;
}): ReactElement {
  const { result, hasPorts, onSendParam } = props;
  return (
    <div className="meas-p3-badge meas-p3-badge--match" data-testid="measure-floor-result">
      <div>Height: {result.heightMm.toFixed(2)} mm</div>
      <div>
        Ref {result.refPx.toFixed(1)} px | Target {result.targetPx.toFixed(1)} px
        {result.usedPerspective ? ` | Depth x${result.depthRatio.toFixed(2)}` : ''}
      </div>
      {hasPorts ? (
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-floor-send-param"
          onClick={onSendParam}
        >
          To Params
        </button>
      ) : null}
    </div>
  );
}

function FloorHeightInputs(props: {
  readonly store: MeasureStore;
  readonly state: MeasureState;
}): ReactElement {
  const { store, state } = props;
  return (
    <>
      <label className="meas-row">
        Ref height (mm)
        <input
          type="number"
          min="1"
          step="1"
          className="meas-input meas-input--small"
          data-testid="measure-floor-ref-mm"
          value={state.floorRefHeightMm}
          onChange={(e) => {
            const v = Number(e.target.value);
            store.update((s) => ({
              ...s,
              floorRefHeightMm: Number.isFinite(v) && v > 0 ? v : s.floorRefHeightMm,
            }));
          }}
        />
      </label>
      <label className="meas-row meas-row--check">
        Perspective (horizon)
        <input
          type="checkbox"
          data-testid="measure-floor-perspective"
          checked={state.floorUsePerspective}
          onChange={(e) => {
            store.update((s) => ({ ...s, floorUsePerspective: e.target.checked }));
          }}
        />
      </label>
    </>
  );
}

function FloorHeightBody(props: {
  readonly store: MeasureStore;
  readonly state: MeasureState;
  readonly result: FloorHeightResult | null;
  readonly p2pEntries: readonly MeasureEntry[];
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { store, state, result, p2pEntries, ports, onToast } = props;
  const canUseLines = p2pEntries.length >= 2;
  return (
    <div className="meas-subcard__body">
      <FloorHeightInputs store={store} state={state} />
      <div className="meas-actions">
        <button
          type="button"
          className={`meas-btn${state.floorHeightPicking ? ' meas-btn--on' : ''}`}
          data-testid="measure-floor-pick"
          disabled={!state.photo}
          title={state.photo ? 'Pick ref base/top, then target base/top' : 'Open a photo first'}
          onClick={() => {
            store.update((s) => ({
              ...s,
              floorHeightPicking: !s.floorHeightPicking,
              floorHeightPoints: s.floorHeightPicking ? s.floorHeightPoints : [],
              status: s.floorHeightPicking
                ? 'Floor height picking cancelled.'
                : 'Pick reference floor base (1/4).',
            }));
          }}
        >
          {state.floorHeightPicking
            ? `Picking (${state.floorHeightPoints.length.toString()}/4)`
            : 'Pick 4 points'}
        </button>
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-floor-use-lines"
          disabled={!canUseLines}
          title={
            canUseLines
              ? 'Use the last two Distance lines as reference and target'
              : 'Measure 2 Distance lines first'
          }
          onClick={() => {
            applyLastTwoLines(store, p2pEntries);
          }}
        >
          Use 2 lines
        </button>
      </div>
      {result ? (
        <FloorHeightResultCard
          result={result}
          hasPorts={Boolean(ports)}
          onSendParam={() => {
            if (!ports) return;
            ports.params.set('floor_height', result.heightMm);
            onToast(`Saved floor_height = ${result.heightMm.toFixed(2)} mm`, 'success');
          }}
        />
      ) : null}
    </div>
  );
}

/** Height of a vertical target standing on the same floor plane as a known-height reference. */
export function FloorHeightSection(props: FloorHeightSectionProps): ReactElement {
  const { store, state, ports, onToast } = props;
  const [open, setOpen] = useState(false);

  const pts = state.floorHeightPoints;
  const horizonY =
    state.floorUsePerspective && state.photo ? Math.max(0, state.photo.height * 0.15) : null;
  const result =
    pts.length === 4 && pts[0] && pts[1] && pts[2] && pts[3]
      ? computeFloorHeight({
          refBase: pts[0],
          refTop: pts[1],
          refHeightMm: state.floorRefHeightMm,
          targetBase: pts[2],
          targetTop: pts[3],
          horizonY,
        })
      : null;
  const p2pEntries = state.entries.filter((e) => e.tool === 'p2p' && e.points.length >= 2);

  return (
    <div className="meas-subcard" data-testid="measure-floor-height-section">
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-floor-height-toggle"
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        {open ? 'Hide floor height' : 'Floor reference height...'}
      </button>
      {open ? (
        <FloorHeightBody
          store={store}
          state={state}
          result={result}
          p2pEntries={p2pEntries}
          ports={ports}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}
