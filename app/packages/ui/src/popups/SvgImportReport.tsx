import { useEffect, useRef, type ReactElement } from 'react';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type SvgImportReportProps = {
  readonly fileName: string;
  readonly totalEntities: number;
  readonly lines: number;
  readonly arcs: number;
  readonly circles: number;
  readonly splines: number;
  readonly ellipses: number;
  readonly skippedText: string;
  readonly hasSkipped: boolean;
  readonly notReadText: string;
  readonly leftOutText?: string | undefined;
  readonly canExtrudeRegions?: boolean | undefined;
  readonly onExtrudeRegions?: (() => void) | undefined;
  readonly onCopy: () => void;
  readonly onDone: () => void;
};

function SvgReportRows(props: SvgImportReportProps): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Lines · arcs · circles</span>
        <span className="svg-dialog__val" data-testid="svg-report-basic">
          {props.lines} · {props.arcs} · {props.circles}
        </span>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Splines · ellipses</span>
        <span className="svg-dialog__val" data-testid="svg-report-curves">
          {props.splines} · {props.ellipses}
        </span>
      </div>
      <div className={`dlg-row${props.hasSkipped ? ' svg-report__row--warn' : ''}`}>
        <span className={props.hasSkipped ? '' : 'dlg-row__label'}>Skipped</span>
        <span
          className={props.hasSkipped ? '' : 'svg-dialog__val'}
          data-testid="svg-report-skipped"
        >
          {props.skippedText || 'None'}
        </span>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Not read</span>
        <span className="svg-dialog__val" data-testid="svg-report-not-read">
          {props.notReadText || 'None'}
        </span>
      </div>
      {props.leftOutText ? (
        <div className="dlg-row svg-report__row--warn">
          <span>Left out</span>
          <span data-testid="svg-report-left-out">{props.leftOutText}</span>
        </div>
      ) : null}
    </>
  );
}

/** Post-import summary card showing created entity counts, skipped items, and unread CSS. */
export function SvgImportReport(props: SvgImportReportProps): ReactElement {
  const panelRef = useRef<HTMLElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const onDoneRef = useRef(props.onDone);
  onDoneRef.current = props.onDone;

  useDialogAutoFocus(panelRef, {
    initialFocusRef: doneRef,
    trapFocus: false,
    onEscape: props.onDone,
  });

  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onDoneRef.current();
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown, true);
    };
  }, []);

  const entityLabel = props.totalEntities === 1 ? 'entity' : 'entities';

  const showExtrude = Boolean(props.canExtrudeRegions && props.onExtrudeRegions);
  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className="dlg-card svg-report"
      role="region"
      aria-label="SVG import report"
      data-testid="svg-import-report"
    >
      <div className="svg-dialog__head">
        <h2 className="svg-dialog__title" data-testid="svg-report-title">
          Imported {props.totalEntities} {entityLabel}
        </h2>
        <span className="svg-dialog__sub" data-testid="svg-report-file">
          {props.fileName}
        </span>
      </div>
      <SvgReportRows {...props} />
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="svg-report-copy"
          onClick={props.onCopy}
        >
          <span>Copy report</span>
        </button>
        {showExtrude ? (
          <button
            type="button"
            className="dlg-btn dlg-btn--ok"
            data-testid="svg-report-extrude"
            onClick={props.onExtrudeRegions}
          >
            <span>Extrude regions</span>
          </button>
        ) : null}
        <button
          ref={doneRef}
          type="button"
          className={`dlg-btn ${showExtrude ? 'dlg-btn--no' : 'dlg-btn--ok'}`}
          data-testid="svg-report-done"
          onClick={props.onDone}
        >
          <span>Done</span>
        </button>
      </div>
    </section>
  );
}
