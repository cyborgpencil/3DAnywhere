import { useRef, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { DialogSegmentedRow, type DialogSegmentedOption } from './DialogControls';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type SvgChoice = {
  readonly value: string;
  readonly label: string;
  readonly testId?: string | undefined;
  readonly disabled?: boolean | undefined;
};

type FrameProps = {
  readonly testId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly wide: boolean;
  readonly applyLabel: string;
  readonly applyTestId: string;
  readonly cancelTestId: string;
  readonly applyDisabled?: boolean | undefined;
  readonly onCancel: () => void;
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
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className={`dlg-card svg-dialog${props.wide ? ' svg-dialog--wide' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={props.title}
      data-testid={props.testId}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          stopDialogKey(event);
          if (!props.applyDisabled) props.onApply();
        }
      }}
    >
      <h2 className="svg-dialog__title">{props.title}</h2>
      <p className="svg-dialog__sub">{props.subtitle}</p>
      {props.children}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid={props.cancelTestId}
          onClick={props.onCancel}
        >
          <span>Cancel</span>
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid={props.applyTestId}
          disabled={props.applyDisabled}
          onClick={props.onApply}
        >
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
  }));
}

export type SvgImportDialogProps = {
  readonly fileName: string;
  readonly subtitle: string;
  readonly previewUrl?: string | undefined;
  readonly units: readonly SvgChoice[];
  readonly unit: string;
  readonly scale: string;
  readonly sizeLabel: string;
  readonly places: readonly SvgChoice[];
  readonly place: string;
  readonly error?: string | undefined;
  readonly onUnit: (value: string) => void;
  readonly onScale: (value: string) => void;
  readonly onPlace: (value: string) => void;
  readonly onCancel: () => void;
  readonly onApply: () => void;
};

/** Import options. Curves that are not exact circles become polylines; splines stay off. */
export function SvgImportDialog(props: SvgImportDialogProps): ReactElement {
  return (
    <SvgDialogFrame
      testId="svg-import-dialog"
      title="Import SVG"
      subtitle={props.subtitle}
      wide
      applyLabel="Import"
      applyTestId="svg-import-apply"
      cancelTestId="svg-import-cancel"
      applyDisabled={props.error !== undefined}
      onCancel={props.onCancel}
      onApply={props.onApply}
    >
      {props.previewUrl ? (
        <img className="svg-dialog__preview" alt="" src={props.previewUrl} />
      ) : null}
      {props.error ? <p className="svg-dialog__error">{props.error}</p> : null}
      <DialogSegmentedRow
        label="Units in file"
        options={asOptions(props.units)}
        selectedValue={props.unit}
        testId="svg-import-units"
        onSelect={props.onUnit}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Scale</span>
        <input
          className="dlg-field svg-dialog__scale"
          data-testid="svg-import-scale"
          inputMode="decimal"
          value={props.scale}
          onChange={(event) => {
            props.onScale(event.target.value);
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Size</span>
        <span data-testid="svg-import-size">{props.sizeLabel}</span>
      </div>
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
          { value: 'splines', label: 'Splines', testId: 'svg-curves-splines', disabled: true },
        ])}
        selectedValue="arcs"
        testId="svg-import-curves"
      />
      <p className="svg-dialog__note">
        {props.fileName}: circular curves become arcs. Other curves become polylines. Join ends
        closer than 0.01 mm.
      </p>
    </SvgDialogFrame>
  );
}

export type SvgExportDialogProps = {
  readonly fileName: string;
  readonly units: readonly SvgChoice[];
  readonly unit: string;
  readonly construction: string;
  readonly onFileName: (value: string) => void;
  readonly onUnit: (value: string) => void;
  readonly onConstruction: (value: string) => void;
  readonly onCancel: () => void;
  readonly onApply: () => void;
};

/** Export options. The view box fits the geometry plus 2 mm. */
export function SvgExportDialog(props: SvgExportDialogProps): ReactElement {
  return (
    <SvgDialogFrame
      testId="svg-export-dialog"
      title="Export sketch as SVG"
      subtitle="View box fits the geometry + 2 mm"
      wide={false}
      applyLabel="Export"
      applyTestId="svg-export-apply"
      cancelTestId="svg-export-cancel"
      onCancel={props.onCancel}
      onApply={props.onApply}
    >
      <div className="dlg-row">
        <span className="dlg-row__label">File</span>
        <input
          className="dlg-field svg-dialog__scale"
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
        label="Construction"
        options={asOptions([
          { value: 'omit', label: 'Omit', testId: 'svg-export-omit' },
          { value: 'dashed', label: 'Dashed', testId: 'svg-export-dashed' },
        ])}
        selectedValue={props.construction}
        testId="svg-export-construction"
        onSelect={props.onConstruction}
      />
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
