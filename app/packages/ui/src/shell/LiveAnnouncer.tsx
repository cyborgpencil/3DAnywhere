import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { ModeId } from '@3da/core';
import type { ToastMessage } from '../rails';
import {
  computeLiveAnnouncement,
  modeDisplayLabel,
  type LiveAnnouncerStateSnapshot,
} from './liveAnnouncerState';
import './LiveAnnouncer.css';

export type LiveAnnouncerProps = {
  readonly uiMode: ModeId;
  readonly selectionCount: number;
  readonly toolResult?: ToastMessage | null | undefined;
};

/** Visually-hidden aria-live announcer for mode changes, selection counts, and tool results. */
export function LiveAnnouncer(props: LiveAnnouncerProps): ReactElement {
  const modeLabel = modeDisplayLabel(props.uiMode);
  const selectionCount = Math.max(0, Math.floor(props.selectionCount));
  const toastText = props.toolResult?.text.trim() || null;
  const toastTone = props.toolResult?.tone ?? null;
  const [politeText, setPoliteText] = useState<string>(
    () =>
      `${modeLabel} mode, ${selectionCount === 0 ? 'no selection' : `${String(selectionCount)} selected`}`,
  );
  const [assertiveText, setAssertiveText] = useState<string>('');
  const prevRef = useRef<LiveAnnouncerStateSnapshot>({
    modeLabel,
    selectionCount,
    toastText: null,
  });

  useEffect(() => {
    const announcement = computeLiveAnnouncement(prevRef.current, {
      modeLabel,
      selectionCount,
      toastText,
      toastTone,
    });
    prevRef.current = { modeLabel, selectionCount, toastText };
    if (announcement.polite !== null) setPoliteText(announcement.polite);
    if (announcement.assertive !== null) setAssertiveText(announcement.assertive);
  }, [modeLabel, selectionCount, toastText, toastTone]);

  return (
    <>
      <div
        className="sr-only"
        data-testid="a11y-live-status"
        role="status"
        aria-label="Screen-reader status announcements"
        aria-live="polite"
        aria-atomic="true"
      >
        {politeText}
      </div>
      <div
        className="sr-only"
        data-testid="a11y-live-alert"
        role="alert"
        aria-label="Screen-reader alert announcements"
        aria-live="assertive"
        aria-atomic="true"
      >
        {assertiveText}
      </div>
    </>
  );
}
