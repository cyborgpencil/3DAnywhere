import type { ReactElement } from 'react';
import type { ExtrudeDirection, ExtrudeOperation, HoleType } from '@3da/core';
import type { ScanSolidsChromeProps } from '../scanSolidTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

export { JoinTabFields } from './ScanSolidsJoinSections';

const HOLE_PRESETS = ['M3', 'M4', 'M5', 'M6', 'custom'] as const;

export function BuildExtrudeRevolveFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <label className="scan-panel__row">
        <span>Sketch</span>
        <select
          className="scan-panel__select"
          aria-label="Closed sketch"
          data-testid="scan-solids-sketch-select"
          value={p.sketchId ?? ''}
          onChange={(e) => {
            p.onChangeSketchId(e.target.value || null);
          }}
        >
          {p.closedSketches.length === 0 ? <option value="">No closed sketch</option> : null}
          {p.closedSketches.map((sk) => (
            <option key={sk.id} value={sk.id}>
              {sk.name}
              {sk.fromScan ? ' (Scan)' : ''}
            </option>
          ))}
        </select>
      </label>
      {p.buildKind === 'extrude' ? <ExtrudeSubFields {...p} /> : <RevolveSubFields {...p} />}
    </>
  );
}

function ExtrudeSubFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Depth (mm)</span>
        <ScanDraftNumberInput
          value={p.extrudeDepthMm}
          min={0.1}
          max={1000}
          ariaLabel="Extrude depth mm"
          testId="scan-solids-extrude-depth"
          onCommit={p.onChangeExtrudeDepth}
        />
      </div>
      <label className="scan-panel__row">
        <span>Direction</span>
        <select
          className="scan-panel__select"
          aria-label="Extrude direction"
          data-testid="scan-solids-extrude-dir"
          value={p.extrudeDir}
          onChange={(e) => {
            p.onChangeExtrudeDir(e.target.value as ExtrudeDirection);
          }}
        >
          <option value="positive">Positive</option>
          <option value="negative">Negative</option>
          <option value="symmetric">Symmetric</option>
        </select>
      </label>
      <label className="scan-panel__row">
        <span>Operation</span>
        <select
          className="scan-panel__select"
          aria-label="Extrude operation"
          data-testid="scan-solids-extrude-op"
          value={p.extrudeOp}
          onChange={(e) => {
            p.onChangeExtrudeOp(e.target.value as ExtrudeOperation);
          }}
        >
          <option value="new-body">New body</option>
          <option value="join">Join</option>
          <option value="intersect">Intersect</option>
        </select>
      </label>
    </>
  );
}

function RevolveSubFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Angle (deg)</span>
        <ScanDraftNumberInput
          value={p.revolveAngleDeg}
          min={1}
          max={360}
          ariaLabel="Revolve angle deg"
          testId="scan-solids-revolve-angle"
          onCommit={p.onChangeRevolveAngle}
        />
      </div>
      <label className="scan-panel__row">
        <span>Axis</span>
        <select
          className="scan-panel__select"
          aria-label="Revolve axis"
          data-testid="scan-solids-revolve-axis"
          value={p.revolveAxisKind}
          onChange={(e) => {
            p.onChangeRevolveAxisKind(e.target.value as 'base-x' | 'base-y' | 'fitted-axis');
          }}
        >
          <option value="base-x">Sketch X</option>
          <option value="base-y">Sketch Y</option>
          <option value="fitted-axis">Fitted Axis</option>
        </select>
      </label>
      <label className="scan-panel__row">
        <span>Operation</span>
        <select
          className="scan-panel__select"
          aria-label="Revolve operation"
          data-testid="scan-solids-revolve-op"
          value={p.revolveOp}
          onChange={(e) => {
            p.onChangeRevolveOp(e.target.value as 'new-body' | 'join' | 'cut');
          }}
        >
          <option value="new-body">New body</option>
          <option value="join">Join</option>
          <option value="cut">Cut</option>
        </select>
      </label>
    </>
  );
}

function HoleFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__seg" role="group" aria-label="Hole preset">
        {HOLE_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`scan-panel__segbtn${p.holePreset === preset ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-solids-hole-preset-${preset}`}
            onClick={() => {
              p.onChangeHolePreset(preset);
            }}
          >
            {preset}
          </button>
        ))}
      </div>
      <label className="scan-panel__row">
        <span>Type</span>
        <select
          className="scan-panel__select"
          aria-label="Hole type"
          data-testid="scan-solids-hole-type"
          value={p.holeType}
          onChange={(e) => {
            p.onChangeHoleType(e.target.value as HoleType);
          }}
        >
          <option value="simple">Simple</option>
          <option value="counterbore">Counterbore</option>
          <option value="countersink">Countersink</option>
        </select>
      </label>
      <div className="scan-panel__row">
        <span>Diameter (mm)</span>
        <ScanDraftNumberInput
          value={p.holeDiaMm}
          min={0.5}
          max={200}
          ariaLabel="Hole diameter mm"
          testId="scan-solids-hole-dia"
          onCommit={p.onChangeHoleDia}
        />
      </div>
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          data-testid="scan-solids-hole-through"
          checked={p.holeThroughAll}
          onChange={(e) => {
            p.onChangeHoleThroughAll(e.target.checked);
          }}
        />
        <span>Through all</span>
      </label>
      {!p.holeThroughAll ? (
        <div className="scan-panel__row">
          <span>Depth (mm)</span>
          <ScanDraftNumberInput
            value={p.holeDepthMm}
            min={0.5}
            max={500}
            ariaLabel="Hole depth mm"
            testId="scan-solids-hole-depth"
            onCommit={p.onChangeHoleDepth}
          />
        </div>
      ) : null}
    </>
  );
}

function SlotFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Length (mm)</span>
        <ScanDraftNumberInput
          value={p.slotLengthMm}
          min={0.5}
          max={500}
          ariaLabel="Slot length mm"
          testId="scan-solids-slot-length"
          onCommit={p.onChangeSlotLength}
        />
      </div>
      <div className="scan-panel__row">
        <span>Width (mm)</span>
        <ScanDraftNumberInput
          value={p.slotWidthMm}
          min={0.5}
          max={200}
          ariaLabel="Slot width mm"
          testId="scan-solids-slot-width"
          onCommit={p.onChangeSlotWidth}
        />
      </div>
      <div className="scan-panel__row">
        <span>Depth (mm)</span>
        <ScanDraftNumberInput
          value={p.slotDepthMm}
          min={0.5}
          max={500}
          ariaLabel="Slot depth mm"
          testId="scan-solids-slot-depth"
          onCommit={p.onChangeSlotDepth}
        />
      </div>
      <div className="scan-panel__row">
        <span>Angle (deg)</span>
        <ScanDraftNumberInput
          value={p.slotAngleDeg}
          min={-180}
          max={180}
          ariaLabel="Slot angle deg"
          testId="scan-solids-slot-angle"
          onCommit={p.onChangeSlotAngle}
        />
      </div>
    </>
  );
}

function BossFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Outer Ø (mm)</span>
        <ScanDraftNumberInput
          value={p.bossOuterDiaMm}
          min={1}
          max={500}
          ariaLabel="Boss outer diameter mm"
          testId="scan-solids-boss-outer"
          onCommit={p.onChangeBossOuterDia}
        />
      </div>
      <div className="scan-panel__row">
        <span>Pilot Ø (mm)</span>
        <ScanDraftNumberInput
          value={p.bossPilotDiaMm}
          min={0}
          max={490}
          ariaLabel="Boss pilot hole diameter mm"
          testId="scan-solids-boss-pilot"
          onCommit={p.onChangeBossPilotDia}
        />
      </div>
      <div className="scan-panel__row">
        <span>Height (mm)</span>
        <ScanDraftNumberInput
          value={p.bossHeightMm}
          min={0.5}
          max={500}
          ariaLabel="Boss height mm"
          testId="scan-solids-boss-height"
          onCommit={p.onChangeBossHeight}
        />
      </div>
      <label className="scan-panel__row">
        <span>Operation</span>
        <select
          className="scan-panel__select"
          aria-label="Boss operation"
          data-testid="scan-solids-boss-op"
          value={p.bossOp}
          onChange={(e) => {
            p.onChangeBossOp(e.target.value as ExtrudeOperation);
          }}
        >
          <option value="new-body">New body</option>
          <option value="join">Join</option>
        </select>
      </label>
    </>
  );
}

export function BuildMountFields(p: ScanSolidsChromeProps): ReactElement {
  return (
    <>
      <label className="scan-panel__row">
        <span>Reference</span>
        <select
          className="scan-panel__select"
          aria-label="Fitted axis or plane"
          data-testid="scan-solids-mount-ref"
          value={p.mountRefId ?? ''}
          onChange={(e) => {
            p.onChangeMountRefId(e.target.value || null);
          }}
        >
          {p.mountRefs.length === 0 ? <option value="">Fit axis or plane first</option> : null}
          {p.mountRefs.map((ref) => (
            <option key={ref.id} value={ref.id}>
              {ref.name}
              {ref.suggestedDiameterMm ? ` (Ø${ref.suggestedDiameterMm.toFixed(1)})` : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="scan-panel__row">
        <span>Target solid</span>
        <select
          className="scan-panel__select"
          aria-label="Target solid body"
          data-testid="scan-solids-target-solid"
          value={p.targetSolidId ?? ''}
          onChange={(e) => {
            p.onChangeTargetSolidId(e.target.value || null);
          }}
        >
          <option value="">None (new body)</option>
          {p.solidTargets.map((s) => (
            <option key={s.featureId} value={s.featureId}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {p.buildKind === 'hole' ? (
        <HoleFields {...p} />
      ) : p.buildKind === 'slot' ? (
        <SlotFields {...p} />
      ) : (
        <BossFields {...p} />
      )}
    </>
  );
}
