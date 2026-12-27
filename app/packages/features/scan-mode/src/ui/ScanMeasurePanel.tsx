import './scanPanels.css';
import type { ReactElement } from 'react';
import type { NodeId, ScanNode, Vec3 } from '@3da/core';
import type {
  PinnedScanMeasurement,
  ScanAngleMeasurement,
  ScanCircleMeasurement,
  ScanDistanceMeasurement,
  ScanGapMeasurement,
  ScanMeasureToolKind,
} from '../scanMeasure';

export type ScanMeasurePanelProps = {
  readonly scan: ScanNode;
  readonly scans: readonly ScanNode[];
  readonly tool: ScanMeasureToolKind;
  readonly picks: readonly Vec3[];
  readonly gapTargetScanId: NodeId | null;
  readonly distanceResult: ScanDistanceMeasurement | null;
  readonly angleResult: ScanAngleMeasurement | null;
  readonly circleResult: ScanCircleMeasurement | null;
  readonly gapResult: ScanGapMeasurement | null;
  readonly measureError: string | null;
  readonly pinned: readonly PinnedScanMeasurement[];
  readonly caliperMeasuredMm: number;
  readonly caliperKnownMm: number;
  readonly caliperFactor: number | null;
  readonly caliperDeltaPct: number | null;
  readonly busy: boolean;
  readonly onChangeTool: (tool: ScanMeasureToolKind) => void;
  readonly onChangeGapTarget: (scanId: NodeId | null) => void;
  readonly onComputeGap: () => void;
  readonly onClearPicks: () => void;
  readonly onPinCurrent: () => void;
  readonly onRemovePin: (id: string) => void;
  readonly onUsePinForCaliper: (valueMm: number) => void;
  readonly onChangeCaliperMeasured: (v: number) => void;
  readonly onChangeCaliperKnown: (v: number) => void;
  readonly onApplyCaliper: () => void;
  readonly onClose: () => void;
};

const TOOL_LABELS: readonly (readonly [ScanMeasureToolKind, string])[] = [
  ['distance', 'Dist'],
  ['angle', 'Angle'],
  ['radius', 'Dia'],
  ['gap', 'Gap'],
];

function measureGuidance(tool: ScanMeasureToolKind, count: number): string {
  if (tool === 'distance') return `Tap 2 points on scan (${String(count)}/2)`;
  if (tool === 'angle') return `Tap 3 points: A, Vertex, C (${String(count)}/3)`;
  if (tool === 'radius') return `Tap 3 points on arc/bore rim (${String(count)}/3)`;
  return 'Pick target scan and compute minimum BVH gap';
}

function LiveMeasureReadout(props: ScanMeasurePanelProps): ReactElement | null {
  if (props.tool === 'distance' && props.distanceResult) {
    const d = props.distanceResult;
    return (
      <div className="scan-panel__badge" data-testid="scan-measure-result">
        {`Dist ${d.distanceMm.toFixed(2)} mm (Δ ${d.deltaMm.x.toFixed(1)}, ${d.deltaMm.y.toFixed(1)}, ${d.deltaMm.z.toFixed(1)})`}
      </div>
    );
  }
  if (props.tool === 'angle' && props.angleResult) {
    return (
      <div className="scan-panel__badge" data-testid="scan-measure-result">
        {`Angle ${props.angleResult.angleDeg.toFixed(2)}° (supp ${props.angleResult.supplementDeg.toFixed(1)}°)`}
      </div>
    );
  }
  if (props.tool === 'radius' && props.circleResult) {
    return (
      <div className="scan-panel__badge" data-testid="scan-measure-result">
        {`Ø ${props.circleResult.diameterMm.toFixed(2)} mm · R ${props.circleResult.radiusMm.toFixed(2)} mm`}
      </div>
    );
  }
  if (props.tool === 'gap' && props.gapResult) {
    return (
      <div className="scan-panel__badge" data-testid="scan-measure-result">
        {`Min ${props.gapResult.minGapMm.toFixed(2)} · Mean ${props.gapResult.meanGapMm.toFixed(2)} · Max ${props.gapResult.maxGapMm.toFixed(2)} mm`}
      </div>
    );
  }
  return null;
}

