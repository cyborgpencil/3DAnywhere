import { useLayoutEffect, useRef, useState, type ReactElement, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { OutlinerRow } from './types';
import { handleMenuKeyDown, useDialogAutoFocus, useOutsideClickClose } from '../popups/dialogHooks';
import { computeOutlinerMenuCoords } from '../shell/layout';
import type { OutlinerPanelProps } from './OutlinerPanel';
import { buildRowMenuActions } from './outlinerRowMenuModel';

/** Portal-mounted row action menu clamped inside viewport and inner-screen right half. */
export function RowMenu(props: {
  readonly row: OutlinerRow;
  readonly panel: OutlinerPanelProps;
  readonly anchorRef: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const { row, panel, anchorRef } = props;
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ readonly left: number; readonly top: number } | null>(
    null,
  );
  useDialogAutoFocus(menuRef, {
    onEscape: () => {
      panel.onToggleMenu(null);
    },
  });
  useOutsideClickClose(
    menuRef,
    true,
    () => {
      panel.onToggleMenu(null);
    },
    [`outliner-more-${row.id}`],
  );

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const menuRect = menu.getBoundingClientRect();
    setCoords(
      computeOutlinerMenuCoords(anchor.getBoundingClientRect(), {
        width: menuRect.width,
        height: menuRect.height,
      }),
    );
  }, [anchorRef, row.id]);

  const content = (
    <div
      ref={menuRef}
      tabIndex={-1}
      className="outliner-row__menu"
      style={coords ? { left: coords.left, top: coords.top } : undefined}
      role="menu"
      data-testid={`outliner-menu-${row.id}`}
      onKeyDown={(e) => {
        handleMenuKeyDown(e, menuRef.current, () => {
          panel.onToggleMenu(null);
        });
      }}
    >
      {buildRowMenuActions(row, panel).map((action) => (
        <button
          key={action.key}
          type="button"
          role="menuitem"
          className={action.danger ? 'is-danger' : undefined}
          disabled={action.disabled}
          data-testid={action.testId}
          data-tooltip={action.tooltip}
          onClick={() => {
            action.run();
            panel.onToggleMenu(null);
          }}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}
