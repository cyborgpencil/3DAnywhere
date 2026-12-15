import { useRef, type ReactElement } from 'react';
import type { Feature, FeatureStatus, RollbackTarget } from '@3da/core';
import { UiIcon } from '../components/Icons';
import { useTouchLongPress } from '../shell/useTouchLongPress';
import type { FeaturePopupRect, FeaturePopupSide } from './featurePopupTypes';
import { nameTooltip } from './timelineName';
import './model-chrome.css';

export type TimelineFeatureStatus = {
  readonly status: FeatureStatus;
  readonly message?: string | undefined;
  readonly brokenRefKind?: 'face' | 'edge' | 'body' | 'sketch' | 'plane' | 'axis' | undefined;
  readonly downstreamCount?: number | undefined;
  readonly upstreamIds?: readonly string[] | undefined;
  readonly downstreamIds?: readonly string[] | undefined;
  readonly canMoveUp?: boolean | undefined;
  readonly canMoveDown?: boolean | undefined;
  readonly moveUpBlockedReason?: string | undefined;
  readonly moveDownBlockedReason?: string | undefined;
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
  readonly onOpenFeatureMenu?:
    | ((
        featureId: string,
        anchorRect: FeaturePopupRect,
        preferredSide: FeaturePopupSide,
        coarse: boolean,
      ) => void)
    | undefined;
  readonly onDelete?: ((featureId: string) => void) | undefined;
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
  readonly disabled?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onAction: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="timeline-item__btn"
      data-testid={props.testId}
      disabled={props.disabled}
      data-tooltip={props.tooltip}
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
  readonly featStatus?: TimelineFeatureStatus | undefined;
  readonly onEdit: TimelineStripProps['onEdit'];
  readonly onSuppress: TimelineStripProps['onSuppress'];
  readonly onRollbackAfter: TimelineStripProps['onRollbackAfter'];
  readonly onMove: TimelineStripProps['onMove'];
}): ReactElement {
  const { feature, featStatus } = props;
  const upDisabled = featStatus?.canMoveUp === false;
  const downDisabled = featStatus?.canMoveDown === false;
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
        disabled={upDisabled}
        tooltip={upDisabled ? featStatus.moveUpBlockedReason : undefined}
        onAction={() => {
          props.onMove(feature.id, -1);
        }}
      />
      <ActionButton
        testId={`timeline-down-${feature.id}`}
        label="Down"
        disabled={downDisabled}
        tooltip={downDisabled ? featStatus.moveDownBlockedReason : undefined}
        onAction={() => {
          props.onMove(feature.id, 1);
        }}
      />
    </div>
  );
}

function isTimelineIgnoredLongPressTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('.timeline-item__actions, .timeline-item__more'));
}

function handleTimelineRowKeyDown(
  e: React.KeyboardEvent<HTMLDivElement>,
  featureId: string,
  strip: TimelineStripProps,
  openMenuAt: (coarse: boolean) => void,
): void {
  if ((e.key === 'Delete' || e.key === 'Backspace') && strip.onDelete) {
    e.preventDefault();
    e.stopPropagation();
    strip.onDelete(featureId);
  } else if (e.key === 'F2' && strip.onOpenFeatureMenu) {
    e.preventDefault();
    e.stopPropagation();
    strip.onSelect(featureId);
    openMenuAt(false);
  }
}

