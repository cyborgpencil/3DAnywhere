import type { ReactElement } from 'react';
import type { BasePlaneName } from '@3da/core';
import type {
  ScanCarryKind,
  ScanSolidsChromeProps,
  ScanSolidsP1ChromeSlice,
} from '../scanSolidTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

const CARRY_ROW_1: readonly { readonly id: ScanCarryKind; readonly label: string }[] = [
  { id: 'sweep', label: 'Sweep' },
  { id: 'pipe', label: 'Pipe' },
  { id: 'shell', label: 'Shell' },
];
const CARRY_ROW_2: readonly { readonly id: ScanCarryKind; readonly label: string }[] = [
  { id: 'split', label: 'Split' },
  { id: 'mirror', label: 'Mirror' },
  { id: 'pattern', label: 'Pattern' },
];

function TargetSolidSelect(p: ScanSolidsChromeProps, testId: string): ReactElement {
  return (
    <label className="scan-panel__row">
      <span>Target</span>
      <select
        className="scan-panel__select"
        aria-label="Target solid or active scan"
        data-testid={testId}
        value={p.targetSolidId ?? ''}
        onChange={(e) => {
          p.onChangeTargetSolidId(e.target.value || null);
        }}
      >
        <option value="">Active scan mesh</option>
        {p.solidTargets.map((s) => (
          <option key={s.featureId} value={s.featureId}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function PipeDimsFields(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Outer Ø (mm)</span>
        <ScanDraftNumberInput
          value={x.pipeOuterDiaMm}
          min={1}
          max={300}
          ariaLabel="Pipe outer diameter mm"
          testId="scan-solids-pipe-od"
          onCommit={x.onChangePipeOuterDia}
        />
      </div>
      <div className="scan-panel__row">
        <span>Inner Ø (mm)</span>
        <ScanDraftNumberInput
          value={x.pipeInnerDiaMm}
          min={0}
          max={295}
          ariaLabel="Pipe inner diameter mm"
          testId="scan-solids-pipe-id"
          onCommit={x.onChangePipeInnerDia}
        />
      </div>
      <div className="scan-panel__row">
        <span>Segments</span>
        <ScanDraftNumberInput
          value={x.pipeSegments}
          min={8}
          max={72}
          ariaLabel="Pipe segments"
          testId="scan-solids-pipe-segs"
          onCommit={x.onChangePipeSegments}
        />
      </div>
    </>
  );
}

function SweepPipeFields(p: ScanSolidsChromeProps, x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <label className="scan-panel__row">
        <span>Path</span>
        <select
          className="scan-panel__select"
          aria-label="Sweep or pipe path sketch"
          data-testid="scan-solids-path"
          value={x.pathSketchId ?? ''}
          onChange={(e) => {
            x.onChangePathSketchId(e.target.value || null);
          }}
        >
          {x.pathChoices.length === 0 ? <option value="">Default straight axis</option> : null}
          {x.pathChoices.map((ch) => (
            <option key={ch.id} value={ch.id}>
              {ch.name} {ch.is3D ? '(3D)' : '(2D)'}
            </option>
          ))}
        </select>
      </label>
      {x.carryKind === 'sweep' ? (
        <label className="scan-panel__row">
          <span>Profile</span>
          <select
            className="scan-panel__select"
            aria-label="Sweep profile sketch"
            data-testid="scan-solids-sweep-profile"
            value={p.sketchId ?? ''}
            onChange={(e) => {
              p.onChangeSketchId(e.target.value || null);
            }}
          >
            {p.closedSketches.map((sk) => (
              <option key={sk.id} value={sk.id}>
                {sk.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        PipeDimsFields(x)
      )}
      <div className="scan-panel__row">
        <span>Twist (°)</span>
        <ScanDraftNumberInput
          value={x.pipeTwistDeg}
          min={-360}
          max={360}
          ariaLabel="Sweep or pipe twist deg"
          testId="scan-solids-pipe-twist"
          onCommit={x.onChangePipeTwist}
        />
      </div>
    </>
  );
}

function ShellFields(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Wall (mm)</span>
        <ScanDraftNumberInput
          value={x.shellThicknessMm}
          min={0.2}
          max={100}
          ariaLabel="Shell wall thickness mm"
          testId="scan-solids-shell-wall"
          onCommit={x.onChangeShellThickness}
        />
      </div>
      <div className="scan-panel__row">
        <span>Open</span>
        <div className="scan-panel__seg">
          {(['none', 'top', 'bottom', 'both'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`scan-panel__segbtn${x.shellOpenFaces === m ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-solids-shell-open-${m}`}
              onClick={() => {
                x.onChangeShellOpenFaces(m);
              }}
            >
              {m === 'none' ? 'None' : m === 'top' ? 'Top' : m === 'bottom' ? 'Bot' : 'Both'}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function SplitFields(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Plane</span>
        <div className="scan-panel__seg">
          {(['XY', 'XZ', 'YZ'] as readonly BasePlaneName[]).map((pl) => (
            <button
              key={pl}
              type="button"
              className={`scan-panel__segbtn${x.splitPlane === pl ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-solids-split-plane-${pl}`}
              onClick={() => {
                x.onChangeSplitPlane(pl);
              }}
            >
              {pl}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Offset (mm)</span>
        <ScanDraftNumberInput
          value={x.splitOffsetMm}
          min={-500}
          max={500}
          ariaLabel="Split plane offset mm"
          testId="scan-solids-split-offset"
          onCommit={x.onChangeSplitOffset}
        />
      </div>
      <div className="scan-panel__row">
        <span>Keep</span>
        <div className="scan-panel__seg">
          {(['both', 'a', 'b'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`scan-panel__segbtn${x.splitKeep === k ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-solids-split-keep-${k}`}
              onClick={() => {
                x.onChangeSplitKeep(k);
              }}
            >
              {k === 'both' ? 'Both' : k.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function LinearPatternFields(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Dir</span>
        <div className="scan-panel__seg">
          {(['X', 'Y', 'Z'] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`scan-panel__segbtn${x.patternLinearDir === d ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-solids-pattern-dir-${d}`}
              onClick={() => {
                x.onChangePatternLinearDir(d);
              }}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Spacing</span>
        <ScanDraftNumberInput
          value={x.patternSpacingMm}
          min={0.5}
          max={500}
          ariaLabel="Linear pattern spacing mm"
          testId="scan-solids-pattern-spacing"
          onCommit={x.onChangePatternSpacing}
        />
      </div>
    </>
  );
}

function CircularPatternFields(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <label className="scan-panel__row">
        <span>Axis</span>
        <select
          className="scan-panel__select"
          aria-label="Circular pattern axis"
          data-testid="scan-solids-pattern-axis"
          value={x.patternAxisId}
          onChange={(e) => {
            x.onChangePatternAxisId(e.target.value);
          }}
        >
          {x.axisChoices.map((ax) => (
            <option key={ax.id} value={ax.id}>
              {ax.label}
            </option>
          ))}
        </select>
      </label>
      <div className="scan-panel__row">
        <span>Angle (°)</span>
        <ScanDraftNumberInput
          value={x.patternAngleDeg}
          min={5}
          max={360}
          ariaLabel="Circular pattern total angle deg"
          testId="scan-solids-pattern-angle"
          onCommit={x.onChangePatternAngle}
        />
      </div>
    </>
  );
}

function PatternFields(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <div className="scan-panel__seg">
        {(['linear', 'circular'] as const).map((m) => (
          <button
            key={m}
            type="button"
            className={`scan-panel__segbtn${x.patternMode === m ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-solids-pattern-mode-${m}`}
            onClick={() => {
              x.onChangePatternMode(m);
            }}
          >
            {m === 'linear' ? 'Linear' : 'Circular'}
          </button>
        ))}
      </div>
      <div className="scan-panel__row">
        <span>Count</span>
        <ScanDraftNumberInput
          value={x.patternCount}
          min={2}
          max={24}
          ariaLabel="Pattern count"
          testId="scan-solids-pattern-count"
          onCommit={x.onChangePatternCount}
        />
      </div>
      {x.patternMode === 'linear' ? LinearPatternFields(x) : CircularPatternFields(x)}
    </>
  );
}

/** F5.7–F5.9 — Scan Solids `Parts+` carry-over tab body. */
export function SolidsCarryTabFields(props: ScanSolidsChromeProps): ReactElement | null {
  const x = props.p1;
  if (!x) return null;
  const renderRow = (items: readonly { readonly id: ScanCarryKind; readonly label: string }[]) => (
    <div className="scan-panel__seg" role="group" aria-label="Carry-over solid tool">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={`scan-panel__segbtn${x.carryKind === it.id ? ' scan-panel__segbtn--active' : ''}`}
          data-testid={`scan-solids-carry-${it.id}`}
          onClick={() => {
            x.onChangeCarryKind(it.id);
          }}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
  return (
    <>
      {renderRow(CARRY_ROW_1)}
      {renderRow(CARRY_ROW_2)}
      {x.carryKind === 'sweep' || x.carryKind === 'pipe' ? (
        SweepPipeFields(props, x)
      ) : x.carryKind === 'shell' ? (
        <>
          {TargetSolidSelect(props, 'scan-solids-carry-target')}
          {ShellFields(x)}
        </>
      ) : x.carryKind === 'split' ? (
        <>
          {TargetSolidSelect(props, 'scan-solids-carry-target')}
          {SplitFields(x)}
        </>
      ) : x.carryKind === 'mirror' ? (
        <>
          {TargetSolidSelect(props, 'scan-solids-mp-target')}
          <label className="scan-panel__row">
            <span>Plane</span>
            <select
              className="scan-panel__select"
              aria-label="Mirror plane"
              data-testid="scan-solids-mirror-plane"
              value={x.mirrorPlaneId}
              onChange={(e) => {
                x.onChangeMirrorPlaneId(e.target.value);
              }}
            >
              {x.planeChoices.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.label}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          {TargetSolidSelect(props, 'scan-solids-mp-target')}
          {PatternFields(x)}
        </>
      )}
    </>
  );
}
