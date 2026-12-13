import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import {
  UiIcon,
  handleMenuKeyDown,
  useDialogAutoFocus,
  useOutsideClickClose,
  type FeatureActionPopupProps,
  type FeatureActionPopupTarget,
  type FeaturePopupRect,
} from '@3da/ui';
import { computeFeaturePopupCoords, formatFeatureKindLabel } from './featurePopupPlace';
import './featurePopup.css';

type PopupActionItem = {
  readonly key: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly testId: string;
  readonly danger?: boolean | undefined;
  readonly separatorBefore?: boolean | undefined;
  readonly onClick: () => void;
};

function targetIdentityKey(target: FeatureActionPopupTarget | null): string {
  if (!target) return '';
  return target.kind === 'feature' ? `f:${target.feature.id}` : `p:${target.instanceId}`;
}

function buildPopupItems(
  props: FeatureActionPopupProps,
  onStartRename: () => void,
): PopupActionItem[] {
  const { target } = props;
  if (!target) return [];
  const items: PopupActionItem[] = [
    {
      key: 'edit',
      label: target.kind === 'parametric' ? 'Edit parameters' : 'Edit',
      shortcut: 'Enter',
      testId: 'feature-popup-edit',
      onClick: () => {
        props.onClose();
        props.onEdit();
      },
    },
    {
      key: 'rename',
      label: 'Rename',
      shortcut: 'F2',
      testId: 'feature-popup-rename',
      onClick: onStartRename,
    },
  ];

  if (target.kind === 'feature' && props.onToggleSuppress) {
    items.push({
      key: 'suppress',
      label: target.feature.suppressed ? 'Unsuppress' : 'Suppress',
      testId: 'feature-popup-suppress',
      onClick: () => {
        props.onClose();
        props.onToggleSuppress?.();
      },
    });
  }

  const showVisibility =
    target.kind === 'parametric'
      ? target.visible !== undefined && Boolean(props.onToggleVisible)
      : Boolean(target.hasBody && props.onToggleVisible);
  if (showVisibility) {
    const visible =
      target.kind === 'parametric' ? target.visible !== false : target.bodyVisible !== false;
    items.push({
      key: 'visibility',
      label: visible ? 'Hide body' : 'Show body',
      testId: 'feature-popup-visibility',
      onClick: () => {
        props.onClose();
        props.onToggleVisible?.();
      },
    });
  }

  if (target.kind === 'feature' && props.onRollbackAfter) {
    items.push({
      key: 'rollback',
      label: 'Roll back to here',
      testId: 'feature-popup-rollback',
      onClick: () => {
        props.onClose();
        props.onRollbackAfter?.();
      },
    });
  }

  items.push({
    key: 'delete',
    label: 'Delete',
    shortcut: 'Del',
    testId: 'feature-popup-delete',
    danger: true,
    separatorBefore: true,
    onClick: () => {
      props.onClose();
      props.onDelete();
    },
  });

  return items;
}

function useFeaturePopupPosition(
  popupRef: React.RefObject<HTMLDivElement | null>,
  anchorRect: FeaturePopupRect,
  preferredSide: FeatureActionPopupProps['preferredSide'],
  renaming: boolean,
  idKey: string,
) {
  const [coords, setCoords] = useState<{ readonly left: number; readonly top: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const el = popupRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw =
      typeof document !== 'undefined' ? document.documentElement.clientWidth || 1280 : 1280;
    const vh = typeof document !== 'undefined' ? document.documentElement.clientHeight || 720 : 720;
    setCoords(
      computeFeaturePopupCoords(
        anchorRect,
        { width: rect.width || 226, height: rect.height || 260 },
        { width: vw, height: vh },
        preferredSide,
      ),
    );
  }, [popupRef, anchorRect, preferredSide, renaming, idKey]);
  return coords;
}

function FeaturePopupHeader(props: {
  readonly titleText: string;
  readonly kindBadge: string;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div className="feature-popup__hd">
      <span className="feature-popup__title" data-testid="feature-popup-title">
        {props.titleText}
      </span>
      <span className="feature-popup__kind" data-testid="feature-popup-kind">
        {props.kindBadge}
      </span>
      <button
        type="button"
        className="feature-popup__close"
        aria-label="Close feature menu"
        data-testid="feature-popup-close"
        onClick={props.onClose}
      >
        <UiIcon name="x" size={13} />
      </button>
    </div>
  );
}

