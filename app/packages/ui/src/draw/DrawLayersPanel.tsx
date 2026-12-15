import { useRef, useState, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import './drawLayers.css';

export type DrawLayerRowItem = {
  readonly id: NodeId;
  readonly name: string;
  readonly color: string;
  readonly visible: boolean;
  readonly effectiveVisible: boolean;
  readonly locked: boolean;
  readonly sketchCount: number;
};

export type DrawLayerSketchItem = {
  readonly id: NodeId;
  readonly name: string;
  readonly currentLayerId: NodeId | null;
  readonly is3d: boolean;
  readonly locked: boolean;
};

export type DrawLayersPanelProps = {
  readonly layers: readonly DrawLayerRowItem[];
  readonly activeLayerId: NodeId | null;
  readonly sketches: readonly DrawLayerSketchItem[];
  readonly onAddLayer: () => void;
  readonly onSelectActiveLayer: (layerId: NodeId) => void;
  readonly onRenameLayer: (layerId: NodeId, name: string) => void;
  readonly onReorderLayer: (layerId: NodeId, direction: -1 | 1) => void;
  readonly onToggleLayerVisible: (layerId: NodeId) => void;
  readonly onToggleLayerLocked: (layerId: NodeId) => void;
  readonly onDeleteLayer: (layerId: NodeId) => void;
  readonly onAssignSketchLayer: (sketchId: NodeId, targetLayerId: NodeId | null) => void;
  readonly onRemoveSketchFromLayer: (sketchId: NodeId) => void;
  readonly onClose: () => void;
};

function LayerRowTop(props: {
  readonly layer: DrawLayerRowItem;
  readonly renaming: boolean;
  readonly renameDraft: string;
  readonly onChangeRename: (value: string) => void;
  readonly onCommitRename: () => void;
  readonly onCancelRename: () => void;
  readonly onSelect: () => void;
}): ReactElement {
  const { layer } = props;
  return (
    <div className="draw-layers-row__top">
      <span
        className="draw-layers-row__swatch"
        style={{ backgroundColor: layer.color }}
        aria-hidden="true"
      />
      {props.renaming ? (
        <input
          type="text"
          className="draw-layers-row__input"
          data-testid={`draw-layer-rename-input-${layer.id}`}
          value={props.renameDraft}
          autoFocus
          onChange={(e) => {
            props.onChangeRename(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              props.onCommitRename();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              props.onCancelRename();
            }
          }}
          onBlur={props.onCommitRename}
        />
      ) : (
        <button
          type="button"
          className="draw-layers-row__select"
          data-testid={`draw-layer-select-${layer.id}`}
          disabled={layer.locked}
          onClick={props.onSelect}
        >
          {layer.name} ({layer.sketchCount})
        </button>
      )}
    </div>
  );
}

type LayerBtnDef = {
  readonly key: string;
  readonly testId: string;
  readonly label: string;
  readonly aria: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
};

function buildLayerActionDefs(
  layer: DrawLayerRowItem,
  isFirst: boolean,
  isLast: boolean,
  onStartRename: () => void,
  panel: DrawLayersPanelProps,
): readonly LayerBtnDef[] {
  return [
    {
      key: 'up',
      testId: `draw-layer-up-${layer.id}`,
      label: 'Up',
      aria: 'Move layer up',
      disabled: isFirst || layer.locked,
      onClick: () => {
        panel.onReorderLayer(layer.id, -1);
      },
    },
    {
      key: 'dn',
      testId: `draw-layer-down-${layer.id}`,
      label: 'Dn',
      aria: 'Move layer down',
      disabled: isLast || layer.locked,
      onClick: () => {
        panel.onReorderLayer(layer.id, 1);
      },
    },
    {
      key: 'ren',
      testId: `draw-layer-rename-${layer.id}`,
      label: 'Ren',
      aria: 'Rename layer',
      disabled: layer.locked,
      onClick: onStartRename,
    },
    {
      key: 'del',
      testId: `draw-layer-delete-${layer.id}`,
      label: 'Del',
      aria: 'Delete layer',
      disabled: layer.locked,
      onClick: () => {
        panel.onDeleteLayer(layer.id);
      },
    },
  ];
}

function LayerRowActions(props: {
  readonly layer: DrawLayerRowItem;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly onStartRename: () => void;
  readonly panel: DrawLayersPanelProps;
}): ReactElement {
  const { layer, isFirst, isLast, panel } = props;
  const textBtns = buildLayerActionDefs(layer, isFirst, isLast, props.onStartRename, panel);
  return (
    <div className="draw-layers-row__actions">
      <button
        type="button"
        className="draw-layers-panel__icon-btn"
        data-testid={`draw-layer-vis-${layer.id}`}
        data-visible={layer.visible ? 'true' : 'false'}
        aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
        onClick={() => {
          panel.onToggleLayerVisible(layer.id);
        }}
      >
        <UiIcon name={layer.visible ? 'eye' : 'eyeOff'} size={13} />
      </button>
      <button
        type="button"
        className="draw-layers-panel__icon-btn"
        data-testid={`draw-layer-lock-${layer.id}`}
        data-locked={layer.locked ? 'true' : 'false'}
        aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}
        onClick={() => {
          panel.onToggleLayerLocked(layer.id);
        }}
      >
        <UiIcon name={layer.locked ? 'lock' : 'unlock'} size={13} />
      </button>
      {textBtns.map((b) => (
        <button
          key={b.key}
          type="button"
          className="draw-layers-panel__icon-btn"
          data-testid={b.testId}
          aria-label={b.aria}
          disabled={b.disabled}
          onClick={b.onClick}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}

function LayerRowItemView(props: {
  readonly layer: DrawLayerRowItem;
  readonly active: boolean;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly renaming: boolean;
  readonly renameDraft: string;
  readonly onStartRename: () => void;
  readonly onChangeRename: (value: string) => void;
  readonly onCommitRename: () => void;
  readonly onCancelRename: () => void;
  readonly panel: DrawLayersPanelProps;
}): ReactElement {
  return (
    <div
      className={`draw-layers-row${props.active ? ' draw-layers-row--active' : ''}`}
      data-testid={`draw-layer-row-${props.layer.id}`}
      data-active={props.active ? 'true' : 'false'}
    >
      <LayerRowTop
        layer={props.layer}
        renaming={props.renaming}
        renameDraft={props.renameDraft}
        onChangeRename={props.onChangeRename}
        onCommitRename={props.onCommitRename}
        onCancelRename={props.onCancelRename}
        onSelect={() => {
          props.panel.onSelectActiveLayer(props.layer.id);
        }}
      />
      <LayerRowActions
        layer={props.layer}
        isFirst={props.isFirst}
        isLast={props.isLast}
        onStartRename={props.onStartRename}
        panel={props.panel}
      />
    </div>
  );
}

function LayerSketchesSection(props: {
  readonly sketches: readonly DrawLayerSketchItem[];
  readonly layers: readonly DrawLayerRowItem[];
  readonly unlockedLayers: readonly DrawLayerRowItem[];
  readonly onAssignSketchLayer: (sketchId: NodeId, targetLayerId: NodeId | null) => void;
  readonly onRemoveSketchFromLayer: (sketchId: NodeId) => void;
}): ReactElement | null {
  if (props.sketches.length === 0) return null;
  return (
    <div className="draw-layers-sketches" data-testid="draw-layers-sketches">
      <div className="draw-layers-sketches__label">Sketches in Project</div>
      {props.sketches.map((sketch) => (
        <div key={sketch.id} className="draw-layers-sketch-item">
          <span className="draw-layers-sketch-item__name">
            {sketch.name}
            {sketch.is3d ? ' (3D)' : ''}
          </span>
          <select
            aria-label={`Layer for ${sketch.name}`}
            data-testid={`draw-sketch-layer-select-${sketch.id}`}
            value={sketch.currentLayerId ?? ''}
            disabled={sketch.locked}
            onChange={(e) => {
              const val = e.target.value;
              props.onAssignSketchLayer(sketch.id, val === '' ? null : val);
            }}
          >
            <option value="">2D Folder</option>
            {props.unlockedLayers.map((layer) => (
              <option key={layer.id} value={layer.id}>
                {layer.name}
              </option>
            ))}
            {sketch.currentLayerId &&
            !props.unlockedLayers.some((l) => l.id === sketch.currentLayerId) ? (
              <option value={sketch.currentLayerId}>
                {props.layers.find((l) => l.id === sketch.currentLayerId)?.name ?? 'Locked Layer'}
              </option>
            ) : null}
          </select>
          {sketch.currentLayerId !== null ? (
            <button
              type="button"
              className="draw-layers-panel__icon-btn"
              data-testid={`draw-sketch-remove-layer-${sketch.id}`}
              aria-label={`Remove ${sketch.name} from layer`}
              disabled={sketch.locked}
              onClick={() => {
                props.onRemoveSketchFromLayer(sketch.id);
              }}
            >
              Remove
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Panel managing Outliner 2D DrawLayerNode items and sketch-to-layer assignments. */
export function DrawLayersPanel(props: DrawLayersPanelProps): ReactElement {
  const panelRef = useRef<HTMLElement>(null);
  const [renamingId, setRenamingId] = useState<NodeId | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  useDialogAutoFocus(panelRef, { onEscape: renamingId === null ? props.onClose : undefined });
  const unlockedLayers = props.layers.filter((l) => !l.locked);

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className="draw-layers-panel"
      data-testid="draw-layers-panel"
      aria-label="2D Layers"
    >
      <div className="draw-layers-panel__head">
        <span className="draw-layers-panel__title">2D Layers</span>
        <button
          type="button"
          className="draw-layers-panel__icon-btn"
          data-testid="draw-layers-close"
          aria-label="Close 2D Layers"
          onClick={props.onClose}
        >
          <UiIcon name="x" size={14} />
        </button>
      </div>
      <button
        type="button"
        className="draw-layers-panel__btn draw-layers-panel__btn--primary"
        data-testid="draw-layers-add"
        onClick={props.onAddLayer}
      >
        + Add Layer
      </button>
      <div className="draw-layers-panel__list" data-testid="draw-layers-list">
        {props.layers.length === 0 ? (
          <div className="draw-layers-panel__empty">
            No 2D layers yet. Finished sketches auto-send to the 2D folder.
          </div>
        ) : (
          props.layers.map((layer, index) => (
            <LayerRowItemView
              key={layer.id}
              layer={layer}
              active={layer.id === props.activeLayerId}
              isFirst={index === 0}
              isLast={index === props.layers.length - 1}
              renaming={renamingId === layer.id}
              renameDraft={renameDraft}
              onStartRename={() => {
                setRenamingId(layer.id);
                setRenameDraft(layer.name);
              }}
              onChangeRename={setRenameDraft}
              onCommitRename={() => {
                const trimmed = renameDraft.trim();
                if (trimmed.length > 0 && trimmed !== layer.name)
                  props.onRenameLayer(layer.id, trimmed);
                setRenamingId(null);
              }}
              onCancelRename={() => {
                setRenamingId(null);
              }}
              panel={props}
            />
          ))
        )}
      </div>
      <LayerSketchesSection
        sketches={props.sketches}
        layers={props.layers}
        unlockedLayers={unlockedLayers}
        onAssignSketchLayer={props.onAssignSketchLayer}
        onRemoveSketchFromLayer={props.onRemoveSketchFromLayer}
      />
    </section>
  );
}
