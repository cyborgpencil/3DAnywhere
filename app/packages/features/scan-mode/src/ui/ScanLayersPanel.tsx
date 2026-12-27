import './scanPanels.css';
import { useRef, type ReactElement } from 'react';
import type { NodeId, ScanNode } from '@3da/core';

const SWATCH_COLORS = ['#2ec4c6', '#ff9f1c', '#7ec8e3', '#a3e635', '#f472b6', '#cbd5e1'] as const;
const LONG_PRESS_MS = 450;

export type ScanLayersPanelProps = {
  readonly scans: readonly ScanNode[];
  readonly activeScanId: NodeId | null;
  readonly referenceVisibleInPart: boolean;
  readonly onSelectScan: (scanId: NodeId) => void;
  readonly onToggleVisible: (scanId: NodeId) => void;
  readonly onToggleLock: (scanId: NodeId) => void;
  readonly onChangeColor: (scanId: NodeId, colorHex: string) => void;
  readonly onChangeOpacity: (scanId: NodeId, opacity: number) => void;
  readonly onIsolateScan: (scanId: NodeId) => void;
  readonly onShowAllScans: () => void;
  readonly onToggleReferenceVisibleInPart: (visible: boolean) => void;
  readonly onOpenImport: () => void;
  readonly onClose: () => void;
};

type ScanLayerRowProps = {
  readonly scan: ScanNode;
  readonly active: boolean;
  readonly onSelect: () => void;
  readonly onToggleVisible: () => void;
  readonly onToggleLock: () => void;
  readonly onChangeColor: (colorHex: string) => void;
  readonly onChangeOpacity: (opacity: number) => void;
  readonly onIsolate: () => void;
};

function ScanLayerTopBar(props: {
  readonly scan: ScanNode;
  readonly color: string;
  readonly onSelect: () => void;
  readonly onToggleVisible: () => void;
  readonly onToggleLock: () => void;
}): ReactElement {
  const { scan, color } = props;
  return (
    <div className="scan-layer__top">
      <button
        type="button"
        className="scan-layer__name-btn"
        data-testid={`scan-layer-select-${scan.id}`}
        title={`${scan.fileName} (${scan.format.toUpperCase()}) — hold row to isolate`}
        onClick={props.onSelect}
      >
        <span className="scan-layer__dot" style={{ backgroundColor: color }} aria-hidden="true" />
        <span className="scan-layer__name">{scan.name}</span>
      </button>
      <button
        type="button"
        className={`scan-layer__chip${scan.visible ? ' scan-layer__chip--on' : ''}`}
        data-testid={`scan-layer-vis-${scan.id}`}
        aria-pressed={scan.visible}
        title={scan.visible ? 'Hide scan' : 'Show scan'}
        onClick={props.onToggleVisible}
      >
        {scan.visible ? 'Show' : 'Hide'}
      </button>
      <button
        type="button"
        className={`scan-layer__chip${scan.locked ? ' scan-layer__chip--warn' : ''}`}
        data-testid={`scan-layer-lock-${scan.id}`}
        aria-pressed={scan.locked}
        title={scan.locked ? 'Unlock scan' : 'Lock scan'}
        onClick={props.onToggleLock}
      >
        {scan.locked ? 'Lock' : 'Free'}
      </button>
    </div>
  );
}

function ScanLayerAppearance(props: {
  readonly scan: ScanNode;
  readonly color: string;
  readonly opacityPct: number;
  readonly onChangeColor: (colorHex: string) => void;
  readonly onChangeOpacity: (opacity: number) => void;
}): ReactElement {
  const { scan, color, opacityPct } = props;
  return (
    <div className="scan-layer__controls">
      <div className="scan-layer__swatches" role="group" aria-label={`Color for ${scan.name}`}>
        {SWATCH_COLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            className={`scan-layer__swatch${color.toLowerCase() === hex ? ' scan-layer__swatch--on' : ''}`}
            style={{ backgroundColor: hex }}
            aria-label={`Set ${scan.name} color ${hex}`}
            data-testid={`scan-layer-swatch-${scan.id}-${hex.slice(1)}`}
            onClick={() => {
              props.onChangeColor(hex);
            }}
          />
        ))}
        <input
          type="color"
          className="scan-layer__color-input"
          aria-label={`Custom color for ${scan.name}`}
          data-testid={`scan-layer-color-${scan.id}`}
          value={color}
          onChange={(e) => {
            props.onChangeColor(e.target.value);
          }}
        />
      </div>
      <label className="scan-layer__opacity">
        <span>{opacityPct}%</span>
        <input
          type="range"
          min={5}
          max={100}
          step={5}
          aria-label={`Opacity for ${scan.name}`}
          data-testid={`scan-layer-opacity-${scan.id}`}
          value={opacityPct}
          onChange={(e) => {
            const pct = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(pct)) props.onChangeOpacity(Math.max(0.05, Math.min(1, pct / 100)));
          }}
        />
      </label>
    </div>
  );
}

