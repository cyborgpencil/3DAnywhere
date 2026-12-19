import { useRef, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { UiIcon } from '../components/Icons';
import { hasFileShareSupport } from '../files/shareSheetLinks';
import { DialogSegmentedRow, type DialogSegmentedOption } from './DialogControls';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type SvgChoice = {
  readonly value: string;
  readonly label: string;
  readonly testId?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly tooltip?: string | undefined;
};

export type SvgImportFoundSummary = {
  readonly geometry: string;
  readonly useLabel: string | null;
  readonly useExpanded: boolean;
  readonly skippedLabel: string | null;
};

type FrameProps = {
  readonly testId: string;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly headerRight?: string | undefined;
  readonly headerRightTestId?: string | undefined;
  readonly variant?: 'default' | 'wide' | 'export' | undefined;
  readonly applyLabel: string;
  readonly applyTestId: string;
  readonly cancelTestId: string;
  readonly applyDisabled?: boolean | undefined;
  readonly onCancel: () => void;
  readonly shareLabel?: string | undefined;
  readonly shareTestId?: string | undefined;
  readonly shareDisabled?: boolean | undefined;
  readonly shareTooltip?: string | undefined;
  readonly onShare?: (() => void) | undefined;
  readonly onApply: () => void;
  readonly children: ReactNode;
};

function stopDialogKey(event: KeyboardEvent<HTMLElement>): void {
  event.preventDefault();
  event.stopPropagation();
  const native = event.nativeEvent as { stopPropagation?: () => void };
  native.stopPropagation?.();
}

function SvgDialogFrame(props: FrameProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(dialogRef, { trapFocus: true, onEscape: props.onCancel });
  const variantClass =
    props.variant === 'wide'
      ? ' svg-dialog--wide'
      : props.variant === 'export'
        ? ' svg-dialog--export'
        : '';
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className={`dlg-card svg-dialog${variantClass}`}
      role="dialog"
      aria-modal="true"
      aria-label={props.title}
      data-testid={props.testId}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          if (event.target instanceof HTMLButtonElement) {
            event.stopPropagation();
            const native = event.nativeEvent as { stopPropagation?: () => void };
            native.stopPropagation?.();
            return;
          }
          stopDialogKey(event);
          if (!props.applyDisabled) props.onApply();
        }
      }}
    >
      <div className="svg-dialog__head">
        <h2 className="svg-dialog__title">{props.title}</h2>
        {props.headerRight ? (
          <span className="svg-dialog__count" data-testid={props.headerRightTestId}>
            {props.headerRight}
          </span>
        ) : props.subtitle ? (
          <span className="svg-dialog__sub">{props.subtitle}</span>
        ) : null}
      </div>
      {props.children}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-tooltip="Cancel (Esc)"
          data-testid={props.cancelTestId}
          onClick={props.onCancel}
        >
          <UiIcon name="x" size={14} strokeWidth={2.5} />
          <span>Cancel</span>
        </button>
        {props.onShare ? (
          <button
            type="button"
            className="dlg-btn dlg-btn--share"
            data-tooltip={props.shareTooltip ?? 'Share via native share sheet'}
            data-testid={props.shareTestId ?? 'svg-export-share'}
            disabled={props.applyDisabled || props.shareDisabled}
            onClick={props.onShare}
          >
            <span>{props.shareLabel ?? 'Share…'}</span>
          </button>
        ) : null}
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-tooltip={props.applyDisabled ? undefined : `${props.applyLabel} (Enter)`}
          data-testid={props.applyTestId}
          disabled={props.applyDisabled}
          onClick={props.onApply}
        >
          <UiIcon name="check" size={14} strokeWidth={2.5} />
          <span>{props.applyLabel}</span>
        </button>
      </div>
    </section>
  );
}

function asOptions(choices: readonly SvgChoice[]): DialogSegmentedOption[] {
  return choices.map((choice) => ({
    value: choice.value,
    label: choice.label,
    ...(choice.testId !== undefined ? { testId: choice.testId } : {}),
    ...(choice.disabled !== undefined ? { disabled: choice.disabled } : {}),
    ...(choice.tooltip !== undefined ? { tooltip: choice.tooltip } : {}),
  }));
}

export type SvgImportDialogProps = {
  readonly fileName: string;
  readonly subtitle: string;
  readonly previewUrl?: string | undefined;
  readonly found: SvgImportFoundSummary;
  readonly units: readonly SvgChoice[];
  readonly unit: string;
  readonly scale: string;
  readonly sizeLabel: string;
  readonly places: readonly SvgChoice[];
  readonly place: string;
  readonly curves: string;
  readonly ellipses: string;
  readonly useCopies: string;
  readonly joinLabel: string;
  readonly error?: string | undefined;
  readonly onUnit: (value: string) => void;
  readonly onScale: (value: string) => void;
  readonly onPlace: (value: string) => void;
  readonly onCurves: (value: string) => void;
  readonly onEllipses: (value: string) => void;
  readonly onUseCopies: (value: string) => void;
  readonly onCancel: () => void;
  readonly fileShareSupported?: boolean | undefined;
  readonly onShare?: (() => void) | undefined;
  readonly onApply: () => void;
};

