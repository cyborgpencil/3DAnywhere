import type { ReactElement, RefObject } from 'react';
import type { SvgExportUnit } from '@3da/io';
import { SvgDropOverlay, SvgExportDialog, SvgImportDialog } from '@3da/ui';
import { describeImport, svgUnitChoices, type ImportDraft, type SvgPlace } from './svgTransfer';

type ExportDraft = {
  readonly sketchId: string;
  readonly fileName: string;
  readonly unit: SvgExportUnit;
  readonly construction: 'omit' | 'dashed';
};

export type SvgChromeProps = {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onFile: (file: File) => void;
  readonly hoverName: string | null;
  readonly targetLabel: string;
  readonly importDraft: ImportDraft | null;
  readonly hasActive: boolean;
  readonly setImportDraft: (draft: ImportDraft | null) => void;
  readonly onApplyImport: () => void;
  readonly exportDraft: ExportDraft | null;
  readonly setExportDraft: (draft: ExportDraft | null) => void;
  readonly onApplyExport: () => void;
};

function ImportDialog(props: SvgChromeProps & { readonly draft: ImportDraft }): ReactElement {
  const view = describeImport(props.draft, props.hasActive);
  return (
    <SvgImportDialog
      fileName={props.draft.fileName}
      subtitle={view.subtitle}
      previewUrl={view.previewUrl}
      units={svgUnitChoices(props.draft.unit)}
      unit={props.draft.unit}
      scale={props.draft.scale}
      sizeLabel={view.sizeLabel}
      places={[
        {
          value: 'active',
          label: 'Active sketch',
          testId: 'svg-place-active',
          disabled: !props.hasActive,
        },
        { value: 'new-xy', label: 'New sketch on XY', testId: 'svg-place-new' },
      ]}
      place={view.place}
      error={view.error}
      onUnit={(unit) => {
        props.setImportDraft({ ...props.draft, unit: unit as ImportDraft['unit'] });
      }}
      onScale={(scale) => {
        props.setImportDraft({ ...props.draft, scale });
      }}
      onPlace={(place) => {
        props.setImportDraft({ ...props.draft, place: place as SvgPlace });
      }}
      onCancel={() => {
        props.setImportDraft(null);
      }}
      onApply={props.onApplyImport}
    />
  );
}

function ExportDialog(props: SvgChromeProps & { readonly draft: ExportDraft }): ReactElement {
  const draft = props.draft;
  const update = (patch: Partial<ExportDraft>): void => {
    props.setExportDraft({ ...draft, ...patch });
  };
  return (
    <SvgExportDialog
      fileName={draft.fileName}
      units={[
        { value: 'mm', label: 'mm', testId: 'svg-export-mm' },
        { value: 'in', label: 'in', testId: 'svg-export-in' },
        { value: 'px', label: 'px', testId: 'svg-export-px' },
      ]}
      unit={draft.unit}
      construction={draft.construction}
      onFileName={(fileName) => {
        update({ fileName });
      }}
      onUnit={(unit) => {
        update({ unit: unit as SvgExportUnit });
      }}
      onConstruction={(construction) => {
        update({ construction: construction as ExportDraft['construction'] });
      }}
      onCancel={() => {
        props.setExportDraft(null);
      }}
      onApply={props.onApplyExport}
    />
  );
}

/** File input, drop overlay, and the import or export dialog. */
export function SvgTransferChrome(props: SvgChromeProps): ReactElement {
  return (
    <>
      <input
        ref={props.inputRef}
        type="file"
        accept=".svg,image/svg+xml"
        hidden
        data-testid="svg-open-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) props.onFile(file);
        }}
      />
      {props.hoverName ? (
        <SvgDropOverlay fileName={props.hoverName} targetLabel={props.targetLabel} />
      ) : null}
      {props.importDraft ? <ImportDialog {...props} draft={props.importDraft} /> : null}
      {props.exportDraft ? <ExportDialog {...props} draft={props.exportDraft} /> : null}
    </>
  );
}
