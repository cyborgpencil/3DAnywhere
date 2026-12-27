import { useEffect, useRef, type ReactElement, type RefObject } from 'react';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import '../popups/popups.css';
import {
  buildShareSheetPayload,
  copyShareLink,
  hasFileShareSupport,
  hasWebShareApi,
  type ShareSheetPayload,
  type ShareSheetTarget,
} from './shareSheetLinks';

export type ShareSheetDialogProps = {
  readonly visible: boolean;
  readonly projectName: string;
  readonly target?: ShareSheetTarget | undefined;
  readonly itemLabel?: string | undefined;
  readonly layFlat?: boolean | undefined;
  readonly hasReferenceScans?: boolean | undefined;
  readonly includeReferenceScans?: boolean | undefined;
  readonly onToggleIncludeReferenceScans?: (() => void) | undefined;
  readonly shareUrl?: string | undefined;
  readonly hasWebShare?: boolean | undefined;
  readonly fileShareSupported?: boolean | undefined;
  readonly onGoogleDrive?: (() => void) | undefined;
  readonly onDownload?: (() => void) | undefined;
  readonly onCopied: (url: string) => void;
  readonly onCopyError?: (() => void) | undefined;
  readonly onMore?: (() => void) | undefined;
  readonly onClose: () => void;
};

function DriveIcon(): ReactElement {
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
      <path d="M9 4h6l6 10h-6z" />
      <path d="M3 14l6-10 3 5-6 10z" />
      <path d="M6 19h12l3-5H9z" />
    </svg>
  );
}

function DownloadIcon(): ReactElement {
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
      <path d="M12 4v11" />
      <path d="M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4 19h16" />
    </svg>
  );
}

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

function ShareSheetFileButtons(props: {
  readonly firstButtonRef: RefObject<HTMLButtonElement | null>;
  readonly itemLabel: string;
  readonly canShareFiles: boolean;
  readonly showDrive: boolean;
  readonly showDownload: boolean;
  readonly onGoogleDrive?: (() => void) | undefined;
  readonly onDownload?: (() => void) | undefined;
}): ReactElement {
  const driveTooltip = props.canShareFiles
    ? 'Share file to Google Drive via device share sheet'
    : 'Save file and open Google Drive to upload';
  return (
    <>
      {props.showDrive ? (
        <button
          ref={props.firstButtonRef}
          type="button"
          className="share-sheet__action"
          data-testid="share-sheet-drive"
          data-tooltip={driveTooltip}
          onClick={props.onGoogleDrive}
        >
          <span className="share-sheet__circle">
            <DriveIcon />
          </span>
          <span className="share-sheet__label">Google Drive</span>
        </button>
      ) : null}
      {props.showDownload ? (
        <button
          ref={!props.showDrive ? props.firstButtonRef : undefined}
          type="button"
          className="share-sheet__action"
          data-testid="share-sheet-download"
          data-tooltip={`Download ${props.itemLabel}`}
          onClick={props.onDownload}
        >
          <span className="share-sheet__circle">
            <DownloadIcon />
          </span>
          <span className="share-sheet__label">Download</span>
        </button>
      ) : null}
    </>
  );
}

function ShareSheetActionsRow(props: {
  readonly firstButtonRef: RefObject<HTMLButtonElement | null>;
  readonly firstLinkRef: RefObject<HTMLAnchorElement | null>;
  readonly payload: ShareSheetPayload;
  readonly canShareFiles: boolean;
  readonly showDrive: boolean;
  readonly showDownload: boolean;
  readonly showMore: boolean;
  readonly onGoogleDrive?: (() => void) | undefined;
  readonly onDownload?: (() => void) | undefined;
  readonly onCopy: () => void;
  readonly onMoreClick: () => void;
}): ReactElement {
  const hasLeadingButton = props.showDrive || props.showDownload;
  return (
    <div className="share-sheet__row" data-testid="share-sheet-actions">
      <ShareSheetFileButtons
        firstButtonRef={props.firstButtonRef}
        itemLabel={props.payload.itemLabel}
        canShareFiles={props.canShareFiles}
        showDrive={props.showDrive}
        showDownload={props.showDownload}
        onGoogleDrive={props.onGoogleDrive}
        onDownload={props.onDownload}
      />
      <a
        ref={!hasLeadingButton ? props.firstLinkRef : undefined}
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

function ShareScanPrivacyRow(props: {
  readonly checked: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  return (
    <label className="share-sheet__privacy" data-testid="share-include-scans-row">
      <input
        type="checkbox"
        data-testid="share-include-scans-toggle"
        checked={props.checked}
        onChange={props.onToggle}
      />
      <span>Include reference scans when sharing (stays local when OFF)</span>
    </label>
  );
}

function ShareSheetFooter(props: {
  readonly canShareFiles: boolean;
  readonly url: string;
}): ReactElement {
  return (
    <>
      <p className="share-sheet__hint" data-testid="share-sheet-hint">
        {props.canShareFiles
          ? 'Google Drive opens your device share sheet — choose Save to Drive.'
          : 'Google Drive saves the file and opens Drive in a new tab to upload.'}
      </p>
      <div className="share-sheet__link" data-testid="share-sheet-link" title={props.url}>
        {props.url}
      </div>
    </>
  );
}

/** In-app Share choices sheet (Google Drive, Download, Messages, Email, Copy, More). */
export function ShareSheetDialog(props: ShareSheetDialogProps): ReactElement | null {
  const { visible, projectName, target = 'project', itemLabel, layFlat = false, shareUrl } = props;
  const { onClose } = props;
  const dialogRef = useRef<HTMLElement>(null);
  const firstButtonRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const showDrive = Boolean(props.onGoogleDrive);
  const showDownload = Boolean(props.onDownload);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: showDrive || showDownload ? firstButtonRef : firstLinkRef,
    trapFocus: true,
    onEscape: onClose,
  });
  useWindowEscapeClose(visible, onClose);
  if (!visible) return null;
  const payload = buildShareSheetPayload({
    projectName,
    target,
    itemLabel,
    layFlat,
    href: shareUrl,
  });
  const canShareFiles = props.fileShareSupported ?? hasFileShareSupport();
  const showMore = (props.hasWebShare ?? hasWebShareApi()) && Boolean(props.onMore);
  const showScanPrivacy =
    Boolean(props.hasReferenceScans) &&
    Boolean(props.onToggleIncludeReferenceScans) &&
    (target === 'project' || target === '3da');
  const handleCopy = (): void => {
    void copyShareLink(payload.url).then((ok) => {
      if (ok) {
        onClose();
        props.onCopied(payload.url);
      } else props.onCopyError?.();
    });
  };
  return (
    <div
      className="share-sheet-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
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
        {showScanPrivacy && props.onToggleIncludeReferenceScans ? (
          <ShareScanPrivacyRow
            checked={Boolean(props.includeReferenceScans)}
            onToggle={props.onToggleIncludeReferenceScans}
          />
        ) : null}
        <ShareSheetActionsRow
          firstButtonRef={firstButtonRef}
          firstLinkRef={firstLinkRef}
          payload={payload}
          canShareFiles={canShareFiles}
          showDrive={showDrive}
          showDownload={showDownload}
          showMore={showMore}
          onGoogleDrive={props.onGoogleDrive}
          onDownload={props.onDownload}
          onCopy={handleCopy}
          onMoreClick={() => {
            props.onMore?.();
          }}
        />
        <ShareSheetFooter canShareFiles={canShareFiles} url={payload.url} />
      </section>
    </div>
  );
}
