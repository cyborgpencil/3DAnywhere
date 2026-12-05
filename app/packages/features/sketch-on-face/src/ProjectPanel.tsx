import { useRef, type ReactElement } from 'react';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
} from '@3da/ui';
import type { ProjectPickKind, ProjectResult } from './projectEdges';
import './project.css';

export type ProjectPanelProps = {
  readonly sketchName: string;
  readonly pick: ProjectPickKind;
  readonly result: ProjectResult;
  /** The one-line summary under the rows, for example `3 edges from Extrude 1 onto the sketch plane`. */
  readonly summary: string;
  /** A short note under the summary: nothing to pick from, edges skipped, or Link falling back. */
  readonly note: string | null;
  readonly canApply: boolean;
  readonly disabledReason: string;
  readonly onPick: (pick: ProjectPickKind) => void;
  readonly onResult: (result: ProjectResult) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const PICK_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'edges', label: 'Edges', testId: 'project-pick-edges' },
  { value: 'faces', label: 'Faces', testId: 'project-pick-faces' },
  { value: 'points', label: 'Points', testId: 'project-pick-points' },
  { value: 'body', label: 'Body', testId: 'project-pick-body' },
];

const RESULT_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'link', label: 'Link', testId: 'project-result-link' },
  { value: 'copy', label: 'Copy', testId: 'project-result-copy' },
];

function isPickKind(value: string): value is ProjectPickKind {
  return value === 'edges' || value === 'faces' || value === 'points' || value === 'body';
}

/** The Project card (frame `mt-04`): what to pick, Link or Copy, a summary, Cancel and OK. */
export function ProjectPanel(props: ProjectPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, {});
  const applyDisabled = !props.canApply;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Project"
      className="hatch-panel project-panel"
      data-testid="project-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="hatch-panel__hd">
        <h2 className="hatch-panel__title">Project</h2>
        <span className="hatch-panel__sub" data-testid="project-sketch">
          {props.sketchName} · Shift+P
        </span>
      </div>
      <DialogSegmentedRow
        label="Pick"
        testId="project-pick-row"
        options={PICK_OPTIONS}
        selectedValue={props.pick}
        onSelect={(val) => {
          if (isPickKind(val)) props.onPick(val);
        }}
      />
      <DialogSegmentedRow
        label="Result"
        testId="project-result-row"
        options={RESULT_OPTIONS}
        selectedValue={props.result}
        onSelect={(val) => {
          if (val === 'link' || val === 'copy') props.onResult(val);
        }}
      />
      <p className="project-panel__summary" data-testid="project-summary">
        {props.summary}
      </p>
      {props.note !== null ? (
        <div className="hatch-panel__warn" role="status" data-testid="project-note">
          {props.note}
        </div>
      ) : null}
      <DialogActionButtons
        cancelTestId="project-cancel"
        applyTestId="project-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