function useTimelineRowMenu(
  featureId: string,
  strip: TimelineStripProps,
  rowRef: React.RefObject<HTMLDivElement | null>,
) {
  const openMenuAt = (coarse: boolean): void => {
    const el = rowRef.current;
    if (!el || !strip.onOpenFeatureMenu) return;
    const rect = el.getBoundingClientRect();
    strip.onOpenFeatureMenu(
      featureId,
      { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      'right',
      coarse,
    );
  };
  const touch = useTouchLongPress(() => {
    strip.onSelect(featureId);
    openMenuAt(true);
  }, isTimelineIgnoredLongPressTarget);
  return {
    openMenuAt,
    touch,
    onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => {
      if (!strip.onOpenFeatureMenu) return;
      e.preventDefault();
      e.stopPropagation();
      strip.onSelect(featureId);
      openMenuAt(false);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      handleTimelineRowKeyDown(e, featureId, strip, openMenuAt);
    },
  };
}

function resolveDagRelation(
  featureId: string,
  strip: TimelineStripProps,
): 'upstream' | 'downstream' | undefined {
  const selId = strip.selectedFeatureId;
  if (!selId || selId === featureId) return undefined;
  const selStatus = strip.featureStatuses?.[selId];
  if (!selStatus) return undefined;
  if (selStatus.upstreamIds?.includes(featureId)) return 'upstream';
  if (selStatus.downstreamIds?.includes(featureId)) return 'downstream';
  return undefined;
}

function rowContainerClass(
  feature: Feature,
  strip: TimelineStripProps,
  failed: boolean,
  dagRelation: 'upstream' | 'downstream' | undefined,
): string {
  const base = itemClass(
    feature,
    strip.selectedFeatureId === feature.id,
    strip.editingFeatureId === feature.id,
    isRolled(feature.id, strip.features, strip.rollback),
    failed,
  );
  if (dagRelation === 'upstream') return `${base} timeline-item--dag-up`;
  if (dagRelation === 'downstream') return `${base} timeline-item--dag-down`;
  return base;
}

function TimelineRow(props: {
  readonly feature: Feature;
  readonly strip: TimelineStripProps;
}): ReactElement {
  const { feature, strip } = props;
  const rowRef = useRef<HTMLDivElement>(null);
  const featStatus = strip.featureStatuses?.[feature.id];
  const hasBrokenRef = featStatus?.brokenRefKind !== undefined;
  const failed = featStatus?.status === 'failed' || hasBrokenRef;
  const statusTone =
    featStatus &&
    (featStatus.status === 'warning' || featStatus.status === 'failed' || hasBrokenRef)
      ? featStatus
      : null;
  const dagRelation = resolveDagRelation(feature.id, strip);
  const rowMenu = useTimelineRowMenu(feature.id, strip, rowRef);

  return (
    <div
      ref={rowRef}
      className={rowContainerClass(feature, strip, failed, dagRelation)}
      data-status={featStatus?.status ?? 'ok'}
      data-dag-relation={dagRelation}
      data-tooltip={failed ? featStatus.message : undefined}
      data-testid={`timeline-item-${feature.id}`}
      onDoubleClick={() => {
        strip.onEdit(feature.id);
      }}
      onPointerDown={rowMenu.touch.onPointerDown}
      onPointerMove={rowMenu.touch.onPointerMove}
      onPointerUp={rowMenu.touch.onPointerEnd}
      onPointerCancel={rowMenu.touch.onPointerEnd}
      onClickCapture={(e) => {
        if (rowMenu.touch.consumeFiredClick()) e.stopPropagation();
      }}
      onContextMenu={rowMenu.onContextMenu}
      onKeyDown={rowMenu.onKeyDown}
    >
      <TimelineRowNameButton
        feature={feature}
        editing={strip.editingFeatureId === feature.id}
        failed={failed}
        statusTone={statusTone}
        downstreamCount={featStatus?.downstreamCount}
        onSelect={strip.onSelect}
      />
      {strip.onOpenFeatureMenu ? (
        <button
          type="button"
          className="timeline-item__more"
          aria-label={`Actions for ${feature.name}`}
          data-tooltip="Feature actions"
          data-testid={`timeline-more-${feature.id}`}
          onClick={(e) => {
            e.stopPropagation();
            strip.onSelect(feature.id);
            rowMenu.openMenuAt(false);
          }}
        >
          <UiIcon name="menu" size={13} />
        </button>
      ) : null}
      <TimelineActions
        feature={feature}
        needsRepick={
          featStatus?.status === 'warning' || featStatus?.status === 'failed' || hasBrokenRef
        }
        featStatus={featStatus}
        onEdit={strip.onEdit}
        onSuppress={strip.onSuppress}
        onRollbackAfter={strip.onRollbackAfter}
        onMove={strip.onMove}
      />
    </div>
  );
}

function TimelineRowNameButton(props: {
  readonly feature: Feature;
  readonly editing: boolean;
  readonly failed: boolean;
  readonly statusTone: NonNullable<TimelineStripProps['featureStatuses']>[string] | null;
  readonly downstreamCount?: number | undefined;
  readonly onSelect: (id: string) => void;
}): ReactElement {
  const { feature, editing, failed, statusTone, downstreamCount, onSelect } = props;
  const brokenKind = statusTone?.brokenRefKind;
  return (
    <button
      type="button"
      className="timeline-item__name"
      data-tooltip={nameTooltip(feature.name, failed ? statusTone?.message : undefined)}
      data-testid={`timeline-name-${feature.id}`}
      onClick={() => {
        onSelect(feature.id);
      }}
    >
      {feature.kind === 'boolean' ? <UiIcon name="boolean" size={13} /> : null}
      <span className="timeline-item__label">{feature.name}</span>
      {downstreamCount !== undefined && downstreamCount > 0 ? (
        <span
          className="timeline-item__deps-badge"
          data-testid={`timeline-deps-${feature.id}`}
          aria-label={`${String(downstreamCount)} downstream ${downstreamCount === 1 ? 'dependency' : 'dependencies'}`}
        >
          {downstreamCount} {downstreamCount === 1 ? 'dep' : 'deps'}
        </span>
      ) : null}
      {brokenKind ? (
        <span
          className="timeline-item__broken-badge"
          data-testid={`timeline-broken-ref-${feature.id}`}
          data-tooltip={statusTone.message ?? `Broken ${brokenKind} reference`}
        >
          Broken {brokenKind}
        </span>
      ) : null}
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
      {props.features.map((feature) => (
        <TimelineRow key={feature.id} feature={feature} strip={props} />
      ))}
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
