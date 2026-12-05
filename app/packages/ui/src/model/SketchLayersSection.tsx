import { useState, type ReactElement } from 'react';
import {
  SKETCH_LAYER_INTENTS,
  SKETCH_LAYER_PALETTE,
  type NodeId,
  type SketchLayerIntent,
} from '@3da/core';

export type SketchLayerView = {
  readonly id: NodeId;
  readonly name: string;
  readonly color: string;
  readonly intent: SketchLayerIntent;
  readonly countLabel: string;
  readonly active: boolean;
};

export type SketchLayersSectionProps = {
  readonly sketchName: string;
  readonly layers: readonly SketchLayerView[];
  readonly selectionCount: number;
  readonly selectionLayerId: NodeId | null;
  readonly onSelectLayer: (layerId: NodeId) => void;
  readonly onAddLayer: () => void;
  readonly onRenameLayer: (layerId: NodeId, name: string) => void;
  readonly onChangeLayerColor: (layerId: NodeId, color: string) => void;
  readonly onChangeLayerIntent: (layerId: NodeId, intent: SketchLayerIntent) => void;
  readonly onMoveSelectionToLayer: (layerId: NodeId) => void;
};

const INTENT_LABELS: Readonly<Record<SketchLayerIntent, string>> = {
  cut: 'Cut',
  engrave: 'Engrave',
  score: 'Score',
  draw: 'Draw',
  extrude: 'Extrude',
};

function nextPaletteColor(current: string): string {
  const idx = SKETCH_LAYER_PALETTE.findIndex((c) => c.toLowerCase() === current.toLowerCase());
  return SKETCH_LAYER_PALETTE[(idx + 1) % SKETCH_LAYER_PALETTE.length] ?? SKETCH_LAYER_PALETTE[0];
}

function LayerNameCell(props: {
  readonly layer: SketchLayerView;
  readonly onSelect: () => void;
  readonly onRename: (name: string) => void;
}): ReactElement {
  const { layer } = props;
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(layer.name);

  const commitRename = (): void => {
    const trimmed = draftName.trim();
    if (trimmed.length > 0 && trimmed !== layer.name) props.onRename(trimmed);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        type="text"
        className="layers-name-input"
        aria-label={`Rename ${layer.name}`}
        data-testid={`layer-rename-input-${layer.id}`}
        value={draftName}
        autoFocus
        onChange={(e) => {
          setDraftName(e.target.value);
        }}
        onBlur={commitRename}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            commitRename();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraftName(layer.name);
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className="layers-name"
      aria-pressed={layer.active}
      data-tooltip="Click to activate · double-click to rename"
      data-testid={`layer-name-${layer.id}`}
      onClick={props.onSelect}
      onDoubleClick={() => {
        setDraftName(layer.name);
        setEditing(true);
      }}
    >
      {layer.name}
    </button>
  );
}

function LayerRowItem(props: {
  readonly layer: SketchLayerView;
  readonly onSelect: () => void;
  readonly onCycleColor: () => void;
  readonly onRename: (name: string) => void;
  readonly onChangeIntent: (intent: SketchLayerIntent) => void;
}): ReactElement {
  const { layer } = props;
  return (
    <div
      className={`layers-row${layer.active ? ' layers-row--active' : ''}`}
      data-testid={`layer-row-${layer.id}`}
      data-active={layer.active ? 'true' : 'false'}
    >
      <button
        type="button"
        className="layers-chip"
        aria-label={`Change ${layer.name} colour`}
        data-tooltip="Change layer colour"
        data-testid={`layer-color-${layer.id}`}
        onClick={props.onCycleColor}
      >
        <span className="layers-chip__dot" style={{ background: layer.color }} />
      </button>
      <LayerNameCell layer={layer} onSelect={props.onSelect} onRename={props.onRename} />
      <span className="layers-count" data-testid={`layer-count-${layer.id}`}>
        {layer.countLabel}
      </span>
      <select
        className="layers-select"
        aria-label={`${layer.name} intent`}
        data-testid={`layer-intent-${layer.id}`}
        value={layer.intent}
        onChange={(e) => {
          props.onChangeIntent(e.target.value as SketchLayerIntent);
        }}
      >
        {SKETCH_LAYER_INTENTS.map((intent) => (
          <option key={intent} value={intent}>
            {INTENT_LABELS[intent]}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Sketch layers section inside the Features panel (frame svg-out-01-layers). */
export function SketchLayersSection(props: SketchLayersSectionProps): ReactElement {
  const { layers, selectionCount, selectionLayerId } = props;
  const countText = `${String(layers.length)} ${layers.length === 1 ? 'layer' : 'layers'}`;
  const moveDisabled = selectionCount === 0;
  const moveSelect = (
    <select
      className="layers-select layers-select--move"
      aria-label="Move selection to layer"
      data-testid="layers-selection-target"
      disabled={moveDisabled}
      value={moveDisabled ? '' : (selectionLayerId ?? '')}
      onChange={(e) => {
        if (e.target.value) props.onMoveSelectionToLayer(e.target.value);
      }}
    >
      <option value="">{moveDisabled ? 'No selection' : 'Move to…'}</option>
      {layers.map((layer) => (
        <option key={layer.id} value={layer.id}>
          {layer.name}
        </option>
      ))}
    </select>
  );

  return (
    <section className="layers-sec" data-testid="sketch-layers-section" aria-label="Layers">
      <div className="layers-sec__hd">
        <span>Layers</span>
        <span className="layers-sec__sub">
          {props.sketchName} · {countText}
        </span>
      </div>
      <div className="layers-list">
        {layers.map((layer) => (
          <LayerRowItem
            key={layer.id}
            layer={layer}
            onSelect={() => {
              props.onSelectLayer(layer.id);
            }}
            onCycleColor={() => {
              props.onChangeLayerColor(layer.id, nextPaletteColor(layer.color));
            }}
            onRename={(name) => {
              props.onRenameLayer(layer.id, name);
            }}
            onChangeIntent={(intent) => {
              props.onChangeLayerIntent(layer.id, intent);
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="layers-new"
        data-testid="layers-new-btn"
        data-tooltip="Add a new sketch layer"
        onClick={props.onAddLayer}
      >
        + New layer
      </button>
      <div className="layers-move" data-testid="layers-move-row">
        <span className="layers-move__label">Selection → layer</span>
        {moveDisabled ? (
          <span className="btn-tip-slot" data-tooltip="Select sketch geometry first">
            {moveSelect}
          </span>
        ) : (
          moveSelect
        )}
      </div>
    </section>
  );
}
