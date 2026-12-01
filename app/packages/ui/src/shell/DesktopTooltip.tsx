import type { ReactElement, RefObject } from 'react';
import { parseTooltipText } from './useDesktopTooltip';

export type DesktopTooltipProps = {
  readonly tipRef: RefObject<HTMLDivElement | null>;
  readonly text: string;
  readonly x: number;
  readonly y: number;
};

/** Renders the positioned desktop tooltip with optional shortcut badge. */
export function DesktopTooltip({ tipRef, text, x, y }: DesktopTooltipProps): ReactElement {
  const parts = parseTooltipText(text);
  return (
    <div
      ref={tipRef}
      role="tooltip"
      className="desktop-tip"
      data-testid="desktop-tooltip"
      style={{ left: `${String(x)}px`, top: `${String(y)}px` }}
    >
      <span>{parts.label}</span>
      {parts.shortcut ? <kbd>{parts.shortcut}</kbd> : null}
    </div>
  );
}
