import type { ReactElement } from 'react';
import type {
  ScanDefeatureExpandRings,
  ScanMergeMode,
  ScanMergePreset,
  ScanMeshOpsChromeProps,
  ScanMeshOpsTab,
} from '../scanMeshOpsTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

const TABS: readonly { readonly id: ScanMeshOpsTab; readonly label: string }[] = [
  { id: 'defeature', label: 'De-feature' },
  { id: 'merge', label: 'Merge' },
  { id: 'segment', label: 'Segment' },
];

const RING_OPTS: readonly ScanDefeatureExpandRings[] = [0, 1, 2];

const MERGE_MODES: readonly { readonly id: ScanMergeMode; readonly label: string }[] = [
  { id: 'concat', label: 'Concat' },
  { id: 'remesh', label: 'Remesh' },
];

const MERGE_PRESETS: readonly { readonly id: ScanMergePreset; readonly label: string }[] = [
  { id: 'coarse', label: 'Coarse' },
  { id: 'medium', label: 'Med' },
  { id: 'fine', label: 'Fine' },
];

function DefeatureBoundarySection(props: ScanMeshOpsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__badge" data-testid="scan-mo-anchor-count">
        Boundary corners pinned: {String(props.boundaryVertexCount)}
      </div>
      <div className="scan-panel__row">
        <span>Smooth strength</span>
        <ScanDraftNumberInput
          testId="scan-mo-smooth-strength"
          ariaLabel="Boundary smooth strength"
          value={props.smoothStrength}
          min={0.05}
          max={0.9}
          step={0.05}
          onCommit={props.onChangeSmoothStrength}
        />
      </div>
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-pin-corners"
          disabled={props.busy || !props.hasMesh}
          onClick={props.onPinBoundaryCorner}
        >
          Pin Corners
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-clear-pins"
          disabled={props.anchors.length === 0}
          onClick={props.onClearAnchors}
        >
          Clear Pins
        </button>
      </div>
      <button
        type="button"
        className="scan-panel__btn"
        data-testid="scan-mo-smooth-boundary"
        disabled={props.busy || !props.hasMesh}
        onClick={props.onSmoothBoundaries}
      >
        Smooth Edge
      </button>
    </>
  );
}

