import type { ReactElement } from 'react';
import type { SurfaceContinuity, SurfaceExtendEdge } from '../scanSurfaceOps';
import type { ScanSurfaceOpsMode, ScanSurfaceP1ChromeProps } from '../scanSurfaceTypes';
import { SurfaceNumberInput } from './ScanSurfaceTabs';

function ContinuityPills(props: {
  readonly value: SurfaceContinuity;
  readonly onChange: (c: SurfaceContinuity) => void;
}): ReactElement {
  return (
    <div className="scan-panel__row">
      <span>Continuity</span>
      <div className="scan-panel__seg">
        {(['G0', 'G1', 'G2'] as readonly SurfaceContinuity[]).map((c) => (
          <button
            key={c}
            type="button"
            className={`scan-panel__segbtn${props.value === c ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-surfops-cont-${c}`}
            onClick={() => {
              props.onChange(c);
            }}
          >
            {c === 'G0' ? 'Touch' : c === 'G1' ? 'Tang' : 'Smooth'}
          </button>
        ))}
      </div>
    </div>
  );
}

function ExtendFields(props: { readonly p1: ScanSurfaceP1ChromeProps }): ReactElement {
  const { p1 } = props;
  return (
    <>
      <div className="scan-panel__row">
        <span>Edge</span>
        <select
          className="scan-panel__select"
          data-testid="scan-surfops-extend-edge"
          value={p1.opsExtendEdge}
          onChange={(e) => {
            p1.onChangeOpsExtendEdge(e.target.value as SurfaceExtendEdge);
          }}
        >
          <option value="all">All edges</option>
          <option value="uMin">U min</option>
          <option value="uMax">U max</option>
          <option value="vMin">V min</option>
          <option value="vMax">V max</option>
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Dist (mm)</span>
        <SurfaceNumberInput
          value={p1.opsExtendMm}
          min={0.5}
          max={100}
          step={1}
          testId="scan-surfops-extend-mm"
          ariaLabel="Extend surface distance mm"
          onCommit={p1.onChangeOpsExtendMm}
        />
      </div>
    </>
  );
}

function OpsSubFields(props: {
  readonly p1: ScanSurfaceP1ChromeProps;
  readonly surfaceChoices: readonly { readonly id: string; readonly name: string }[];
  readonly sketch3dChoices: readonly { readonly id: string; readonly name: string }[];
}): ReactElement {
  const { p1, surfaceChoices, sketch3dChoices } = props;
  if (p1.opsMode === 'fill') {
    return (
      <div className="scan-panel__row">
        <span>Loop</span>
        <select
          className="scan-panel__select"
          data-testid="scan-surfops-fill-sketch"
          value={p1.opsFillSketchId ?? sketch3dChoices[0]?.id ?? ''}
          onChange={(e) => {
            p1.onChangeOpsFillSketchId(e.target.value || null);
          }}
        >
          {sketch3dChoices.length === 0 ? <option value="">Fallback sample ring</option> : null}
          {sketch3dChoices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
    );
  }
  if (p1.opsMode === 'extend') return <ExtendFields p1={p1} />;
  return (
    <>
      <div className="scan-panel__row">
        <span>Surface B</span>
        <select
          className="scan-panel__select"
          data-testid="scan-surfops-blend-target"
          value={p1.opsBlendTargetId ?? ''}
          onChange={(e) => {
            p1.onChangeOpsBlendTargetId(e.target.value || null);
          }}
        >
          {surfaceChoices.length === 0 ? <option value="">Create surface first</option> : null}
          {surfaceChoices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Bulge</span>
        <SurfaceNumberInput
          value={p1.opsBlendBulge}
          min={0}
          max={10}
          step={0.1}
          testId="scan-surfops-blend-bulge"
          ariaLabel="Blend bulge factor"
          onCommit={p1.onChangeOpsBlendBulge}
        />
      </div>
    </>
  );
}

/** F4.6 Fill, Extend, and Blend Surfaces tab with plain-language G0/G1/G2 continuity. */
export function ScanSurfaceOpsTab(props: {
  readonly p1: ScanSurfaceP1ChromeProps;
  readonly surfaceChoices: readonly { readonly id: string; readonly name: string }[];
  readonly sketch3dChoices: readonly { readonly id: string; readonly name: string }[];
  readonly selectedSurfaceId: string | null;
  readonly busy: boolean;
}): ReactElement {
  const { p1, surfaceChoices, sketch3dChoices, selectedSurfaceId, busy } = props;
  const canApply =
    p1.opsMode === 'fill'
      ? !busy
      : p1.opsMode === 'extend'
        ? Boolean(selectedSurfaceId) && !busy
        : surfaceChoices.length >= 2 && !busy;
  return (
    <div data-testid="scan-surfops-tab">
      <div className="scan-panel__row">
        <span>Op</span>
        <div className="scan-panel__seg">
          {(['fill', 'extend', 'blend'] as readonly ScanSurfaceOpsMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`scan-panel__segbtn${p1.opsMode === m ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-surfops-mode-${m}`}
              onClick={() => {
                p1.onChangeOpsMode(m);
              }}
            >
              {m === 'fill' ? 'Fill' : m === 'extend' ? 'Extend' : 'Blend'}
            </button>
          ))}
        </div>
      </div>
      <OpsSubFields p1={p1} surfaceChoices={surfaceChoices} sketch3dChoices={sketch3dChoices} />
      <ContinuityPills value={p1.opsContinuity} onChange={p1.onChangeOpsContinuity} />
      {p1.opsStatus ? (
        <div
          className="scan-panel__value"
          data-testid="scan-surfops-status"
          style={{ width: '100%', textAlign: 'center', margin: '6px 0' }}
        >
          {p1.opsStatus}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-surfops-apply"
          disabled={!canApply}
          onClick={p1.onApplySurfaceOp}
        >
          Apply {p1.opsMode === 'fill' ? 'Fill' : p1.opsMode === 'extend' ? 'Extend' : 'Blend'}
        </button>
      </div>
    </div>
  );
}