function PinnedMeasurementsList(props: {
  readonly pinned: readonly PinnedScanMeasurement[];
  readonly onUsePinForCaliper: (valueMm: number) => void;
  readonly onRemovePin: (id: string) => void;
}): ReactElement | null {
  if (props.pinned.length === 0) return null;
  return (
    <div className="scan-measure__pins" data-testid="scan-measure-pins">
      {props.pinned.map((pin) => (
        <div key={pin.id} className="scan-measure__pin-row">
          <span className="scan-measure__pin-lbl">{pin.label}</span>
          {pin.kind !== 'angle' ? (
            <button
              type="button"
              className="scan-layer__chip"
              data-testid={`scan-measure-use-pin-${pin.id}`}
              onClick={() => {
                props.onUsePinForCaliper(pin.valueMmOrDeg);
              }}
            >
              Use
            </button>
          ) : null}
          <button
            type="button"
            className="scan-layer__chip"
            data-testid={`scan-measure-del-pin-${pin.id}`}
            onClick={() => {
              props.onRemovePin(pin.id);
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

function CaliperCalibrationSection(props: ScanMeasurePanelProps): ReactElement {
  return (
    <div className="scan-measure__caliper">
      <div className="scan-align__step-hd">
        <strong>Caliper Calibration</strong>
        <span>1:1 mm</span>
      </div>
      <div className="scan-panel__row">
        <span>Measured (mm)</span>
        <input
          type="number"
          step={0.01}
          min={0.01}
          className="scan-panel__input"
          data-testid="scan-caliper-measured"
          value={props.caliperMeasuredMm > 0 ? Number(props.caliperMeasuredMm.toFixed(3)) : ''}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= 0) props.onChangeCaliperMeasured(v);
          }}
        />
      </div>
      <div className="scan-panel__row">
        <span>Caliper (mm)</span>
        <input
          type="number"
          step={0.01}
          min={0.01}
          className="scan-panel__input"
          data-testid="scan-caliper-known"
          value={props.caliperKnownMm > 0 ? Number(props.caliperKnownMm.toFixed(3)) : ''}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= 0) props.onChangeCaliperKnown(v);
          }}
        />
      </div>
      {props.caliperFactor !== null && props.caliperDeltaPct !== null ? (
        <div className="scan-panel__badge" data-testid="scan-caliper-factor">
          {`Scale ×${props.caliperFactor.toFixed(4)} (${props.caliperDeltaPct >= 0 ? '+' : ''}${props.caliperDeltaPct.toFixed(2)}%)`}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-caliper-apply"
          disabled={props.busy || props.scan.locked || props.caliperFactor === null}
          onClick={props.onApplyCaliper}
        >
          Apply Calibration
        </button>
      </div>
    </div>
  );
}

function MeasureToolActions(props: ScanMeasurePanelProps): ReactElement {
  const canPin =
    (props.tool === 'distance' && Boolean(props.distanceResult)) ||
    (props.tool === 'angle' && Boolean(props.angleResult)) ||
    (props.tool === 'radius' && Boolean(props.circleResult)) ||
    (props.tool === 'gap' && Boolean(props.gapResult));
  return (
    <div className="scan-panel__actions">
      {props.tool === 'gap' ? (
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-measure-compute-gap"
          disabled={!props.gapTargetScanId}
          onClick={props.onComputeGap}
        >
          Compute Gap
        </button>
      ) : (
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-measure-clear"
          onClick={props.onClearPicks}
        >
          Clear Picks
        </button>
      )}
      <button
        type="button"
        className="scan-panel__btn scan-panel__btn--primary"
        data-testid="scan-measure-pin"
        disabled={!canPin}
        onClick={props.onPinCurrent}
      >
        Pin
      </button>
    </div>
  );
}

function MeasureToolPicker(props: ScanMeasurePanelProps): ReactElement {
  const otherScans = props.scans.filter((sc) => sc.id !== props.scan.id);
  return (
    <>
      <div className="scan-panel__row">
        <span>Tool</span>
        <div className="scan-panel__seg">
          {TOOL_LABELS.map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`scan-panel__segbtn${props.tool === id ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-measure-tool-${id}`}
              onClick={() => {
                props.onChangeTool(id);
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__sub" data-testid="scan-measure-guide">
        {measureGuidance(props.tool, props.picks.length)}
      </div>
      {props.tool === 'gap' ? (
        <div className="scan-panel__row">
          <span>Target</span>
          <select
            className="scan-panel__select"
            data-testid="scan-measure-gap-target"
            value={props.gapTargetScanId ?? ''}
            onChange={(e) => {
              props.onChangeGapTarget(e.target.value || null);
            }}
          >
            <option value="">Select scan…</option>
            {otherScans.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <LiveMeasureReadout {...props} />
      {props.measureError ? (
        <div className="scan-panel__error" data-testid="scan-measure-error">
          {props.measureError}
        </div>
      ) : null}
      <MeasureToolActions {...props} />
    </>
  );
}

/** Scan Mode Measurement & Caliper Calibration panel (distance, angle, radius/dia, gap, scale). */
export function ScanMeasurePanel(props: ScanMeasurePanelProps): ReactElement {
  return (
    <section
      className="scan-panel"
      data-testid="scan-measure-panel"
      aria-label="Scan Measure and Caliper Calibration"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Measure &amp; Caliper</h3>
        <span className="scan-panel__sub">{props.scan.name}</span>
      </div>
      <MeasureToolPicker {...props} />
      <PinnedMeasurementsList
        pinned={props.pinned}
        onUsePinForCaliper={props.onUsePinForCaliper}
        onRemovePin={props.onRemovePin}
      />
      <CaliperCalibrationSection {...props} />
    </section>
  );
}
