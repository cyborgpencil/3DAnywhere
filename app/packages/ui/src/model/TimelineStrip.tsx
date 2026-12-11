import type { Feature, FeatureStatus, RollbackTarget } from '@3da/core';
import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import { nameTooltip } from './timelineName';
import './model-chrome.css';

export type TimelineFeatureStatus = {
  readonly status: FeatureStatus;
  readonly message?: string | undefined;
};

export type TimelineStripProps = {
  readonly features: readonly Feature[];
  readonly rollback: RollbackTarget;
  readonly selectedFeatureId: string | null;
  readonly editingFeatureId?: string | null | undefined;
  readonly featureStatuses?: Readonly<Record<string, TimelineFeatureStatus>> | undefined;
  readonly onSelect: (featureId: string) => void;
  readonly onEdit: (featureId: string) => void;
  readonly onSuppress: (featureId: string, suppressed: boolean) => void;
  readonly onRollbackAfter: (featureId: string | null) => void;
  readonly onSetRollback?: ((rollback: RollbackTarget) => void) | undefined;
  readonly onMove: (featureId: string, direction: -1 | 1) => void;
};

function isRolled(
  featureId: string,
  features: readonly Feature[],
  rollback: RollbackTarget,
): boolean {
  if (rollback.mode === 'end') {
    return false;
  }
  if (rollback.mode === 'start') {
    return true;
  }
  const end = features.findIndex((feature) => feature.id === rollback.featureId);
  const index = features.findIndex((feature) => feature.id === featureId);
  return end >= 0 && index > end;
}

function itemClass(
  feature: Feature,
  selected: boolean,
  editing: boolean,
  rolled: boolean,
  failed: boolean,
): string {
  return [
    'timeline-item',
    selected ? 'timeline-item--selected' : '',
    editing ? 'timeline-item--editing' : '',
    feature.suppressed ? 'timeline-item--suppressed' : '',
    rolled ? 'timeline-item--rolled' : '',
    failed ? 'timeline-item--failed' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function ActionButton(props: {
  readonly testId: string;
  readonly label: string;
  readonly onAction: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="timeline-item__btn"
      data-testid={props.testId}
      onClick={(event) => {
        event.stopPropagation();
        props.onAction();
      }}
    >
      {props.label}
    </button>
  );
}

function TimelineActions(props: {
  readonly feature: Feature;
  readonly needsRepick?: boolean;
  readonly onEdit: TimelineStripProps['onEdit'];
  readonly onSuppress: TimelineStripProps['onSuppress'];
  readonly onRollbackAfter: TimelineStripProps['onRollbackAfter'];
  readonly onMove: TimelineStripProps['onMove'];
}): ReactElement {
  const { feature } = props;
  return (
    <div
      className="timeline-item__actions"
      data-testid={`timeline-actions-${feature.id}`}
      onDoubleClick={(event) => {
        event.stopPropagation();
      }}
    >
      {props.needsRepick ? (
        <ActionButton
          testId={`timeline-repick-${feature.id}`}
          label={feature.kind === 'direct-edit' ? 'Re-pick face' : 'Re-pick'}
          onAction={() => {
            props.onEdit(feature.id);
          }}
        />
      ) : null}
      <ActionButton
        testId={`timeline-edit-${feature.id}`}
        label="Edit"
        onAction={() => {
          props.onEdit(feature.id);
        }}
      />
      <ActionButton
        testId={`timeline-suppress-${feature.id}`}
        label={feature.suppressed ? 'Unhide' : 'Suppress'}
        onAction={() => {
          props.onSuppress(feature.id, !feature.suppressed);
        }}
      />
      <ActionButton
        testId={`timeline-rollback-${feature.id}`}
        label="Rollback"
        onAction={() => {
          props.onRollbackAfter(feature.id);
        }}
      />
      <ActionButton
        testId={`timeline-up-${feature.id}`}
        label="Up"
        onAction={() => {
          props.onMove(feature.id, -1);
        }}
      />
      <ActionButton
        testId={`timeline-down-${feature.id}`}
        label="Down"
        onAction={() => {
          props.onMove(feature.id, 1);
        }}
      />
    </div>
  );
}

function renderTimelineRow(feature: Feature, props: TimelineStripProps): ReactElement {
  const featStatus = props.featureStatuses?.[feature.id];
  const failed = featStatus?.status === 'failed';
  const statusTone =
    featStatus && (featStatus.status === 'warning' || featStatus.status === 'failed')
      ? featStatus
      : null;
  const editing = props.editingFeatureId === feature.id;
  return (
    <div
      key={feature.id}
      className={itemClass(
        feature,
        props.selectedFeatureId === feature.id,
        editing,
        isRolled(feature.id, props.features, props.rollback),
        failed,
      )}
      data-status={featStatus?.status ?? 'ok'}
      data-tooltip={failed ? featStatus.message : undefined}
      data-testid={`timeline-item-${feature.id}`}
      onDoubleClick={() => {
        props.onEdit(feature.id);
      }}
    >
      <button
        type="button"
        className="timeline-item__name"
        data-tooltip={nameTooltip(feature.name, failed ? featStatus.message : undefined)}
        data-testid={`timeline-name-${feature.id}`}
        onClick={() => {
          props.onSelect(feature.id);
        }}
      >
        {feature.kind === 'boolean' ? <UiIcon name="boolean" size={13} /> : null}
        <span className="timeline-item__label">{feature.name}</span>
        {editing ? (
          <span
            className="timeline-item__editing-badge"
            data-testid={`timeline-editing-${feature.id}`}
          >
            Editing
          </span>
        ) : null}
        {statusTone ? (
          <span
            className="timeline-item__status"
            data-tooltip={statusTone.message ?? statusTone.status}
            aria-label={statusTone.message ?? statusTone.status}
          >
            <UiIcon name="warning" size={12} color="#ff8a3d" />
          </span>
        ) : null}
      </button>
      <TimelineActions
        feature={feature}
        needsRepick={featStatus?.status === 'warning' || featStatus?.status === 'failed'}
        onEdit={props.onEdit}
        onSuppress={props.onSuppress}
        onRollbackAfter={props.onRollbackAfter}
        onMove={props.onMove}
      />
    </div>
  );
}

/** Chronological feature timeline shown inside the Features slide-out panel. */
export function TimelineStrip(props: TimelineStripProps): ReactElement | null {
  if (props.features.length === 0) {
    return null;
  }
  return (
    <div className="timeline-strip" data-testid="timeline-strip">
      <div className="timeline-strip__title">Timeline</div>
      {props.features.map((feature) => renderTimelineRow(feature, props))}
      <button
        type="button"
        className="timeline-item__btn"
        data-testid="timeline-rollback-end"
        onClick={() => {
          props.onRollbackAfter(null);
        }}
      >
        To end
      </button>
    </div>
  );
}
