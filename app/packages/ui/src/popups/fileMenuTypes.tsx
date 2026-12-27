import type { NodeId } from '@3da/core';
import type { ReactElement } from 'react';
import { hasFileShareSupport, type ShareSheetTarget } from '../files/shareSheetLinks';

export type FileMenuProject = {
  readonly id: NodeId;
  readonly name: string;
};

export type FileMenuSnapshot = {
  readonly id: string;
  readonly label: string;
};

export type FilePrintabilitySummary = {
  readonly status: 'ready' | 'warn';
  readonly overhangTriangleCount: number;
  readonly overhangAreaMm2: number;
  readonly thinWallTriangleCount: number;
  readonly minWallMm: number | null;
  readonly bedContactAreaMm2: number;
  readonly bodyCount: number;
};

export type FileActionsMenuProps = {
  readonly projectName?: string | undefined;
  readonly appVersion?: string | undefined;
  readonly recentProjects?: readonly FileMenuProject[] | undefined;
  readonly snapshots?: readonly FileMenuSnapshot[] | undefined;
  readonly onNewProject?: (() => void) | undefined;
  /** Opens the Project Screen (every stored project with its thumbnail and location). */
  readonly onOpenProjects?: (() => void) | undefined;
  readonly onOpenImport?: (() => void) | undefined;
  readonly onOpenImport3d?: (() => void) | undefined;
  readonly onSaveProject?: (() => void) | undefined;
  readonly onSaveAsProject?: (() => void) | undefined;
  readonly onMenuOpen?: (() => void) | undefined;
  readonly onExportProject?: (() => void) | undefined;
  readonly onShareProject?: (() => void) | undefined;
  readonly onOpenShareSheet?: ((target?: ShareSheetTarget) => void) | undefined;
  readonly layFlatExport?: boolean | undefined;
  readonly onToggleLayFlatExport?: (() => void) | undefined;
  readonly preserveAssemblyExport?: boolean | undefined;
  readonly onTogglePreserveAssemblyExport?: (() => void) | undefined;
  readonly hasReferenceScans?: boolean | undefined;
  readonly includeScansInShare?: boolean | undefined;
  readonly onToggleIncludeScansInShare?: (() => void) | undefined;
  readonly printabilityCheckEnabled?: boolean | undefined;
  readonly printabilitySummary?: FilePrintabilitySummary | null | undefined;
  readonly onTogglePrintabilityCheck?: (() => void) | undefined;
  readonly onExportStl?: (() => void) | undefined;
  readonly onShareStl?: (() => void) | undefined;
  readonly onExport3mf?: (() => void) | undefined;
  readonly onShare3mf?: (() => void) | undefined;
  readonly onExportStep?: (() => void) | undefined;
  readonly onShareStep?: (() => void) | undefined;
  readonly onExportObj?: (() => void) | undefined;
  readonly onShareObj?: (() => void) | undefined;
  readonly onExportGlb?: (() => void) | undefined;
  readonly onShareGlb?: (() => void) | undefined;
  readonly fileShareSupported?: boolean | undefined;
  readonly onRenameProject?: (() => void) | undefined;
  readonly onDuplicateProject?: (() => void) | undefined;
  readonly onDeleteProject?: (() => void) | undefined;
  readonly onOpenRecent?: ((id: NodeId) => void) | undefined;
  readonly onRestoreSnapshot?: ((id: string) => void) | undefined;
  readonly onAbout?: (() => void) | undefined;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onCopyErrorReport?: (() => void) | undefined;
  readonly errorReportTag?: string | undefined;
  readonly onStorageDiagnostics?: (() => void) | undefined;
  readonly storageUsageTag?: string | undefined;
  readonly onCommandSearch?: (() => void) | undefined;
  readonly onImportSvg?: (() => void) | undefined;
  readonly onImportImage?: (() => void) | undefined;
  readonly onExportSvg?: (() => void) | undefined;
  readonly onShareSvg?: (() => void) | undefined;
  readonly onExportMachine?: (() => void) | undefined;
  readonly displayUnit?: 'mm' | 'in' | undefined;
  readonly onToggleUnits?: (() => void) | undefined;
  readonly showLockedViewGrid?: boolean | undefined;
  readonly onToggleLockedViewGrid?: (() => void) | undefined;
  readonly schemaWarning?: string | undefined;
};

