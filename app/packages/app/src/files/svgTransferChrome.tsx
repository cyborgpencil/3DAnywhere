import { useSyncExternalStore, type ReactElement } from 'react';
import type { SvgExportUnit } from '@3da/io';
import { SvgDropOverlay, SvgExportDialog, SvgImportDialog } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';
import {
  commitSvgExport,
  commitSvgImport,
  describeImport,
  importTargetLabel,
  saveSvgText,
  svgUnitChoices,
  type ImportDraft,
  type SvgPlace,
} from './svgTransfer';

export type ExportDraft = {
  readonly sketchId: string;
  readonly fileName: string;
  readonly unit: SvgExportUnit;
  readonly construction: 'omit' | 'dashed';
};

export type SvgChromeProps = {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly partMode: boolean;
  readonly hoverName: string | null;
  readonly importDraft: ImportDraft | null;
  readonly setImportDraft: (draft: ImportDraft | null) => void;
  readonly exportDraft: ExportDraft | null;
  readonly setExportDraft: (draft: ExportDraft | null) => void;
};

function closeAfterImport(
  runtime: AppRuntime,
  showToast: ShowToast,
  draft: ImportDraft | null,
  hasActive: boolean,
): boolean {
  if (!draft) return false;
  try {
    commitSvgImport(runtime, showToast, draft, hasActive);
    return true;
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Import failed.', 'warn');
    return false;
  }
}

function ImportDialog(props: {
  readonly draft: ImportDraft;
  readonly hasActive: boolean;
  readonly setImportDraft: (draft: ImportDraft | null) => void;
  readonly onApplyImport: () => void;
}): ReactElement {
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

function ExportDialog(props: {
  readonly draft: ExportDraft;
  readonly setExportDraft: (draft: ExportDraft | null) => void;
  readonly onApplyExport: () => void;
}): ReactElement {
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

/** Drop overlay and the SVG import or export dialog (lazy-loaded). */
export function SvgTransferChrome(props: SvgChromeProps): ReactElement {
  const doc = useSyncExternalStore(props.runtime.store.subscribe, props.runtime.store.getDocument);
  const hasActive = doc.activeSketchId !== null;
  const targetLabel = importTargetLabel(doc, props.partMode);

  const applyImport = (): void => {
    if (closeAfterImport(props.runtime, props.showToast, props.importDraft, hasActive)) {
      props.setImportDraft(null);
    }
  };
  const applyExport = (): void => {
    const file = props.exportDraft ? commitSvgExport(props.runtime, props.exportDraft) : null;
    if (!file) {
      props.showToast('Open a sketch before exporting SVG.', 'warn');
      return;
    }
    void saveSvgText(file.name, file.svg).then((result) => {
      if (result !== 'abort') props.showToast(`Exported ${file.name}`);
    });
    props.setExportDraft(null);
  };

  return (
    <>
      {props.hoverName ? (
        <SvgDropOverlay fileName={props.hoverName} targetLabel={targetLabel} />
      ) : null}
      {props.importDraft ? (
        <ImportDialog
          draft={props.importDraft}
          hasActive={hasActive}
          setImportDraft={props.setImportDraft}
          onApplyImport={applyImport}
        />
      ) : null}
      {props.exportDraft ? (
        <ExportDialog
          draft={props.exportDraft}
          setExportDraft={props.setExportDraft}
          onApplyExport={applyExport}
        />
      ) : null}
    </>
  );
}
