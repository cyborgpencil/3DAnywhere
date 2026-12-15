import { useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { UiIcon } from '../components/Icons';
import {
  buildBottomTimelineEntries,
  computeStepRollback,
  type BottomContextAction,
  type BottomTimelineData,
  type BottomTimelineEntry,
} from './bottomTimelineModel';
import { BottomTimelineTrack } from './BottomTimelineTrack';

export type BottomTabItem = {
  readonly id: string;
  readonly label: string;
  readonly kind: 'part' | 'sketch';
  readonly active: boolean;
};

export type BottomTabsProps = {
  readonly tabs: readonly BottomTabItem[];
  readonly projectName: string;
  readonly newSketchOpen: boolean;
  readonly filesMenuOpen: boolean;
  readonly settingsMenuOpen?: boolean | undefined;
  readonly timeline?: BottomTimelineData | undefined;
  readonly onSelectTab: (tab: BottomTabItem) => void;
  readonly onAddSketch: () => void;
  readonly onToggleFilesMenu: () => void;
  readonly onToggleSettingsMenu?: (() => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
  readonly cursorReadout?: string | null | undefined;
  readonly cursorReadoutSlot?: ReactNode | undefined;
};

function StepControlButton(props: {
  readonly testId: string;
  readonly className?: string | undefined;
  readonly label: string;
  readonly glyph: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
  readonly onHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      className={
        props.className ? `bottom-timeline__step ${props.className}` : 'bottom-timeline__step'
      }
      aria-label={props.label}
      data-tooltip={props.label}
      data-testid={props.testId}
      disabled={props.disabled}
      onClick={() => {
        props.onHint?.(null);
        props.onClick();
      }}
      onPointerEnter={() => {
        props.onHint?.(props.label);
      }}
      onPointerLeave={() => {
        props.onHint?.(null);
      }}
    >
      <span aria-hidden="true">{props.glyph}</span>
    </button>
  );
}

function BottomContextActions(props: {
  readonly actions: readonly BottomContextAction[];
  readonly newSketchOpen: boolean;
  readonly onAddSketch: () => void;
  readonly onHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const suppressHintUntilRef = useRef(0);
  const showHint = (text: string): void => {
    if (performance.now() >= suppressHintUntilRef.current) props.onHint?.(text);
  };
  const markClicked = (): void => {
    suppressHintUntilRef.current = performance.now() + 250;
    props.onHint?.(null);
  };
  const visible = props.actions.slice(0, 2);
  const hasAddTestId = visible.some((action) => action.testId === 'bottom-tab-add');
  return (
    <div className="bottom-timeline__actions" data-testid="bottom-context-actions">
      {visible.map((action, index) => {
        const isPrimary = action.primary ?? index === 0;
        const cls = [
          'bottom-timeline__ctx',
          isPrimary ? 'bottom-timeline__ctx--primary' : 'bottom-timeline__ctx--desktop',
          action.active ? 'bottom-tabs__tab--sel' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const tip = action.tooltip ?? action.label;
        return (
          <button
            key={action.id}
            type="button"
            className={cls}
            data-testid={action.testId ?? `bottom-ctx-action-${String(index)}`}
            data-tooltip={tip}
            aria-expanded={action.testId === 'bottom-tab-add' ? props.newSketchOpen : undefined}
            onClick={() => {
              markClicked();
              action.onAction();
            }}
            onPointerEnter={() => {
              showHint(tip);
            }}
            onPointerLeave={() => {
              props.onHint?.(null);
            }}
          >
            <span className="bottom-timeline__label-full">{action.label}</span>
            <span className="bottom-timeline__label-short">
              {action.shortLabel ?? action.label}
            </span>
          </button>
        );
      })}
      {!hasAddTestId ? (
        <button
          type="button"
          className={`bottom-tabs__tab bottom-tabs__add${props.newSketchOpen ? ' bottom-tabs__tab--sel' : ''}`}
          aria-label="New sketch"
          aria-expanded={props.newSketchOpen}
          data-tooltip="New sketch"
          onClick={() => {
            markClicked();
            props.onAddSketch();
          }}
          onPointerEnter={() => {
            showHint('New sketch');
          }}
          onPointerLeave={() => {
            props.onHint?.(null);
          }}
          data-testid="bottom-tab-add"
        >
          <UiIcon name="plus" size={14} />
        </button>
      ) : null}
    </div>
  );
}

function StickyFilesButton(props: {
  readonly projectName: string;
  readonly filesMenuOpen: boolean;
  readonly onToggleFilesMenu: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      className={`bottom-tabs__tab bottom-tabs__files${props.filesMenuOpen ? ' bottom-tabs__tab--sel' : ''}`}
      aria-expanded={props.filesMenuOpen}
      data-tooltip={`Files · ${props.projectName}`}
      onClick={() => {
        props.onButtonHint?.(null);
        props.onToggleFilesMenu();
      }}
      onPointerEnter={() => {
        props.onButtonHint?.(`Files · ${props.projectName}`);
      }}
      onPointerLeave={() => {
        props.onButtonHint?.(null);
      }}
      data-testid="bottom-files"
    >
      <UiIcon name="folder" size={14} />
      <span>Files</span>
      <span className="bottom-tabs__project">· {props.projectName}</span>
    </button>
  );
}

function StickySettingsButton(props: {
  readonly settingsMenuOpen: boolean;
  readonly onToggleSettingsMenu: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      className={`bottom-tabs__tab bottom-tabs__settings${props.settingsMenuOpen ? ' bottom-tabs__tab--sel' : ''}`}
      aria-label="Settings"
      aria-expanded={props.settingsMenuOpen}
      data-tooltip="Settings"
      onClick={() => {
        props.onButtonHint?.(null);
        props.onToggleSettingsMenu();
      }}
      onPointerEnter={() => {
        props.onButtonHint?.('Settings');
      }}
      onPointerLeave={() => {
        props.onButtonHint?.(null);
      }}
      data-testid="rail-settings"
    >
      <UiIcon name="settings" size={16} />
    </button>
  );
}

function BottomTimelineLeftPill(props: {
  readonly timeline: BottomTimelineData | undefined;
  readonly entries: readonly BottomTimelineEntry[];
  readonly barIndex: number;
  readonly slotRefs: React.RefObject<Map<number, HTMLElement>>;
  readonly onToggleGroup: (instanceId: string) => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const { entries, barIndex, timeline } = props;
  const startTarget = computeStepRollback(entries, barIndex, 'start');
  const backTarget = computeStepRollback(entries, barIndex, 'back');
  const forwardTarget = computeStepRollback(entries, barIndex, 'forward');
  return (
    <div
      className="bottom-timeline__pill bottom-timeline__pill--left"
      data-testid="bottom-timeline-left"
    >
      <StepControlButton
        testId="timeline-step-start"
        className="bottom-timeline__step--desktop"
        label="Rollback to start"
        glyph="⏮"
        disabled={!timeline || startTarget === null}
        onClick={() => {
          if (timeline && startTarget) timeline.onSetRollback(startTarget);
        }}
        onHint={props.onButtonHint}
      />
      <StepControlButton
        testId="timeline-step-back"
        label="Step back"
        glyph="◀"
        disabled={!timeline || backTarget === null}
        onClick={() => {
          if (timeline && backTarget) timeline.onSetRollback(backTarget);
        }}
        onHint={props.onButtonHint}
      />
      <BottomTimelineTrack
        entries={entries}
        barIndex={barIndex}
        slotRefs={props.slotRefs}
        onToggleGroup={props.onToggleGroup}
        timeline={timeline}
        onHint={props.onButtonHint}
      />
      <StepControlButton
        testId="timeline-step-forward"
        label="Step forward"
        glyph="▶"
        disabled={!timeline || forwardTarget === null}
        onClick={() => {
          if (timeline && forwardTarget) timeline.onSetRollback(forwardTarget);
        }}
        onHint={props.onButtonHint}
      />
    </div>
  );
}

/**
 * Option A hybrid bottom rail: compact chronological feature timeline with collapsed parametric
 * generator chips, rollback bar/steps, contextual selection actions, status, and sticky Files.
 */
export function BottomTabs(props: BottomTabsProps): ReactElement {
  const [expandedGroupIds, setExpandedGroupIds] = useState<ReadonlySet<string>>(() => new Set());
  const slotRefs = useRef(new Map<number, HTMLElement>());
  const timeline = props.timeline;

  const { entries, barIndex } = useMemo(() => {
    if (!timeline) return { entries: [] as readonly BottomTimelineEntry[], barIndex: 0 };
    return buildBottomTimelineEntries({
      features: timeline.features,
      parametricObjects: timeline.parametricObjects,
      rollback: timeline.rollback,
      selectedFeatureId: timeline.selectedFeatureId,
      editingFeatureId: timeline.editingFeatureId,
      featureStatuses: timeline.featureStatuses,
      expandedGroupIds,
    });
  }, [expandedGroupIds, timeline]);

  const bodyCount = timeline?.bodyCount ?? 0;

  return (
    <nav
      className="bottom-tabs"
      data-testid="bottom-tabs"
      aria-label="Feature timeline, files, and settings"
    >
      <BottomTimelineLeftPill
        timeline={timeline}
        entries={entries}
        barIndex={barIndex}
        slotRefs={slotRefs}
        onToggleGroup={(instanceId) => {
          setExpandedGroupIds((prev) => {
            const next = new Set(prev);
            if (next.has(instanceId)) next.delete(instanceId);
            else next.add(instanceId);
            return next;
          });
        }}
        onButtonHint={props.onButtonHint}
      />

      <div
        className="bottom-timeline__pill bottom-timeline__pill--right"
        data-testid="bottom-timeline-right"
      >
        <BottomContextActions
          actions={timeline?.contextActions ?? []}
          newSketchOpen={props.newSketchOpen}
          onAddSketch={props.onAddSketch}
          onHint={props.onButtonHint}
        />
        <div className="bottom-timeline__status" data-testid="bottom-status">
          {bodyCount > 0 ? (
            <span className="bottom-timeline__bodies" data-testid="bottom-body-count">
              {bodyCount} {bodyCount === 1 ? 'body' : 'bodies'}
            </span>
          ) : null}
          {props.cursorReadoutSlot ??
            (props.cursorReadout ? (
              <span className="bottom-tabs__cursor" data-testid="cursor-readout">
                {props.cursorReadout}
              </span>
            ) : null)}
        </div>
        <StickyFilesButton
          projectName={props.projectName}
          filesMenuOpen={props.filesMenuOpen}
          onToggleFilesMenu={props.onToggleFilesMenu}
          onButtonHint={props.onButtonHint}
        />
        {props.onToggleSettingsMenu ? (
          <StickySettingsButton
            settingsMenuOpen={Boolean(props.settingsMenuOpen)}
            onToggleSettingsMenu={props.onToggleSettingsMenu}
            onButtonHint={props.onButtonHint}
          />
        ) : null}
      </div>
    </nav>
  );
}
