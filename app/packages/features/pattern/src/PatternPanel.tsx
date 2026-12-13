import { useRef, useState, type ReactElement } from 'react';
import { OptionHelpPopover, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import './pattern-panel.css';
import { PatternPanelBody } from './PatternPanelBody';
import { resolvePatternHelpEntry } from './patternHelp';
import type { CommonNumPadHandlers, PatternPanelProps } from './patternPanelTypes';

export type { PatternBodyOption } from './PatternPanelSections';
export type { PatternAxisNodeOption, PatternFeatureOption } from './PatternFeatureSections';
export type { PatternPanelProps } from './patternPanelTypes';

/** Floating Linear / Grid / Circular Pattern card for Bodies & Features. */
export function PatternPanel(props: PatternPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const countBtnRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: countBtnRef,
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
  });
  const applyDisabled = !props.canApply;
  const [helpActiveKey, setHelpActiveKey] = useState<string | null>(null);
  const onToggleHelp = (key: string): void => {
    setHelpActiveKey((prev) => (prev === key ? null : key));
  };
  const common: CommonNumPadHandlers = {
    isEditing: false,
    editingBuffer: props.editingBuffer,
    showKeypadButton: props.showKeypadButton,
    padVisible: Boolean(props.padVisible),
    dialogRef,
    applyDisabled,
    onApply: props.onApply,
    onTogglePad: props.onTogglePad,
    onPadKey: props.onPadKey,
    onPadNext: props.onPadNext,
    onPadDone: props.onPadDone,
  };
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Pattern options"
      className="dlg-card pattern-panel"
      data-testid="pattern-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <OptionHelpPopover
        entry={resolvePatternHelpEntry(helpActiveKey, props.distanceMode, props.displayUnit)}
        onDismiss={() => {
          setHelpActiveKey(null);
        }}
      />
      <PatternPanelBody
        props={props}
        countBtnRef={countBtnRef}
        common={common}
        helpActiveKey={helpActiveKey}
        onToggleHelp={onToggleHelp}
      />
    </section>
  );
}