function useFeaturePopupRenameState(
  idKey: string,
  titleText: string,
  onRename: (name: string) => void,
  onClose: () => void,
) {
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(titleText);

  useEffect(() => {
    setRenaming(false);
    setDraftName(titleText);
  }, [idKey, titleText]);

  useEffect(() => {
    if (renaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renaming]);

  return {
    renameInputRef,
    renaming,
    draftName,
    setDraftName,
    startRename: () => {
      setDraftName(titleText);
      setRenaming(true);
    },
    cancelRename: () => {
      setRenaming(false);
      setDraftName(titleText);
    },
    commitRename: () => {
      const trimmed = draftName.trim();
      if (trimmed.length > 0 && trimmed !== titleText) onRename(trimmed);
      setRenaming(false);
      onClose();
    },
  };
}

function handleFeaturePopupKeyDown(
  e: ReactKeyboardEvent<HTMLDivElement>,
  popupEl: HTMLDivElement | null,
  renaming: boolean,
  startRename: () => void,
  props: FeatureActionPopupProps,
): void {
  if (renaming) return;
  if (e.key === 'F2') {
    e.preventDefault();
    e.stopPropagation();
    startRename();
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    e.stopPropagation();
    props.onClose();
    props.onDelete();
    return;
  }
  handleMenuKeyDown(e, popupEl, props.onClose);
}

function FeaturePopupBody(
  props: FeatureActionPopupProps & {
    readonly target: FeatureActionPopupTarget;
    readonly anchorRect: FeaturePopupRect;
  },
): ReactElement {
  const { target, anchorRect } = props;
  const popupRef = useRef<HTMLDivElement>(null);
  const titleText = target.kind === 'feature' ? target.feature.name : target.name;
  const kindBadge =
    target.kind === 'feature'
      ? formatFeatureKindLabel(target.feature)
      : `Parametric · ${String(target.opCount)}`;
  const idKey = targetIdentityKey(target);
  const rename = useFeaturePopupRenameState(idKey, titleText, props.onRename, props.onClose);
  const coords = useFeaturePopupPosition(
    popupRef,
    anchorRect,
    props.preferredSide,
    rename.renaming,
    idKey,
  );

  useDialogAutoFocus(popupRef, {
    active: true,
    onEscape: () => {
      if (rename.renaming) rename.cancelRename();
      else props.onClose();
    },
  });
  useOutsideClickClose(popupRef, true, props.onClose);

  const items = buildPopupItems(props, rename.startRename);
  const content = (
    <div
      ref={popupRef}
      tabIndex={-1}
      role={rename.renaming ? 'dialog' : 'menu'}
      aria-label={`${titleText} actions`}
      className={`feature-popup${props.coarse ? ' feature-popup--coarse' : ''}`}
      data-testid="feature-action-popup"
      data-feature-id={target.kind === 'feature' ? target.feature.id : target.instanceId}
      style={coords ? { left: coords.left, top: coords.top } : undefined}
      onKeyDown={(e) => {
        handleFeaturePopupKeyDown(e, popupRef.current, rename.renaming, rename.startRename, props);
      }}
    >
      <FeaturePopupHeader titleText={titleText} kindBadge={kindBadge} onClose={props.onClose} />
      {target.kind === 'feature' && target.statusMessage ? (
        <div className="feature-popup__status" data-testid="feature-popup-status">
          {target.statusMessage}
        </div>
      ) : null}
      {rename.renaming ? (
        <FeaturePopupRenameForm
          inputRef={rename.renameInputRef}
          draftName={rename.draftName}
          onChangeDraft={rename.setDraftName}
          onSubmit={rename.commitRename}
          onCancel={rename.cancelRename}
        />
      ) : (
        <FeaturePopupActionList items={items} />
      )}
    </div>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}

function FeaturePopupRenameForm(props: {
  readonly inputRef: React.RefObject<HTMLInputElement | null>;
  readonly draftName: string;
  readonly onChangeDraft: (next: string) => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <form
      className="feature-popup__rename"
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmit();
      }}
    >
      <input
        ref={props.inputRef}
        type="text"
        className="feature-popup__rename-input"
        aria-label="Feature name"
        data-testid="feature-popup-rename-input"
        value={props.draftName}
        onChange={(e) => {
          props.onChangeDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            props.onCancel();
          }
        }}
      />
      <div className="feature-popup__rename-actions">
        <button
          type="submit"
          className="feature-popup__rename-btn feature-popup__rename-btn--save"
          data-testid="feature-popup-rename-save"
          disabled={props.draftName.trim().length === 0}
        >
          Save
        </button>
        <button
          type="button"
          className="feature-popup__rename-btn"
          data-testid="feature-popup-rename-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function FeaturePopupActionList(props: {
  readonly items: readonly PopupActionItem[];
}): ReactElement {
  return (
    <div className="feature-popup__items">
      {props.items.map((item) => (
        <div key={item.key}>
          {item.separatorBefore ? <hr className="feature-popup__sep" /> : null}
          <button
            type="button"
            role="menuitem"
            className={`feature-popup__item${item.danger ? ' feature-popup__item--danger' : ''}`}
            data-testid={item.testId}
            onClick={item.onClick}
          >
            <span>{item.label}</span>
            {item.shortcut ? <kbd className="feature-popup__kbd">{item.shortcut}</kbd> : null}
          </button>
        </div>
      ))}
    </div>
  );
}

/** Floating action popup anchored to a timeline feature pill or Features panel row. */
export function FeatureActionPopup(props: FeatureActionPopupProps): ReactElement | null {
  if (!props.target || !props.anchorRect) {
    return null;
  }
  return <FeaturePopupBody {...props} target={props.target} anchorRect={props.anchorRect} />;
}
