import { useEffect, useRef, type ReactElement, type RefObject } from 'react';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import '../popups/popups.css';
import {
  buildShareSheetPayload,
  copyShareLink,
  hasWebShareApi,
  type ShareSheetPayload,
  type ShareSheetTarget,
} from './shareSheetLinks';

export type ShareSheetDialogProps = {
  readonly visible: boolean;
  readonly projectName: string;
  readonly target?: ShareSheetTarget | undefined;
  readonly layFlat?: boolean | undefined;
  readonly shareUrl?: string | undefined;
  readonly hasWebShare?: boolean | undefined;
  readonly onCopied: (url: string) => void;
  readonly onCopyError?: (() => void) | undefined;
  readonly onMore?: (() => void) | undefined;
  readonly onClose: () => void;
};

function MessagesIcon(): ReactElement {
  return (
    <svg
      width={22}
      height={22}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8A2.5 2.5 0 0 1 17.5 16H9l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z" />
    </svg>
  );
}

function EmailIcon(): ReactElement {
  return (
    <svg
      width={22}
      height={22}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x={3} y={5} width={18} height={14} rx={2} />
      <path d="M4 7l8 6 8-6" />
    </svg>
  );
}

function CopyIcon(): ReactElement {
  return (
    <svg
      width={22}
      height={22}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x={9} y={9} width={11} height={11} rx={2} />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function MoreIcon(): ReactElement {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx={6} cy={12} r={1.8} />
      <circle cx={12} cy={12} r={1.8} />
      <circle cx={18} cy={12} r={1.8} />
    </svg>
  );
}

function ShareSheetHeader(props: {
  readonly itemLabel: string;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div className="share-sheet-modal__hd">
      <div>
        <h2 className="share-sheet-modal__title">Share</h2>
        <span className="share-sheet-modal__item" data-testid="share-sheet-item">
          {props.itemLabel}
        </span>
      </div>
      <button
        type="button"
        className="morem__close share-sheet__close"
        aria-label="Close Share sheet"
        data-tooltip="Close (Esc)"
        data-testid="share-sheet-close"
        onClick={props.onClose}
      >
        <UiIcon name="x" size={14} />
      </button>
    </div>
  );
}

function ShareSheetActionsRow(props: {
  readonly firstActionRef: RefObject<HTMLAnchorElement | null>;
  readonly payload: ShareSheetPayload;
  readonly showMore: boolean;
  readonly onCopy: () => void;
  readonly onMoreClick: () => void;
}): ReactElement {
  return (
    <div className="share-sheet__row" data-testid="share-sheet-actions">
      <a
        ref={props.firstActionRef}
        className="share-sheet__action"
        href={props.payload.smsHref}
        data-testid="share-sheet-messages"
        data-tooltip="Share via Messages"
      >
        <span className="share-sheet__circle">
          <MessagesIcon />
        </span>
        <span className="share-sheet__label">Messages</span>
      </a>
      <a
        className="share-sheet__action"
        href={props.payload.mailtoHref}
        data-testid="share-sheet-email"
        data-tooltip="Share via Email"
      >
        <span className="share-sheet__circle">
          <EmailIcon />
        </span>
        <span className="share-sheet__label">Email</span>
      </a>
      <button
        type="button"
        className="share-sheet__action"
        data-testid="share-sheet-copy"
        data-tooltip="Copy share link"
        onClick={props.onCopy}
      >
        <span className="share-sheet__circle">
          <CopyIcon />
        </span>
        <span className="share-sheet__label">Copy</span>
      </button>
      {props.showMore ? (
        <button
          type="button"
          className="share-sheet__action"
          data-testid="share-sheet-more"
          data-tooltip="More share options"
          onClick={props.onMoreClick}
        >
          <span className="share-sheet__circle">
            <MoreIcon />
          </span>
          <span className="share-sheet__label">More</span>
        </button>
      ) : null}
    </div>
  );
}

function useWindowEscapeClose(active: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!active) return undefined;
    const onWindowKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown, true);
    };
  }, [active, onClose]);
}

/** In-app Settings Share sheet with round outlined actions (Messages, Email, Copy, More). */
export function ShareSheetDialog({
  visible,
  projectName,
  target = 'project',
  layFlat = false,
  shareUrl,
  hasWebShare,
  onCopied,
  onCopyError,
  onMore,
  onClose,
}: ShareSheetDialogProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const firstActionRef = useRef<HTMLAnchorElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: firstActionRef,
    trapFocus: true,
    onEscape: onClose,
  });
  useWindowEscapeClose(visible, onClose);

  if (!visible) {
    return null;
  }

  const payload = buildShareSheetPayload({ projectName, target, layFlat, href: shareUrl });
  const showMore = (hasWebShare ?? hasWebShareApi()) && Boolean(onMore);
  const handleCopy = (): void => {
    void copyShareLink(payload.url).then((ok) => {
      if (ok) {
        onClose();
        onCopied(payload.url);
      } else {
        onCopyError?.();
      }
    });
  };
  const handleMore = (): void => {
    onClose();
    onMore?.();
  };

  return (
    <div
      className="share-sheet-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="share-sheet-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Share"
        data-testid="share-sheet-dialog"
      >
        <ShareSheetHeader itemLabel={payload.itemLabel} onClose={onClose} />
        <ShareSheetActionsRow
          firstActionRef={firstActionRef}
          payload={payload}
          showMore={showMore}
          onCopy={handleCopy}
          onMoreClick={handleMore}
        />
        <div className="share-sheet__link" data-testid="share-sheet-link" title={payload.url}>
          {payload.url}
        </div>
      </section>
    </div>
  );
}
