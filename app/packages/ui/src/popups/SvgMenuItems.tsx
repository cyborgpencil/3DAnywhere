import type { ReactElement } from 'react';
import { MenuActionItem } from './fileMenuTypes';

/** Settings and Files entries for SVG import and export. Hidden when the callbacks are absent. */
export function SvgMenuItems(props: {
  readonly menu: 'settings' | 'files';
  readonly onImport?: (() => void) | undefined;
  readonly onExport?: (() => void) | undefined;
}): ReactElement | null {
  if (!props.onImport && !props.onExport) return null;
  const prefix = props.menu;
  return (
    <>
      <MenuActionItem
        testId={`${prefix}-import-svg`}
        label="Import SVG…"
        tag="Ctrl+I"
        tooltip="Import SVG (Ctrl+I)"
        onClick={props.onImport}
      />
      <MenuActionItem
        testId={`${prefix}-export-svg`}
        label="Export sketch as SVG…"
        tag="Ctrl+Shift+E"
        tooltip="Export sketch as SVG (Ctrl+Shift+E)"
        onClick={props.onExport}
      />
    </>
  );
}
