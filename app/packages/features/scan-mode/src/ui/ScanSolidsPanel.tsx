import type { ReactElement } from 'react';
import type { ScanBuildKind, ScanJoinKind, ScanSolidsChromeProps } from '../scanSolidTypes';
import { SolidsCarryTabFields } from './ScanSolidsCarrySections';
import { SolidsReliefTabFields } from './ScanSolidsReliefSection';
import { BuildExtrudeRevolveFields, BuildMountFields, JoinTabFields } from './ScanSolidsSections';
import './scanPanels.css';

const BUILD_OPS: readonly { readonly id: ScanBuildKind; readonly label: string }[] = [
  { id: 'extrude', label: 'Extrude' },
  { id: 'revolve', label: 'Revolve' },
  { id: 'hole', label: 'Hole' },
  { id: 'slot', label: 'Slot' },
  { id: 'boss', label: 'Boss' },
];

const JOIN_OPS: readonly { readonly id: ScanJoinKind; readonly label: string }[] = [
  { id: 'bridge', label: 'Bridge' },
  { id: 'loft', label: 'Loft' },
  { id: 'fillet', label: 'Fillet' },
];

function SolidsHeader(props: { readonly onClose: () => void }): ReactElement {
  return (
    <div className="scan-panel__hd">
      <h3 className="scan-panel__title">Scan · Solids</h3>
      <button
        type="button"
        className="scan-layer__chip"
        aria-label="Close Scan Solids panel"
        data-testid="scan-solids-close"
        onClick={props.onClose}
      >
        ✕
      </button>
    </div>
  );
}

function SolidsTabs(props: {
  readonly tab: ScanSolidsChromeProps['tab'];
  readonly onChangeTab: ScanSolidsChromeProps['onChangeTab'];
}): ReactElement {
  return (
    <div className="scan-panel__seg" role="tablist" aria-label="Solids section">
      <button
        type="button"
        role="tab"
        aria-selected={props.tab === 'build'}
        className={`scan-panel__segbtn${props.tab === 'build' ? ' scan-panel__segbtn--active' : ''}`}
        data-testid="scan-solids-tab-build"
        onClick={() => {
          props.onChangeTab('build');
        }}
      >
        Build
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={props.tab === 'join'}
        className={`scan-panel__segbtn${props.tab === 'join' ? ' scan-panel__segbtn--active' : ''}`}
        data-testid="scan-solids-tab-join"
        onClick={() => {
          props.onChangeTab('join');
        }}
      >
        Join
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={props.tab === 'carry'}
        className={`scan-panel__segbtn${props.tab === 'carry' ? ' scan-panel__segbtn--active' : ''}`}
        data-testid="scan-solids-tab-carry"
        onClick={() => {
          props.onChangeTab('carry');
        }}
      >
        Parts+
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={props.tab === 'relief'}
        className={`scan-panel__segbtn${props.tab === 'relief' ? ' scan-panel__segbtn--active' : ''}`}
        data-testid="scan-solids-tab-relief"
        onClick={() => {
          props.onChangeTab('relief');
        }}
      >
        Relief
      </button>
    </div>
  );
}

function SolidsBuildBody(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__seg" role="group" aria-label="Build solid operation">
        {BUILD_OPS.map((op) => (
          <button
            key={op.id}
            type="button"
            className={`scan-panel__segbtn${p.buildKind === op.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-solids-build-${op.id}`}
            onClick={() => {
              p.onChangeBuildKind(op.id);
            }}
          >
            {op.label}
          </button>
        ))}
      </div>
      {p.buildKind === 'extrude' || p.buildKind === 'revolve' ? (
        <BuildExtrudeRevolveFields {...p} />
      ) : (
        <BuildMountFields {...p} />
      )}
    </>
  );
}

function SolidsJoinBody(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__seg" role="group" aria-label="Join and finish operation">
        {JOIN_OPS.map((op) => (
          <button
            key={op.id}
            type="button"
            className={`scan-panel__segbtn${p.joinKind === op.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-solids-join-${op.id}`}
            onClick={() => {
              p.onChangeJoinKind(op.id);
            }}
          >
            {op.label}
          </button>
        ))}
      </div>
      <JoinTabFields {...p} />
    </>
  );
}

/** Scan Mode Solids panel (`F5.1`, `F5.3`, `F5.4`, `F5.6`–`F5.9`) emitting native Parts & mesh features. */
export function ScanSolidsPanel(props: ScanSolidsChromeProps): ReactElement {
  const carryTool =
    props.p1?.carryKind === 'sweep' || props.p1?.carryKind === 'pipe'
      ? 'sweep'
      : props.p1?.carryKind === 'shell'
        ? 'shell'
        : props.p1?.carryKind === 'split'
          ? 'split'
          : props.p1?.carryKind === 'mirror'
            ? 'mirror-body'
            : props.p1?.patternMode === 'circular'
              ? 'circular-pattern'
              : 'pattern';
  const partsTool =
    props.tab === 'build'
      ? props.buildKind === 'slot' || props.buildKind === 'boss'
        ? 'extrude'
        : props.buildKind
      : props.tab === 'join'
        ? props.joinKind
        : carryTool;
  return (
    <section className="scan-panel" aria-label="Scan Solids" data-testid="scan-solids-panel">
      <SolidsHeader onClose={props.onClose} />
      <SolidsTabs tab={props.tab} onChangeTab={props.onChangeTab} />
      {props.tab === 'build' ? (
        <SolidsBuildBody {...props} />
      ) : props.tab === 'join' ? (
        <SolidsJoinBody {...props} />
      ) : props.tab === 'carry' ? (
        <SolidsCarryTabFields {...props} />
      ) : (
        <SolidsReliefTabFields {...props} />
      )}
      {props.lastStatus ? (
        <div className="scan-panel__badge" data-testid="scan-solids-status">
          {props.lastStatus}
        </div>
      ) : null}
      {props.lastError ? (
        <div className="scan-panel__error" data-testid="scan-solids-error">
          {props.lastError}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-solids-open-parts"
          onClick={() => {
            props.onOpenInParts(partsTool);
          }}
        >
          Open in Parts
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-solids-apply"
          disabled={props.busy}
          onClick={props.onApply}
        >
          Apply
        </button>
      </div>
    </section>
  );
}