export function MenuActionItem(props: {
  readonly testId: string;
  readonly label: string;
  readonly tag?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onClick?: (() => void) | undefined;
}): ReactElement {
  const isDisabled = props.disabled ?? props.onClick === undefined;
  const button = (
    <button
      type="button"
      role="menuitem"
      className="morem__item"
      data-testid={props.testId}
      data-tooltip={!isDisabled ? props.tooltip : undefined}
      disabled={isDisabled}
      onClick={props.onClick}
    >
      <span>{props.label}</span>
      {props.tag ? <span className="morem__tag">{props.tag}</span> : null}
    </button>
  );
  if (isDisabled && props.tooltip) {
    return (
      <span className="btn-tip-slot" data-tooltip={props.tooltip}>
        {button}
      </span>
    );
  }
  return button;
}

export function MenuToggleItem(props: {
  readonly testId: string;
  readonly label: string;
  readonly checked: boolean;
  readonly tooltip?: string | undefined;
  readonly onToggle?: (() => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={props.checked}
      className={props.checked ? 'morem__item morem__item--on' : 'morem__item'}
      data-testid={props.testId}
      data-tooltip={props.tooltip}
      onClick={props.onToggle}
    >
      <span>{props.label}</span>
      <span className={props.checked ? 'morem__chk morem__chk--on' : 'morem__chk'}>
        {props.checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

function wrapAction(onClose: (() => void) | undefined, fn: (() => void) | undefined) {
  if (!fn) return undefined;
  if (!onClose) return fn;
  return () => {
    onClose();
    fn();
  };
}

function MenuExportRow(props: {
  readonly testId: string;
  readonly label: string;
  readonly shareTestId: string;
  readonly shareTooltip: string;
  readonly tooltip?: string | undefined;
  readonly shareDisabled?: boolean | undefined;
  readonly shareUnsupported?: boolean | undefined;
  readonly onExport?: (() => void) | undefined;
  readonly onShare?: (() => void) | undefined;
}): ReactElement {
  const isDisabled = Boolean(props.shareDisabled) || props.onShare === undefined;
  const shareClass = props.shareUnsupported
    ? 'morem__share-btn morem__share-btn--unsupported'
    : 'morem__share-btn';
  const shareButton = (
    <button
      type="button"
      role="menuitem"
      className={shareClass}
      data-testid={props.shareTestId}
      data-tooltip={!isDisabled ? props.shareTooltip : undefined}
      disabled={isDisabled}
      onClick={props.onShare}
    >
      Share…
    </button>
  );
  return (
    <div className="morem__split-row">
      <MenuActionItem
        testId={props.testId}
        label={props.label}
        tooltip={props.tooltip}
        onClick={props.onExport}
      />
      {isDisabled && props.shareUnsupported ? (
        <span className="btn-tip-slot morem__share-tip-slot" data-tooltip={props.shareTooltip}>
          {shareButton}
        </span>
      ) : (
        shareButton
      )}
    </div>
  );
}

function PrintLayoutToggles(props: {
  readonly menu: 'files' | 'settings';
  readonly actions: FileActionsMenuProps;
}): ReactElement {
  const { menu: p, actions: a } = props;
  return (
    <>
      {a.onToggleLayFlatExport ? (
        <MenuToggleItem
          testId={`${p}-export-lay-flat`}
          label="Lay flat for 3D print"
          checked={a.layFlatExport ?? true}
          tooltip="Orient every part flat on Z = 0 for STL and 3MF print exports"
          onToggle={a.onToggleLayFlatExport}
        />
      ) : null}
      {a.onTogglePreserveAssemblyExport && (a.layFlatExport ?? true) ? (
        <MenuToggleItem
          testId={`${p}-export-preserve-assembly`}
          label="Preserve assembly layout"
          checked={a.preserveAssemblyExport ?? false}
          tooltip="Keep multi-body print-in-place parts together and ground the assembly on Z = 0"
          onToggle={a.onTogglePreserveAssemblyExport}
        />
      ) : null}
    </>
  );
}

function PrintabilitySection(props: {
  readonly menu: 'files' | 'settings';
  readonly actions: FileActionsMenuProps;
}): ReactElement | null {
  const { menu: p, actions: a } = props;
  if (!a.onTogglePrintabilityCheck) return null;
  const enabled = Boolean(a.printabilityCheckEnabled);
  const s = a.printabilitySummary;
  const overhangText = s
    ? s.overhangTriangleCount > 0
      ? `${String(Math.round(s.overhangAreaMm2))} mm² (${String(s.overhangTriangleCount)} tris)`
      : 'None'
    : 'Analyzing…';
  const thinText = s
    ? s.thinWallTriangleCount > 0 && s.minWallMm !== null
      ? `min ${s.minWallMm.toFixed(2)} mm`
      : 'OK'
    : 'Analyzing…';
  const bedText = s ? `${String(Math.round(s.bedContactAreaMm2))} mm²` : 'Analyzing…';

  return (
    <>
      <MenuToggleItem
        testId={`${p}-export-printability`}
        label="Printability check"
        checked={enabled}
        tooltip="Highlight >45° overhangs, <1.2 mm thin walls, and build-plate contact in the viewport"
        onToggle={a.onTogglePrintabilityCheck}
      />
      {enabled ? (
        <div className="morem__printability" data-testid={`${p}-printability-summary`}>
          <div className="morem__print-row" data-testid={`${p}-printability-overhang`}>
            <span className="morem__print-dot morem__print-dot--overhang" aria-hidden="true" />
            <span>Overhangs &gt;45°: {overhangText}</span>
          </div>
          <div className="morem__print-row" data-testid={`${p}-printability-thin`}>
            <span className="morem__print-dot morem__print-dot--thin" aria-hidden="true" />
            <span>Thin walls &lt;1.2 mm: {thinText}</span>
          </div>
          <div className="morem__print-row" data-testid={`${p}-printability-bed`}>
            <span className="morem__print-dot morem__print-dot--bed" aria-hidden="true" />
            <span>Bed contact: {bedText}</span>
          </div>
        </div>
      ) : null}
    </>
  );
}

const UNSUPPORTED_SHARE_TIP = 'File Share unavailable in this browser — use Download';

function MeshAndSolidExportRows(props: {
  readonly menu: 'files' | 'settings';
  readonly actions: FileActionsMenuProps;
  readonly onClose?: (() => void) | undefined;
  readonly shareUnsupported: boolean;
  readonly shareFor: (
    target: Exclude<ShareSheetTarget, 'project'>,
    fn: (() => void) | undefined,
  ) => (() => void) | undefined;
}): ReactElement {
  const { menu: p, actions: a, onClose, shareUnsupported, shareFor } = props;
  const usesSheet = Boolean(a.onOpenShareSheet);
  const tip = (fallback: string) =>
    shareUnsupported
      ? UNSUPPORTED_SHARE_TIP
      : usesSheet
        ? 'Open Share options (Google Drive, Download, link)'
        : fallback;
  return (
    <>
      <MenuExportRow
        testId={`${p}-export-stl`}
        label="Export STL"
        shareTestId={`${p}-share-stl`}
        shareTooltip={tip('Share STL mesh via native share sheet')}
        shareDisabled={shareUnsupported}
        shareUnsupported={shareUnsupported}
        onExport={wrapAction(onClose, a.onExportStl)}
        onShare={shareFor('stl', a.onShareStl)}
      />
      <MenuExportRow
        testId={`${p}-export-3mf`}
        label="Export 3MF"
        shareTestId={`${p}-share-3mf`}
        shareTooltip={tip('Share 3MF print package via native share sheet')}
        shareDisabled={shareUnsupported}
        shareUnsupported={shareUnsupported}
        onExport={wrapAction(onClose, a.onExport3mf)}
        onShare={shareFor('3mf', a.onShare3mf)}
      />
      <MenuExportRow
        testId={`${p}-export-step`}
        label="Export STEP"
        shareTestId={`${p}-share-step`}
        shareTooltip={tip('Share STEP solid via native share sheet')}
        shareDisabled={shareUnsupported}
        shareUnsupported={shareUnsupported}
        onExport={wrapAction(onClose, a.onExportStep)}
        onShare={shareFor('step', a.onShareStep)}
      />
      {a.onExportObj || a.onShareObj ? (
        <MenuExportRow
          testId={`${p}-export-obj`}
          label="Export OBJ"
          shareTestId={`${p}-share-obj`}
          shareTooltip={tip('Share OBJ mesh via native share sheet')}
          shareDisabled={shareUnsupported}
          shareUnsupported={shareUnsupported}
          onExport={wrapAction(onClose, a.onExportObj)}
          onShare={shareFor('obj', a.onShareObj)}
        />
      ) : null}
      {a.onExportGlb || a.onShareGlb ? (
        <MenuExportRow
          testId={`${p}-export-glb`}
          label="Export GLB"
          shareTestId={`${p}-share-glb`}
          shareTooltip={tip('Share GLB scene via native share sheet')}
          shareDisabled={shareUnsupported}
          shareUnsupported={shareUnsupported}
          onExport={wrapAction(onClose, a.onExportGlb)}
          onShare={shareFor('glb', a.onShareGlb)}
        />
      ) : null}
    </>
  );
}

function getShareHintText(usesSheet: boolean, canShareFiles: boolean): string {
  if (usesSheet) {
    return canShareFiles
      ? 'Share… opens Google Drive, Download & more (CAD files share as .txt)'
      : 'Share… opens Google Drive, Download, Messages, Email & Copy';
  }
  return canShareFiles
    ? 'Android: Share… › Save to Drive (CAD files share as .txt)'
    : 'File Share unavailable in this browser — use Download.';
}

function getShareRowTip(usesSheet: boolean, unsupported: boolean, fallback: string): string {
  if (unsupported) return UNSUPPORTED_SHARE_TIP;
  return usesSheet ? 'Open Share options (Google Drive, Download, link)' : fallback;
}

function SvgExportRows(props: {
  readonly menu: 'files' | 'settings';
  readonly actions: FileActionsMenuProps;
  readonly onClose?: (() => void) | undefined;
  readonly shareUnsupported: boolean;
  readonly usesSheet: boolean;
  readonly shareFor: (
    target: Exclude<ShareSheetTarget, 'project'>,
    fn: (() => void) | undefined,
  ) => (() => void) | undefined;
}): ReactElement {
  const { menu: p, actions: a, onClose, shareUnsupported, usesSheet, shareFor } = props;
  return (
    <>
      {a.onImportSvg ? (
        <MenuActionItem
          testId={`${p}-import-svg`}
          label="Import SVG…"
          tag="Ctrl+I"
          tooltip="Import SVG (Ctrl+I)"
          onClick={wrapAction(onClose, a.onImportSvg)}
        />
      ) : null}
      <MenuExportRow
        testId={`${p}-export-svg`}
        label="Export sketch as SVG…"
        shareTestId={`${p}-share-svg`}
        shareTooltip={getShareRowTip(
          usesSheet,
          shareUnsupported,
          'Share sketch SVG via native share sheet',
        )}
        shareDisabled={shareUnsupported}
        shareUnsupported={shareUnsupported}
        tooltip="Export sketch as SVG (Ctrl+Shift+E)"
        onExport={wrapAction(onClose, a.onExportSvg)}
        onShare={shareFor('svg', a.onShareSvg)}
      />
    </>
  );
}

/** Shared export + Share rows rendered in both FilesMenu and SettingsMenu. */
export function ExportActionsSection(props: {
  readonly menu: 'files' | 'settings';
  readonly actions: FileActionsMenuProps;
  readonly onClose?: (() => void) | undefined;
  readonly onShareClose?: (() => void) | undefined;
}): ReactElement {
  const { menu: p, actions: a, onClose, onShareClose } = props;
  const showSvg = Boolean(a.onImportSvg || a.onExportSvg || a.onShareSvg);
  const canShareFiles = a.fileShareSupported ?? hasFileShareSupport();
  const usesSheet = Boolean(a.onOpenShareSheet);
  const shareUnsupported = !usesSheet && !canShareFiles;
  const shareFor = (target: Exclude<ShareSheetTarget, 'project'>, fn: (() => void) | undefined) =>
    usesSheet
      ? wrapAction(onShareClose ?? onClose, () => {
          a.onOpenShareSheet?.(target);
        })
      : wrapAction(onClose, fn);
  const showInfoStyle = usesSheet || canShareFiles;
  return (
    <>
      <div
        className={
          showInfoStyle ? 'morem__share-note' : 'morem__share-note morem__share-note--unsupported'
        }
        role={showInfoStyle ? undefined : 'status'}
        data-testid={showInfoStyle ? `${p}-share-hint` : `${p}-share-unsupported-note`}
      >
        {getShareHintText(usesSheet, canShareFiles)}
      </div>
      <MenuExportRow
        testId={`${p}-export-3da`}
        label="Export .3da"
        shareTestId={`${p}-share-3da`}
        shareTooltip={getShareRowTip(usesSheet, shareUnsupported, 'Share .3da project archive')}
        shareDisabled={shareUnsupported}
        shareUnsupported={shareUnsupported}
        onExport={wrapAction(onClose, a.onExportProject)}
        onShare={shareFor('3da', a.onShareProject)}
      />
      {a.hasReferenceScans && a.onToggleIncludeScansInShare ? (
        <MenuToggleItem
          testId={`${p}-share-include-scans`}
          label="Include scans when sharing"
          checked={Boolean(a.includeScansInShare)}
          tooltip="Reference scans stay on this device unless enabled for sharing"
          onToggle={a.onToggleIncludeScansInShare}
        />
      ) : null}
      <PrintLayoutToggles menu={p} actions={a} />
      <PrintabilitySection menu={p} actions={a} />
      <MeshAndSolidExportRows
        menu={p}
        actions={a}
        onClose={onClose}
        shareUnsupported={shareUnsupported}
        shareFor={shareFor}
      />
      {showSvg ? (
        <SvgExportRows
          menu={p}
          actions={a}
          onClose={onClose}
          shareUnsupported={shareUnsupported}
          usesSheet={usesSheet}
          shareFor={shareFor}
        />
      ) : null}
    </>
  );
}
