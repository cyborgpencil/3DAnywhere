import { useSyncExternalStore, type ReactElement } from 'react';
import { getSketchNode, isFeatureEnabled, type NodeId, type ProjectDocument } from '@3da/core';
import {
  formatShareExportToast,
  formatSvgNotReadSummary,
  formatSvgSkippedSummary,
  type SvgConstructionMode,
  type SvgCurveMode,
  type SvgEllipseMode,
  type SvgExportCurves,
  type SvgExportLayers,
  type SvgExportScope,
  type SvgExportUnit,
  type SvgImportReportData,
  type SvgUseMode,
} from '@3da/io';
import { SvgDropOverlay, SvgExportDialog, SvgImportDialog, SvgImportReport } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';
import { resolveUnlockedImportDocument } from './svgDocumentTransfer';
import {
  commitSvgExport,
  commitSvgImport,
  describeExport,
  copySvgImportReport,
  describeImport,
  importTargetLabel,
  saveSvgText,
  shareSvgText,
  svgUnitChoices,
  type ExportDraft,
  type ImportDraft,
  type SvgPlace,
} from './svgTransfer';

export type { ExportDraft } from './svgTransfer';

export type SvgChromeProps = {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly partMode: boolean;
  readonly hoverName: string | null;
  readonly importDraft: ImportDraft | null;
  readonly setImportDraft: (draft: ImportDraft | null) => void;
  readonly importReport: SvgImportReportData | null;
  readonly setImportReport: (report: SvgImportReportData | null) => void;
  readonly exportDraft: ExportDraft | null;
  readonly setExportDraft: (draft: ExportDraft | null) => void;
  readonly onExtrudeSketch?:
    ((target: { readonly sketchId: NodeId; readonly fileName: string }) => void) | undefined;
};

function closeAfterImport(
  runtime: AppRuntime,
  showToast: ShowToast,
  draft: ImportDraft | null,
  hasActive: boolean,
): { readonly ok: boolean; readonly report: SvgImportReportData | null } {
  if (!draft) return { ok: false, report: null };
  try {
    const report = commitSvgImport(runtime, showToast, draft, hasActive);
    return { ok: report !== null, report };
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Import failed.', 'warn');
    return { ok: false, report: null };
  }
}

function ImportDialog(props: {
  readonly doc: ProjectDocument;
  readonly draft: ImportDraft;
  readonly hasActive: boolean;
  readonly activeSketchName: string;
  readonly setImportDraft: (draft: ImportDraft | null) => void;
  readonly onApplyImport: () => void;
}): ReactElement {
  const view = describeImport(props.draft, props.hasActive);
  const targetDoc = resolveUnlockedImportDocument(props.doc, props.draft.targetDocumentId);
  const places = [
    {
      value: 'active',
      label: props.activeSketchName,
      testId: 'svg-place-active',
      disabled: !props.hasActive,
    },
    { value: 'new-xy', label: 'New sketch on XY', testId: 'svg-place-new' },
    ...(isFeatureEnabled('drawMode')
      ? [
          {
            value: 'document',
            label: targetDoc ? targetDoc.name : 'Document (none)',
            testId: 'svg-place-document',
            disabled: targetDoc === null,
          },
        ]
      : []),
  ];
  return (
    <SvgImportDialog
      fileName={props.draft.fileName}
      subtitle={view.subtitle}
      previewUrl={view.previewUrl}
      found={view.found}
      units={svgUnitChoices(props.draft.unit)}
      unit={props.draft.unit}
      scale={props.draft.scale}
      sizeLabel={view.sizeLabel}
      places={places}
      place={view.place}
      curves={props.draft.curves}
      ellipses={props.draft.ellipses}
      useCopies={props.draft.useCopies}
      joinLabel="0.01 mm"
      error={view.error}
      onUnit={(unit) => {
        props.setImportDraft({ ...props.draft, unit: unit as ImportDraft['unit'] });
      }}
      onScale={(scale) => {
        props.setImportDraft({ ...props.draft, scale });
      }}
      onPlace={(place) => {
        props.setImportDraft({
          ...props.draft,
          place: place as SvgPlace,
          targetDocumentId: place === 'document' ? (targetDoc?.id ?? null) : null,
        });
      }}
      onCurves={(curves) => {
        props.setImportDraft({ ...props.draft, curves: curves as SvgCurveMode });
      }}
      onEllipses={(ellipses) => {
        props.setImportDraft({ ...props.draft, ellipses: ellipses as SvgEllipseMode });
      }}
      onUseCopies={(useCopies) => {
        props.setImportDraft({ ...props.draft, useCopies: useCopies as SvgUseMode });
      }}
      onCancel={() => {
        props.setImportDraft(null);
      }}
      onApply={props.onApplyImport}
    />
  );
}

