import { useRef, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import type { FeaturePopupRect, FeaturePopupSide } from '../model/featurePopupTypes';
import { useTouchLongPress } from '../shell/useTouchLongPress';
import {
  computeRollbackForSlot,
  computeStepRollback,
  type BottomTimelineData,
  type BottomTimelineEntry,
} from './bottomTimelineModel';

function resolveSlotFromClientX(
  clientX: number,
  entryCount: number,
  slotEls: ReadonlyMap<number, HTMLElement>,
): number {
  for (let i = 0; i < entryCount; i += 1) {
    const el = slotEls.get(i);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (clientX < rect.left + rect.width / 2) {
      return i;
    }
  }
  return entryCount;
}

function handleRollbackKeyDown(
  e: KeyboardEvent<HTMLDivElement>,
  entries: readonly BottomTimelineEntry[],
  barIndex: number,
  onSetRollback: BottomTimelineData['onSetRollback'],
): void {
  if (e.key === 'ArrowLeft') {
    const next = computeStepRollback(entries, barIndex, 'back');
    if (next) {
      e.preventDefault();
      onSetRollback(next);
    }
  } else if (e.key === 'ArrowRight') {
    const next = computeStepRollback(entries, barIndex, 'forward');
    if (next) {
      e.preventDefault();
      onSetRollback(next);
    }
  } else if (e.key === 'Home') {
    const next = computeStepRollback(entries, barIndex, 'start');
    if (next) {
      e.preventDefault();
      onSetRollback(next);
    }
  } else if (e.key === 'End' && barIndex < entries.length) {
    e.preventDefault();
    onSetRollback({ mode: 'end' });
  }
}

function RollbackBar(props: {
  readonly entries: readonly BottomTimelineEntry[];
  readonly barIndex: number;
  readonly slotRefs: React.RefObject<Map<number, HTMLElement>>;
  readonly onSetRollback: BottomTimelineData['onSetRollback'];
  readonly onHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const draggingRef = useRef(false);
  const lastSlotRef = useRef(props.barIndex);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    lastSlotRef.current = props.barIndex;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const nextSlot = resolveSlotFromClientX(
      e.clientX,
      props.entries.length,
      props.slotRefs.current,
    );
    if (nextSlot !== lastSlotRef.current) {
      lastSlotRef.current = nextSlot;
      props.onSetRollback(computeRollbackForSlot(props.entries, nextSlot));
    }
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      className="bottom-timeline__rollback"
      data-testid="timeline-rollback-bar"
      aria-label="Timeline rollback"
      aria-valuemin={0}
      aria-valuemax={props.entries.length}
      aria-valuenow={props.barIndex}
      data-tooltip="Drag or use Arrow keys to roll back"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={(e) => {
        handleRollbackKeyDown(e, props.entries, props.barIndex, props.onSetRollback);
      }}
      onPointerEnter={() => {
        props.onHint?.('Drag to roll back timeline');
      }}
      onPointerLeave={() => {
        props.onHint?.(null);
      }}
    />
  );
}

function chipClasses(entry: BottomTimelineEntry): string {
  if (entry.kind === 'group') {
    return [
      'bottom-timeline__chip',
      'bottom-timeline__chip--group',
      entry.selected ? 'bottom-timeline__chip--sel' : '',
      entry.editing ? 'bottom-timeline__chip--editing' : '',
      entry.rolled ? 'bottom-timeline__chip--rolled' : '',
      entry.partialRolled ? 'bottom-timeline__chip--partial' : '',
      entry.hasError ? 'bottom-timeline__chip--failed' : '',
      entry.expanded ? 'bottom-timeline__chip--expanded' : '',
    ]
      .filter(Boolean)
      .join(' ');
  }
  return [
    'bottom-timeline__chip',
    entry.selected ? 'bottom-timeline__chip--sel' : '',
    entry.editing ? 'bottom-timeline__chip--editing' : '',
    entry.rolled ? 'bottom-timeline__chip--rolled' : '',
    entry.suppressed ? 'bottom-timeline__chip--suppressed' : '',
    entry.failed || entry.warning ? 'bottom-timeline__chip--failed' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function rectFromElement(el: HTMLElement | null): FeaturePopupRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
}

function GroupEntryChip(props: {
  readonly entry: Extract<BottomTimelineEntry, { readonly kind: 'group' }>;
  readonly setRef: (el: HTMLElement | null) => void;
  readonly onToggleGroup: (instanceId: string) => void;
  readonly onEditParametricObject?: ((instanceId: string) => void) | undefined;
  readonly onOpenParametricMenu?:
    | ((
        instanceId: string,
        anchorRect: FeaturePopupRect,
        preferredSide: FeaturePopupSide,
        coarse: boolean,
      ) => void)
    | undefined;
  readonly onHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const { entry } = props;
  const chipRef = useRef<HTMLButtonElement | null>(null);
  const tip = `${entry.label} · click to ${entry.expanded ? 'collapse' : 'expand'}`;
  const openMenuAt = (coarse: boolean): void => {
    const rect = rectFromElement(chipRef.current);
    if (!rect || !props.onOpenParametricMenu) return;
    props.onOpenParametricMenu(entry.instanceId, rect, 'above', coarse);
  };
  const touch = useTouchLongPress(() => {
    openMenuAt(true);
  });
  return (
    <button
      ref={(el) => {
        chipRef.current = el;
        props.setRef(el);
      }}
      type="button"
      className={chipClasses(entry)}
      data-testid={`bottom-timeline-group-${entry.instanceId}`}
      aria-expanded={entry.expanded}
      data-tooltip={tip}
      onPointerDown={touch.onPointerDown}
      onPointerMove={touch.onPointerMove}
      onPointerUp={touch.onPointerEnd}
      onPointerCancel={touch.onPointerEnd}
      onClickCapture={(e) => {
        if (touch.consumeFiredClick()) e.stopPropagation();
      }}
      onContextMenu={(e) => {
        if (!props.onOpenParametricMenu) return;
        e.preventDefault();
        e.stopPropagation();
        openMenuAt(false);
      }}
      onClick={() => {
        props.onHint?.(null);
        props.onToggleGroup(entry.instanceId);
      }}
      onDoubleClick={() => {
        props.onEditParametricObject?.(entry.instanceId);
      }}
      onPointerEnter={() => {
        props.onHint?.(tip);
      }}
      onPointerLeave={() => {
        props.onHint?.(null);
      }}
    >
      <UiIcon name="cube" size={13} />
      <span className="bottom-timeline__label-full">
        {entry.label} {entry.expanded ? '▴' : '▾'}
      </span>
      <span className="bottom-timeline__label-short">
        {entry.shortLabel}
        {entry.expanded ? '▴' : ''}
      </span>
    </button>
  );
}

function handleChipKeyDown(
  e: React.KeyboardEvent<HTMLButtonElement>,
  entryId: string,
  onSelectFeature: (featureId: string) => void,
  openMenuAt: (coarse: boolean) => void,
  onDeleteFeature?: BottomTimelineData['onDeleteFeature'],
  hasMenu?: boolean,
): void {
  if ((e.key === 'Delete' || e.key === 'Backspace') && onDeleteFeature) {
    e.preventDefault();
    e.stopPropagation();
    onDeleteFeature(entryId);
  } else if (e.key === 'F2' && hasMenu) {
    e.preventDefault();
    e.stopPropagation();
    onSelectFeature(entryId);
    openMenuAt(false);
  }
}

type FeatureTimelineEntry = Extract<BottomTimelineEntry, { readonly kind: 'feature' }>;

function FeatureEntryButton(props: {
  readonly entry: FeatureTimelineEntry;
  readonly setBtnRef: (el: HTMLButtonElement | null) => void;
  readonly onSelectFeature: (featureId: string) => void;
  readonly onEditFeature: (featureId: string) => void;
  readonly onOpenFeatureMenu?: BottomTimelineData['onOpenFeatureMenu'];
  readonly onDeleteFeature?: BottomTimelineData['onDeleteFeature'];
  readonly onHint?: ((hint: string | null) => void) | undefined;
  readonly openMenuAt: (coarse: boolean) => void;
}): ReactElement {
  const { entry } = props;
  const touch = useTouchLongPress(() => {
    props.onSelectFeature(entry.id);
    props.openMenuAt(true);
  });
  return (
    <button
      ref={props.setBtnRef}
      type="button"
      className={chipClasses(entry)}
      data-testid={`bottom-timeline-chip-${entry.id}`}
      data-tooltip={entry.tooltip}
      aria-pressed={entry.selected}
      onPointerDown={touch.onPointerDown}
      onPointerMove={touch.onPointerMove}
      onPointerUp={touch.onPointerEnd}
      onPointerCancel={touch.onPointerEnd}
      onClickCapture={(e) => {
        if (touch.consumeFiredClick()) e.stopPropagation();
      }}
      onContextMenu={(e) => {
        if (!props.onOpenFeatureMenu) return;
        e.preventDefault();
        e.stopPropagation();
        props.onSelectFeature(entry.id);
        props.openMenuAt(false);
      }}
      onKeyDown={(e) => {
        handleChipKeyDown(
          e,
          entry.id,
          props.onSelectFeature,
          props.openMenuAt,
          props.onDeleteFeature,
          Boolean(props.onOpenFeatureMenu),
        );
      }}
      onClick={() => {
        props.onHint?.(null);
        props.onSelectFeature(entry.id);
      }}
      onDoubleClick={() => {
        props.onEditFeature(entry.id);
      }}
      onPointerEnter={() => {
        props.onHint?.(entry.tooltip);
      }}
      onPointerLeave={() => {
        props.onHint?.(null);
      }}
    >
      <span
        className={`bottom-tabs__dot${entry.selected ? ' bottom-tabs__dot--sel' : ''}`}
        aria-hidden="true"
      />
      <span className="bottom-timeline__label-full">{entry.label}</span>
      <span className="bottom-timeline__label-short">{entry.shortLabel}</span>
    </button>
  );
}

function TimelineEntryChip(props: {
  readonly entry: BottomTimelineEntry;
  readonly index: number;
  readonly slotRefs: React.RefObject<Map<number, HTMLElement>>;
  readonly onToggleGroup: (instanceId: string) => void;
  readonly onSelectFeature: (featureId: string) => void;
  readonly onEditFeature: (featureId: string) => void;
  readonly onEditParametricObject?: ((instanceId: string) => void) | undefined;
  readonly onOpenFeatureMenu?: BottomTimelineData['onOpenFeatureMenu'];
  readonly onOpenParametricMenu?: BottomTimelineData['onOpenParametricMenu'];
  readonly onDeleteFeature?: BottomTimelineData['onDeleteFeature'];
  readonly onHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const { entry, index } = props;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const setRef = (el: HTMLElement | null) => {
    if (el) props.slotRefs.current.set(index, el);
    else props.slotRefs.current.delete(index);
  };
  if (entry.kind === 'group') {
    return (
      <GroupEntryChip
        entry={entry}
        setRef={setRef}
        onToggleGroup={props.onToggleGroup}
        onEditParametricObject={props.onEditParametricObject}
        onOpenParametricMenu={props.onOpenParametricMenu}
        onHint={props.onHint}
      />
    );
  }
  const openMenuAt = (coarse: boolean): void => {
    if (!props.onOpenFeatureMenu) return;
    const rect = rectFromElement(wrapRef.current ?? btnRef.current);
    if (!rect) return;
    props.onOpenFeatureMenu(entry.id, rect, 'above', coarse);
  };
  const chip = (
    <FeatureEntryButton
      entry={entry}
      setBtnRef={(el) => {
        btnRef.current = el;
        if (!props.onOpenFeatureMenu) setRef(el);
      }}
      onSelectFeature={props.onSelectFeature}
      onEditFeature={props.onEditFeature}
      onOpenFeatureMenu={props.onOpenFeatureMenu}
      onDeleteFeature={props.onDeleteFeature}
      onHint={props.onHint}
      openMenuAt={openMenuAt}
    />
  );
  if (!props.onOpenFeatureMenu) return chip;
  return (
    <div
      ref={(el) => {
        wrapRef.current = el;
        setRef(el);
      }}
      className={`bottom-timeline__chip-wrap${entry.selected ? ' bottom-timeline__chip-wrap--sel' : ''}`}
    >
      {chip}
      <button
        type="button"
        className="bottom-timeline__more"
        aria-label={`Actions for ${entry.feature.name}`}
        data-tooltip="Feature actions"
        data-testid={`bottom-timeline-more-${entry.id}`}
        onClick={(e) => {
          e.stopPropagation();
          props.onSelectFeature(entry.id);
          openMenuAt(false);
        }}
      >
        <UiIcon name="menu" size={12} />
      </button>
    </div>
  );
}

/** Scrollable bottom feature timeline track with group chips and draggable rollback bar. */
export function BottomTimelineTrack(props: {
  readonly entries: readonly BottomTimelineEntry[];
  readonly barIndex: number;
  readonly slotRefs: React.RefObject<Map<number, HTMLElement>>;
  readonly onToggleGroup: (instanceId: string) => void;
  readonly timeline: BottomTimelineData | undefined;
  readonly onHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  const { entries, barIndex, timeline } = props;
  if (!timeline || entries.length === 0) {
    return (
      <div className="bottom-timeline__track" data-testid="bottom-timeline-track">
        <span className="bottom-timeline__empty" data-testid="bottom-timeline-empty">
          No features
        </span>
      </div>
    );
  }
  const children: ReactElement[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (i === barIndex) {
      children.push(
        <RollbackBar
          key="rollback-bar"
          entries={entries}
          barIndex={barIndex}
          slotRefs={props.slotRefs}
          onSetRollback={timeline.onSetRollback}
          onHint={props.onHint}
        />,
      );
    }
    const entry = entries[i];
    if (!entry) continue;
    children.push(
      <TimelineEntryChip
        key={entry.id}
        entry={entry}
        index={i}
        slotRefs={props.slotRefs}
        onToggleGroup={props.onToggleGroup}
        onSelectFeature={timeline.onSelectFeature}
        onEditFeature={timeline.onEditFeature}
        onEditParametricObject={timeline.onEditParametricObject}
        onOpenFeatureMenu={timeline.onOpenFeatureMenu}
        onOpenParametricMenu={timeline.onOpenParametricMenu}
        onDeleteFeature={timeline.onDeleteFeature}
        onHint={props.onHint}
      />,
    );
  }
  if (barIndex >= entries.length) {
    children.push(
      <RollbackBar
        key="rollback-bar"
        entries={entries}
        barIndex={barIndex}
        slotRefs={props.slotRefs}
        onSetRollback={timeline.onSetRollback}
        onHint={props.onHint}
      />,
    );
  }
  return (
    <div className="bottom-timeline__track" data-testid="bottom-timeline-track">
      {children}
    </div>
  );
}