function FoundSummaryRow({ found }: { readonly found: SvgImportFoundSummary }): ReactElement {
  return (
    <div className="dlg-row svg-dialog__found">
      <span className="dlg-row__label">Found</span>
      <div className="svg-dialog__found-val" data-testid="svg-import-found">
        <div>{found.geometry}</div>
        {found.useLabel || found.skippedLabel ? (
          <div>
            {found.useLabel ? (
              <span>
                {found.useLabel}{' '}
                <span
                  className={found.useExpanded ? 'svg-dialog__tag--tq' : 'svg-dialog__tag--warn'}
                >
                  {found.useExpanded ? '(expanded)' : '(skipped)'}
                </span>
              </span>
            ) : null}
            {found.useLabel && found.skippedLabel ? ' · ' : null}
            {found.skippedLabel ? (
              <span>
                {found.skippedLabel} <span className="svg-dialog__tag--warn">(skipped)</span>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SvgImportOptionsRows(props: SvgImportDialogProps): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Place on"
        options={asOptions(props.places)}
        selectedValue={props.place}
        testId="svg-import-place"
        onSelect={props.onPlace}
      />
      <DialogSegmentedRow
        label="Curves"
        options={asOptions([
          { value: 'arcs', label: 'Arcs + lines', testId: 'svg-curves-arcs' },
          { value: 'splines', label: 'Splines', testId: 'svg-curves-splines' },
          { value: 'auto', label: 'Auto', testId: 'svg-curves-auto' },
        ])}
        selectedValue={props.curves}
        testId="svg-import-curves"
        onSelect={props.onCurves}
      />
      <DialogSegmentedRow
        label="Ellipses"
        options={asOptions([
          {
            value: 'ellipse',
            label: 'Ellipse',
            testId: 'svg-ellipses-ellipse',
          },
          { value: 'spline', label: 'Spline', testId: 'svg-ellipses-spline' },
        ])}
        selectedValue={props.ellipses}
        testId="svg-import-ellipses"
        onSelect={props.onEllipses}
      />
      <DialogSegmentedRow
        label="<use> copies"
        options={asOptions([
          { value: 'expand', label: 'Expand', testId: 'svg-use-expand' },
          { value: 'skip', label: 'Skip', testId: 'svg-use-skip' },
        ])}
        selectedValue={props.useCopies}
        testId="svg-import-use"
        onSelect={props.onUseCopies}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Join ends closer than</span>
        <span className="svg-dialog__val" data-testid="svg-import-join">
          {props.joinLabel}
        </span>
      </div>
    </>
  );
}

/** Import options with Found summary, curve mode, ellipse handling, and <use> expansion. */
export function SvgImportDialog(props: SvgImportDialogProps): ReactElement {
  return (
    <SvgDialogFrame
      testId="svg-import-dialog"
      title="Import SVG"
      subtitle={props.subtitle}
      variant="wide"
      applyLabel="Import"
      applyTestId="svg-import-apply"
      cancelTestId="svg-import-cancel"
      applyDisabled={props.error !== undefined}
      onCancel={props.onCancel}
      shareLabel="Share…"
      shareTestId="svg-export-share"
      onShare={props.onShare}
      onApply={props.onApply}
    >
      {props.previewUrl ? (
        <img className="svg-dialog__preview" alt="" src={props.previewUrl} />
      ) : null}
      {props.error ? <p className="svg-dialog__error">{props.error}</p> : null}
      <FoundSummaryRow found={props.found} />
      <DialogSegmentedRow
        label="Units in file"
        options={asOptions(props.units)}
        selectedValue={props.unit}
        testId="svg-import-units"
        onSelect={props.onUnit}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Scale</span>
        <div className="dlg-field svg-dialog__scale">
          <input
            aria-label="Scale"
            className="dlg-field__input"
            data-testid="svg-import-scale"
            inputMode="decimal"
            value={props.scale}
            onChange={(event) => {
              props.onScale(event.target.value);
            }}
          />
          <span className="dlg-field__unit">%</span>
        </div>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Size</span>
        <span className="svg-dialog__val" data-testid="svg-import-size">
          {props.sizeLabel}
        </span>
      </div>
      <SvgImportOptionsRows {...props} />
    </SvgDialogFrame>
  );
}

export type SvgExportDialogProps = {
  readonly summary: string;
  readonly scopes: readonly SvgChoice[];
  readonly scope: string;
  readonly fileName: string;
  readonly units: readonly SvgChoice[];
  readonly unit: string;
  readonly curves: string;
  readonly construction: string;
  readonly layers: string;
  readonly strokeWidth: string;
  readonly viewBoxLabel?: string | undefined;
  readonly error?: string | undefined;
  readonly onScope: (value: string) => void;
  readonly onFileName: (value: string) => void;
  readonly onUnit: (value: string) => void;
  readonly onCurves: (value: string) => void;
  readonly onConstruction: (value: string) => void;
  readonly onLayers: (value: string) => void;
  readonly onStrokeWidth: (value: string) => void;
  readonly onCancel: () => void;
  readonly fileShareSupported?: boolean | undefined;
  readonly onShare?: (() => void) | undefined;
  readonly onApply: () => void;
};

function SvgExportOptionRows(props: SvgExportDialogProps): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="What"
        options={asOptions(props.scopes)}
        selectedValue={props.scope}
        testId="svg-export-what"
        onSelect={props.onScope}
      />
      <div className="dlg-row">
        <label className="dlg-row__label" htmlFor="svg-export-name-input">
          File name
        </label>
        <input
          id="svg-export-name-input"
          className="dlg-field svg-dialog__name"
          aria-label="File name"
          data-testid="svg-export-name"
          value={props.fileName}
          onChange={(event) => {
            props.onFileName(event.target.value);
          }}
        />
      </div>
      <DialogSegmentedRow
        label="Units"
        options={asOptions(props.units)}
        selectedValue={props.unit}
        testId="svg-export-units"
        onSelect={props.onUnit}
      />
      <DialogSegmentedRow
        label="Curves"
        options={asOptions([
          { value: 'native', label: 'Native', testId: 'svg-export-curves-native' },
          { value: 'polylines', label: 'Polylines', testId: 'svg-export-curves-polylines' },
        ])}
        selectedValue={props.curves}
        testId="svg-export-curves"
        onSelect={props.onCurves}
      />
      <DialogSegmentedRow
        label="Construction"
        options={asOptions([
          { value: 'omit', label: 'Omit', testId: 'svg-export-omit' },
          { value: 'dashed', label: 'Dashed', testId: 'svg-export-dashed' },
          { value: 'layer', label: 'Own layer', testId: 'svg-export-layer' },
        ])}
        selectedValue={props.construction}
        testId="svg-export-construction"
        onSelect={props.onConstruction}
      />
      <DialogSegmentedRow
        label="Layers"
        options={asOptions([
          {
            value: 'per-sketch',
            label: 'One group per sketch',
            testId: 'svg-export-layers-per-sketch',
          },
          { value: 'flat', label: 'Flat', testId: 'svg-export-layers-flat' },
        ])}
        selectedValue={props.layers}
        testId="svg-export-layers"
        onSelect={props.onLayers}
      />
    </>
  );
}

/** Wider SVG export dialog matching design/svg-wider/mockups/svg-wider-03-export-dialog.html. */
export function SvgExportDialog(props: SvgExportDialogProps): ReactElement {
  const canShareFiles = props.fileShareSupported ?? hasFileShareSupport();
  const shareUnavailable = Boolean(props.onShare) && !canShareFiles;
  return (
    <SvgDialogFrame
      testId="svg-export-dialog"
      title="Export SVG"
      headerRight={props.summary}
      headerRightTestId="svg-export-summary"
      variant="export"
      applyLabel="Export"
      applyTestId="svg-export-apply"
      cancelTestId="svg-export-cancel"
      applyDisabled={props.error !== undefined}
      onCancel={props.onCancel}
      shareLabel="Share…"
      shareTestId="svg-export-share"
      shareDisabled={shareUnavailable}
      shareTooltip={
        shareUnavailable
          ? 'File Share unavailable in this browser — use Export to download'
          : 'Share via native share sheet'
      }
      onShare={props.onShare}
      onApply={props.onApply}
    >
      <SvgExportOptionRows {...props} />
      <div className="dlg-row">
        <label className="dlg-row__label" htmlFor="svg-export-stroke-input">
          Stroke width
        </label>
        <div className="dlg-field">
          <input
            id="svg-export-stroke-input"
            className="dlg-field__input svg-dialog__stroke"
            aria-label="Stroke width"
            inputMode="decimal"
            data-testid="svg-export-stroke"
            value={props.strokeWidth}
            onChange={(event) => {
              props.onStrokeWidth(event.target.value);
            }}
          />
          <span className="dlg-field__unit">mm</span>
        </div>
      </div>
      {props.error ? (
        <p className="svg-dialog__error" data-testid="svg-export-error">
          {props.error}
        </p>
      ) : null}
      <div className="dlg-row">
        <span className="dlg-row__label">View box</span>
        <span className="svg-dialog__val" data-testid="svg-export-viewbox">
          {props.viewBoxLabel ?? 'fit to geometry + 2 mm'}
        </span>
      </div>
      {shareUnavailable ? (
        <p
          className="morem__share-note morem__share-note--unsupported"
          data-testid="svg-export-share-note"
        >
          File Share unavailable in this browser — use Export to download.
        </p>
      ) : null}
    </SvgDialogFrame>
  );
}

export function SvgDropOverlay(props: {
  readonly fileName: string;
  readonly targetLabel: string;
}): ReactElement {
  return (
    <div className="svg-drop" data-testid="svg-drop-overlay">
      <div>
        <div>
          Drop {props.fileName} to import into {props.targetLabel}
        </div>
        <div className="svg-dialog__note">Opens the import options first</div>
      </div>
    </div>
  );
}