const SVG_EXPORT_UNITS = [
  { value: 'mm', label: 'mm', testId: 'svg-export-mm' },
  { value: 'in', label: 'in', testId: 'svg-export-in' },
  { value: 'px', label: 'px', testId: 'svg-export-px' },
] as const;

function ExportDialog(props: {
  readonly doc: ProjectDocument;
  readonly draft: ExportDraft;
  readonly selectedEntityIds: readonly NodeId[];
  readonly setExportDraft: (draft: ExportDraft | null) => void;
  readonly onApplyExport: () => void;
  readonly onShareExport: () => void;
}): ReactElement {
  const draft = props.draft;
  const view = describeExport(props.doc, draft, props.selectedEntityIds);
  const update = (patch: Partial<ExportDraft>): void => {
    props.setExportDraft({ ...draft, ...patch });
  };
  return (
    <SvgExportDialog
      summary={view.summary}
      scopes={[
        {
          value: 'active',
          label: 'Active sketch',
          testId: 'svg-export-what-active',
          disabled: !view.hasActive,
          tooltip: view.hasActive ? undefined : 'No active sketch',
        },
        {
          value: 'visible',
          label: 'All visible sketches',
          testId: 'svg-export-what-visible',
          disabled: !view.hasVisible && !draft.svgDocumentId,
          tooltip: view.hasVisible || draft.svgDocumentId ? undefined : 'No visible sketches',
        },
        {
          value: 'selection',
          label: 'Selection',
          testId: 'svg-export-what-selection',
          disabled: !view.hasSelection,
          tooltip: view.hasSelection ? undefined : 'Select sketch entities first',
        },
      ]}
      scope={view.scope}
      fileName={draft.fileName}
      units={[...SVG_EXPORT_UNITS]}
      unit={draft.unit}
      curves={draft.curves}
      construction={draft.construction}
      layers={draft.layers}
      strokeWidth={draft.strokeWidth}
      viewBoxLabel={view.viewBoxLabel}
      error={view.error}
      onScope={(scope) => {
        update({ scope: scope as SvgExportScope });
      }}
      onFileName={(fileName) => {
        update({ fileName });
      }}
      onUnit={(unit) => {
        update({ unit: unit as SvgExportUnit });
      }}
      onCurves={(curves) => {
        update({ curves: curves as SvgExportCurves });
      }}
      onConstruction={(construction) => {
        update({ construction: construction as SvgConstructionMode });
      }}
      onLayers={(layers) => {
        update({ layers: layers as SvgExportLayers });
      }}
      onStrokeWidth={(strokeWidth) => {
        update({ strokeWidth });
      }}
      onCancel={() => {
        props.setExportDraft(null);
      }}
      onShare={props.onShareExport}
      onApply={props.onApplyExport}
    />
  );
}