function ScanLayerRow(props: ScanLayerRowProps): ReactElement {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { scan } = props;
  const opacityPct = Math.round((scan.opacity ?? 1) * 100);
  const color = scan.colorHex ?? '#c7d0d9';
  const clearHold = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };
  return (
    <div
      className={`scan-layer${props.active ? ' scan-layer--active' : ''}${scan.visible ? '' : ' scan-layer--hidden'}`}
      data-testid={`scan-layer-row-${scan.id}`}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button,input')) return;
        clearHold();
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          props.onIsolate();
        }, LONG_PRESS_MS);
      }}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      onPointerLeave={clearHold}
    >
      <ScanLayerTopBar
        scan={scan}
        color={color}
        onSelect={props.onSelect}
        onToggleVisible={props.onToggleVisible}
        onToggleLock={props.onToggleLock}
      />
      <div className="scan-layer__meta">
        <span>
          {scan.format.toUpperCase()} · {scan.pointCount.toLocaleString('en-US')} pts
          {scan.triangleCount > 0 ? ` · ${scan.triangleCount.toLocaleString('en-US')} tris` : ''}
        </span>
        <button
          type="button"
          className="scan-layer__iso-btn"
          data-testid={`scan-layer-isolate-${scan.id}`}
          title="Isolate this scan layer"
          onClick={props.onIsolate}
        >
          Isolate
        </button>
      </div>
      {scan.workingAutoSimplified ? (
        <div className="scan-panel__badge" data-testid={`scan-layer-simplified-${scan.id}`}>
          Auto-simplified (orig{' '}
          {(scan.originalPointCount ?? scan.pointCount).toLocaleString('en-US')} pts kept locally)
        </div>
      ) : null}
      <ScanLayerAppearance
        scan={scan}
        color={color}
        opacityPct={opacityPct}
        onChangeColor={props.onChangeColor}
        onChangeOpacity={props.onChangeOpacity}
      />
    </div>
  );
}

function ScanLayersActions(props: {
  readonly empty: boolean;
  readonly onShowAll: () => void;
  readonly onOpenImport: () => void;
}): ReactElement {
  return (
    <div className="scan-panel__actions">
      <button
        type="button"
        className="scan-panel__btn"
        data-testid="scan-layers-show-all"
        disabled={props.empty}
        onClick={props.onShowAll}
      >
        Show All
      </button>
      <button
        type="button"
        className="scan-panel__btn scan-panel__btn--primary"
        data-testid="scan-layers-import"
        onClick={props.onOpenImport}
      >
        Import
      </button>
    </div>
  );
}

/** Collapsible Scan Layers panel shared across Scan and Parts reference workflows. */
export function ScanLayersPanel(props: ScanLayersPanelProps): ReactElement {
  return (
    <section
      className="scan-panel"
      data-testid="scan-layers-panel"
      aria-label="Scan Layers"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Scan Layers</h3>
        <span className="scan-panel__sub">{props.scans.length} loaded</span>
      </div>
      <label className="scan-panel__check-row">
        <input
          type="checkbox"
          data-testid="scan-ref-part-toggle"
          checked={props.referenceVisibleInPart}
          onChange={(e) => {
            props.onToggleReferenceVisibleInPart(e.target.checked);
          }}
        />
        <span>Show scans in Parts Mode</span>
      </label>
      {props.scans.length === 0 ? (
        <div className="scan-panel__empty">No scans imported yet.</div>
      ) : (
        <div className="scan-layers__list" data-testid="scan-layers-list">
          {props.scans.map((scan) => (
            <ScanLayerRow
              key={scan.id}
              scan={scan}
              active={scan.id === props.activeScanId}
              onSelect={() => {
                props.onSelectScan(scan.id);
              }}
              onToggleVisible={() => {
                props.onToggleVisible(scan.id);
              }}
              onToggleLock={() => {
                props.onToggleLock(scan.id);
              }}
              onChangeColor={(hex) => {
                props.onChangeColor(scan.id, hex);
              }}
              onChangeOpacity={(opacity) => {
                props.onChangeOpacity(scan.id, opacity);
              }}
              onIsolate={() => {
                props.onIsolateScan(scan.id);
              }}
            />
          ))}
        </div>
      )}
      <ScanLayersActions
        empty={props.scans.length === 0}
        onShowAll={props.onShowAllScans}
        onOpenImport={props.onOpenImport}
      />
    </section>
  );
}