function DefeatureTabBody(props: ScanMeshOpsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__badge" data-testid="scan-mo-selected-count">
        Selected tris: {String(props.selectedTriCount)}
      </div>
      <div className="scan-panel__row">
        <span>Expand</span>
        <div className="scan-panel__seg">
          {RING_OPTS.map((r) => (
            <button
              key={r}
              type="button"
              data-testid={`scan-mo-expand-${String(r)}`}
              className={
                props.expandRings === r
                  ? 'scan-panel__btn scan-panel__btn--primary'
                  : 'scan-panel__btn'
              }
              aria-pressed={props.expandRings === r}
              onClick={() => {
                props.onChangeExpandRings(r);
              }}
            >
              {r === 0 ? '0' : `${String(r)} ring${r > 1 ? 's' : ''}`}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Fairing passes</span>
        <ScanDraftNumberInput
          testId="scan-mo-fairing-passes"
          ariaLabel="Fairing passes"
          value={props.fairingPasses}
          min={1}
          max={20}
          step={1}
          onCommit={props.onChangeFairingPasses}
        />
      </div>
      <button
        type="button"
        className="scan-panel__btn scan-panel__btn--primary"
        data-testid="scan-mo-defeature-apply"
        disabled={props.busy || !props.hasMesh || props.selectedTriCount === 0}
        onClick={props.onApplyDefeature}
      >
        Remove &amp; Fill
      </button>
      <DefeatureBoundarySection {...props} />
    </>
  );
}

function MergeRemeshOptions(props: ScanMeshOpsChromeProps): ReactElement {
  if (props.mergeMode !== 'remesh') {
    return (
      <div className="scan-panel__hint" data-testid="scan-mo-concat-note">
        Concatenate combines triangles into one object while keeping overlaps separate.
      </div>
    );
  }
  return (
    <>
      <div className="scan-panel__row">
        <span>Preset</span>
        <div className="scan-panel__seg">
          {MERGE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              data-testid={`scan-mo-preset-${p.id}`}
              className={
                props.mergePreset === p.id
                  ? 'scan-panel__btn scan-panel__btn--primary'
                  : 'scan-panel__btn'
              }
              aria-pressed={props.mergePreset === p.id}
              onClick={() => {
                props.onChangeMergePreset(p.id);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Voxel (mm)</span>
        <ScanDraftNumberInput
          testId="scan-mo-voxel-mm"
          ariaLabel="Voxel size in millimetres"
          value={props.voxelMm}
          min={0.2}
          max={20}
          step={0.1}
          onCommit={props.onChangeVoxelMm}
        />
      </div>
      <div className="scan-panel__warn" data-testid="scan-mo-thin-warn">
        Volumetric fusion can erase thin features; never auto-merge different objects.
      </div>
    </>
  );
}

function MergeTabBody(props: ScanMeshOpsChromeProps): ReactElement {
  const canMerge = props.mergeLayers.filter((l) => l.selected).length > 0;
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {props.mergeLayers.map((layer) => (
          <label
            key={layer.id}
            className="scan-panel__check-row"
            data-testid={`scan-mo-layer-${layer.id}`}
          >
            <input
              type="checkbox"
              checked={layer.selected}
              onChange={() => {
                props.onToggleMergeLayer(layer.id);
              }}
            />
            <span>
              {layer.name} ({String(layer.triCount)} tris)
            </span>
          </label>
        ))}
        {props.mergeLayers.length === 0 ? (
          <div className="scan-panel__hint">Load reconstructed mesh scans to merge.</div>
        ) : null}
      </div>
      <div className="scan-panel__row">
        <span>Mode</span>
        <div className="scan-panel__seg">
          {MERGE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`scan-mo-mode-${m.id}`}
              className={
                props.mergeMode === m.id
                  ? 'scan-panel__btn scan-panel__btn--primary'
                  : 'scan-panel__btn'
              }
              aria-pressed={props.mergeMode === m.id}
              onClick={() => {
                props.onChangeMergeMode(m.id);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <MergeRemeshOptions {...props} />
      {props.mergePreviewNote ? (
        <div className="scan-panel__badge" data-testid="scan-mo-merge-preview-note">
          {props.mergePreviewNote}
        </div>
      ) : null}
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-merge-preview"
          disabled={props.busy || !canMerge}
          onClick={props.onPreviewMerge}
        >
          Preview
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-mo-merge-apply"
          disabled={props.busy || !canMerge}
          onClick={props.onCreateMerged}
        >
          Create Merged
        </button>
      </div>
    </>
  );
}

function SegmentRegionList(props: ScanMeshOpsChromeProps): ReactElement {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        maxHeight: '150px',
        overflowY: 'auto',
      }}
    >
      {props.regions.slice(0, 12).map((r) => {
        const active = props.selectedRegionIds.includes(r.id);
        return (
          <button
            key={r.id}
            type="button"
            data-testid={`scan-mo-region-${String(r.id)}`}
            aria-pressed={active}
            className={active ? 'scan-panel__btn scan-panel__btn--primary' : 'scan-panel__btn'}
            style={{ justifyContent: 'space-between', fontSize: '11px', padding: '4px 8px' }}
            onClick={() => {
              props.onToggleRegion(r.id);
            }}
          >
            <span>
              <span
                style={{
                  display: 'inline-block',
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: r.colorHex,
                  marginRight: '6px',
                }}
              />
              {r.label}
            </span>
            <span>{String(r.triangleIndices.length)}</span>
          </button>
        );
      })}
    </div>
  );
}

function SegmentTabBody(props: ScanMeshOpsChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Angle (deg)</span>
        <ScanDraftNumberInput
          testId="scan-mo-seg-angle"
          ariaLabel="Segmentation dihedral angle degrees"
          value={props.segmentAngleDeg}
          min={2}
          max={85}
          step={1}
          onCommit={props.onChangeSegmentAngleDeg}
        />
      </div>
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-mo-seg-run"
          disabled={props.busy || !props.hasMesh}
          onClick={props.onRunSegment}
        >
          Segment
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-seg-clear"
          disabled={props.regions.length === 0}
          onClick={props.onClearRegions}
        >
          Clear
        </button>
      </div>
      <SegmentRegionList {...props} />
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-seg-merge"
          disabled={props.selectedRegionIds.length < 2}
          onClick={props.onMergeSelectedRegions}
        >
          Merge Sel
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-seg-split"
          disabled={props.selectedRegionIds.length !== 1}
          onClick={props.onSplitSelectedRegion}
        >
          Split
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-seg-select"
          disabled={props.selectedRegionIds.length === 0}
          onClick={props.onUseRegionsAsSelection}
        >
          Select
        </button>
      </div>
    </>
  );
}

/**
 * Scan Mode Phase 6 Core Mesh Operations panel (F1.6 De-feature, F1.7 Merge/Remesh, F1.8 Segment).
 * Crease-safe (< 376 px) with >= 44 px touch targets on inner screens via `scanPanels.css`.
 */
export function ScanMeshOpsPanel(props: ScanMeshOpsChromeProps): ReactElement {
  return (
    <section
      className="scan-panel"
      data-testid="scan-meshops-panel"
      aria-label="Scan mesh operations"
    >
      <header className="scan-panel__hd">
        <span>Scan · Mesh Ops</span>
        <span className="scan-panel__tag">F1.6–F1.8</span>
      </header>
      <div className="scan-panel__seg" role="tablist" aria-label="Mesh operations tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={props.tab === t.id}
            data-testid={`scan-mo-tab-${t.id}`}
            className={
              props.tab === t.id ? 'scan-panel__btn scan-panel__btn--primary' : 'scan-panel__btn'
            }
            onClick={() => {
              props.onChangeTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {props.tab === 'defeature' ? (
        <DefeatureTabBody {...props} />
      ) : props.tab === 'merge' ? (
        <MergeTabBody {...props} />
      ) : (
        <SegmentTabBody {...props} />
      )}
      {props.statusNote ? (
        <div className="scan-panel__badge" data-testid="scan-mo-status">
          {props.statusNote}
        </div>
      ) : null}
      <div className="scan-panel__row">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-mo-close"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </section>
  );
}