function ImportReportCard(props: {
  readonly report: SvgImportReportData;
  readonly showToast: ShowToast;
  readonly setImportReport: (report: SvgImportReportData | null) => void;
  readonly onExtrudeSketch?:
    ((target: { readonly sketchId: NodeId; readonly fileName: string }) => void) | undefined;
}): ReactElement {
  const { report } = props;
  const skippedText = formatSvgSkippedSummary(report.skippedItems);
  const notReadText = formatSvgNotReadSummary(report.notRead);
  return (
    <SvgImportReport
      fileName={report.fileName}
      totalEntities={report.totalEntities}
      lines={report.lines}
      arcs={report.arcs}
      circles={report.circles}
      splines={report.splines}
      ellipses={report.ellipses}
      skippedText={skippedText}
      hasSkipped={skippedText !== ''}
      notReadText={notReadText}
      leftOutText={report.leftOutText}
      canExtrudeRegions={
        (report.regionCount ?? 0) > 0 && Boolean(report.sketchId) && Boolean(props.onExtrudeSketch)
      }
      onExtrudeRegions={() => {
        if (!report.sketchId || !props.onExtrudeSketch) return;
        const target = { sketchId: report.sketchId, fileName: report.fileName };
        props.setImportReport(null);
        props.onExtrudeSketch(target);
      }}
      onCopy={() => {
        copySvgImportReport(report, props.showToast);
      }}
      onDone={() => {
        props.setImportReport(null);
      }}
    />
  );
}

function triggerSvgExportOrShare(
  props: SvgChromeProps,
  entityIds: readonly NodeId[],
  share: boolean,
): void {
  const file = props.exportDraft
    ? commitSvgExport(props.runtime, props.exportDraft, entityIds)
    : null;
  if (!file) {
    props.showToast('Open a sketch before exporting SVG.', 'warn');
    return;
  }
  props.setExportDraft(null);
  if (share) {
    void shareSvgText(file.name, file.svg).then(
      (result) => {
        const msg = formatShareExportToast(file.name, result);
        if (msg) {
          if (result === 'unavailable') props.showToast(msg, 'warn');
          else props.showToast(msg);
        }
      },
      () => {
        props.showToast('SVG share failed.', 'warn');
      },
    );
    return;
  }
  void saveSvgText(file.name, file.svg).then((result) => {
    if (result !== 'abort') props.showToast(`Exported ${file.name}`);
  });
}

/** Drop overlay, SVG import/export dialogs, and post-import report (lazy-loaded). */
export function SvgTransferChrome(props: SvgChromeProps): ReactElement {
  const doc = useSyncExternalStore(props.runtime.store.subscribe, props.runtime.store.getDocument);
  const selection = useSyncExternalStore(
    props.runtime.sketchSelection.subscribe,
    props.runtime.sketchSelection.getSnapshot,
  );
  const hasActive = doc.activeSketchId !== null;
  const activeSketchName =
    (doc.activeSketchId ? getSketchNode(doc, doc.activeSketchId)?.name : null) ?? 'Active sketch';
  const targetLabel = importTargetLabel(doc, props.partMode);

  const applyImport = (): void => {
    const res = closeAfterImport(props.runtime, props.showToast, props.importDraft, hasActive);
    if (res.ok) {
      props.setImportDraft(null);
      props.setImportReport(res.report);
    }
  };
  const applyExport = (): void => {
    triggerSvgExportOrShare(props, selection.entityIds, false);
  };
  const shareExport = (): void => {
    triggerSvgExportOrShare(props, selection.entityIds, true);
  };

  return (
    <>
      {props.hoverName ? (
        <SvgDropOverlay fileName={props.hoverName} targetLabel={targetLabel} />
      ) : null}
      {props.importDraft ? (
        <ImportDialog
          doc={doc}
          draft={props.importDraft}
          hasActive={hasActive}
          activeSketchName={activeSketchName}
          setImportDraft={props.setImportDraft}
          onApplyImport={applyImport}
        />
      ) : null}
      {props.importReport ? (
        <ImportReportCard
          report={props.importReport}
          showToast={props.showToast}
          setImportReport={props.setImportReport}
          onExtrudeSketch={props.onExtrudeSketch}
        />
      ) : null}
      {props.exportDraft ? (
        <ExportDialog
          doc={doc}
          draft={props.exportDraft}
          selectedEntityIds={selection.entityIds}
          setExportDraft={props.setExportDraft}
          onApplyExport={applyExport}
          onShareExport={shareExport}
        />
      ) : null}
    </>
  );
}
