import { useRef, type ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus, useOutsideClickClose } from '../popups/dialogHooks';
import { SketchLayersSection, type SketchLayersSectionProps } from './SketchLayersSection';
import { TimelineStrip, type TimelineStripProps } from './TimelineStrip';
import './model-chrome.css';

export type FeaturesPanelProps = TimelineStripProps & {
  readonly outlinerOpen: boolean;
  readonly componentName?: string | undefined;
  readonly sketchLayers?: SketchLayersSectionProps | undefined;
  readonly onToggleOutliner: () => void;
  readonly onClose: () => void;
  /**
   * False while a tool panel is open: Esc then cancels the tool first (tool behaviour contract,
   * design/DESIGN.md §4) instead of closing the Features panel. Defaults to true.
   */
  readonly escapeCloses?: boolean | undefined;
};

/** Left slide-out Features panel holding the timeline and an Outliner entry (main UI v2). */
export function FeaturesPanel(props: FeaturesPanelProps): ReactElement {
  const panelRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(panelRef, {
    onEscape: props.escapeCloses === false ? undefined : props.onClose,
  });
  useOutsideClickClose(panelRef, true, props.onClose, [
    'rail-features',
    'rail-pull-left',
    'feature-action-popup',
    'delete-feature-confirm-dialog',
  ]);
  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className="features-panel"
      data-testid="features-panel"
      aria-label="Features"
    >
      <div className="features-panel__hd">
        <span>Features</span>
        {props.componentName ? (
          <span
            className="outliner-row__tag outliner-row__tag--muted"
            data-testid="features-active-component"
          >
            {props.componentName}
          </span>
        ) : null}
        <button
          type="button"
          className="features-panel__close"
          aria-label="Close Features"
          data-tooltip="Close Features (Esc)"
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={props.onClose}
          data-testid="features-close"
        >
          <UiIcon name="x" size={14} />
        </button>
      </div>
      <button
        type="button"
        className={`features-panel__outliner${props.outlinerOpen ? ' features-panel__outliner--on' : ''}`}
        aria-pressed={props.outlinerOpen}
        onClick={props.onToggleOutliner}
        data-testid="features-open-outliner"
      >
        <UiIcon name="layers" size={15} />
        <span>Outliner</span>
        <span className="features-panel__outliner-tag">{props.outlinerOpen ? 'Open' : 'Tree'}</span>
      </button>
      <div className="features-panel__body">
        {props.sketchLayers ? <SketchLayersSection {...props.sketchLayers} /> : null}
        {props.features.length === 0 ? (
          <p className="features-panel__empty">No features yet</p>
        ) : (
          <TimelineStrip
            features={props.features}
            rollback={props.rollback}
            selectedFeatureId={props.selectedFeatureId}
            editingFeatureId={props.editingFeatureId}
            featureStatuses={props.featureStatuses}
            onSelect={props.onSelect}
            onEdit={props.onEdit}
            onSuppress={props.onSuppress}
            onRollbackAfter={props.onRollbackAfter}
            onMove={props.onMove}
            onOpenFeatureMenu={props.onOpenFeatureMenu}
            onDelete={props.onDelete}
          />
        )}
      </div>
    </section>
  );
}
