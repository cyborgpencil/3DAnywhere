import type { Feature, FeatureStatus, RollbackTarget } from '@3da/core';
import type { ReactElement, MouseEvent } from 'react';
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
  readonly featureStatuses?: Readonly<Record<string, TimelineFeatureStatus>> | undefined;
  readonly onSelect: (featureId: string) => void;
  readonly onEdit: (featureId: string) => void;
  readonly onSuppress: (featureId: string, suppressed: boolean) => void;
  readonly onRollbackAfter: (featureId: string | null) => void;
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

function itemClass(feature: Feature, selected: boolean, rolled: boolean, failed: boolean): string {
  return [
    'timeline-item',
    selected ? 'timeline-item--selected' : '',
    feature.suppressed ? 'timeline-item--suppressed' : '',
    rolled ? 'timeline-item--rolled' : '',
    failed ? 'timeline-item--failed' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function TimelineActions(props: {
  readonly feature: Feature;
  readonly onEdit: TimelineStripProps['onEdit'];
  readonly onSuppress: TimelineStripProps['onSuppress'];
  readonly onRollbackAfter: TimelineStripProps['onRollbackAfter'];
  readonly onMove: TimelineStripProps['onMove'];
}): ReactElement {
  const stop = (event: MouseEvent<HTMLButtonElement>, fn: () => void): void => {
    event.stopPropagation();
    fn();
  };
  const { feature } = props;
  return (
    <div className="timeline-item__actions" data-testid={`timeline-actions-${feature.id}`}>
      {feature.kind === 'move' || feature.kind === 'split' ? null : (
        <button
          type="button"
          className="timeline-item__btn"
          data-testid={`timeline-edit-${feature.id}`}
          onClick={(event) => {
            stop(event, () => {
              props.onEdit(feature.id);
            });
          }}
        >
          Edit
        </button>
      )}
      <button
        type="button"
        className="timeline-item__btn"
        data-testid={`timeline-suppress-${feature.id}`}
        onClick={(event) => {
          stop(event, () => {
            props.onSuppress(feature.id, !feature.suppressed);
          });
        }}
      >
        {feature.suppressed ? 'Unhide' : 'Suppress'}
      </button>
      <button
        type="button"
        className="timeline-item__btn"
        data-testid={`timeline-rollback-${feature.id}`}
        onClick={(event) => {
          stop(event, () => {
            props.onRollbackAfter(feature.id);
          });
        }}
      >
        Rollback
      </button>
      <button
        type="button"
        className="timeline-item__btn"
        data-testid={`timeline-up-${feature.id}`}
        onClick={(event) => {
          stop(event, () => {
            props.onMove(feature.id, -1);
          });
        }}
      >
        Up
      </button>
      <button
        type="button"
        className="timeline-item__btn"
        data-testid={`timeline-down-${feature.id}`}
        onClick={(event) => {
          stop(event, () => {
            props.onMove(feature.id, 1);
          });
        }}
      >
        Down
      </button>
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
      {props.features.map((feature) => {
        const featStatus = props.featureStatuses?.[feature.id];
        const failed = featStatus?.status === 'failed';
        const statusTone =
          featStatus && (featStatus.status === 'warning' || featStatus.status === 'failed')
            ? featStatus
            : null;
        return (
          <div
            key={feature.id}
            className={itemClass(
              feature,
              props.selectedFeatureId === feature.id,
              isRolled(feature.id, props.features, props.rollback),
              failed,
            )}
            data-status={featStatus?.status ?? 'ok'}
            data-tooltip={failed ? featStatus.message : undefined}
            data-testid={`timeline-item-${feature.id}`}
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
              onEdit={props.onEdit}
              onSuppress={props.onSuppress}
              onRollbackAfter={props.onRollbackAfter}
              onMove={props.onMove}
            />
          </div>
        );
      })}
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
