import { useRef, type ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type Import3dUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export type Import3dStagedInfo = {
  readonly fileName: string;
  readonly formatLabel: string;
  readonly targetKind: 'solid' | 'mesh';
  readonly detectedUnit: Import3dUnit | null;
  readonly byteLength: number;
};

export type Import3dDialogProps = {
  readonly visible: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly stagedFile: Import3dStagedInfo | null;
  readonly units: Import3dUnit;
  readonly onPickFile: (file: File) => void;
  readonly onChangeUnits: (units: Import3dUnit) => void;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${String(bytes)} B`;
}

function Import3dSummaryCard({
  stagedFile,
}: {
  readonly stagedFile: Import3dStagedInfo;
}): ReactElement {
  return (
    <div className="import3d-dialog__summary" data-testid="import-3d-summary">
      <div className="import3d-dialog__file">{stagedFile.fileName}</div>
      <div className="import3d-dialog__meta">
        <span>{stagedFile.formatLabel}</span>
        <span>·</span>
        <span>{stagedFile.targetKind === 'solid' ? 'Solid body (OCCT)' : 'Mesh body'}</span>
        <span>·</span>
        <span>{formatFileSize(stagedFile.byteLength)}</span>
        {stagedFile.detectedUnit ? (
          <>
            <span>·</span>
            <span>File unit: {stagedFile.detectedUnit}</span>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Import3dUnitsField({
  units,
  busy,
  onChangeUnits,
}: {
  readonly units: Import3dUnit;
  readonly busy: boolean;
  readonly onChangeUnits: (units: Import3dUnit) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <label className="dlg-row__label" htmlFor="import-3d-units-select">
        Units
      </label>
      <div className="dlg-row__ctrl">
        <select
          id="import-3d-units-select"
          className="import3d-dialog__select"
          data-testid="import-3d-units"
          value={units}
          disabled={busy}
          onChange={(e) => {
            onChangeUnits(e.target.value as Import3dUnit);
          }}
        >
          <option value="mm">Millimeters (mm)</option>
          <option value="cm">Centimeters (cm)</option>
          <option value="m">Meters (m)</option>
          <option value="in">Inches (in)</option>
          <option value="ft">Feet (ft)</option>
        </select>
      </div>
    </div>
  );
}

function Import3dPickerRow({
  fileInputRef,
  browseRef,
  busy,
  hasStaged,
  onPickFile,
}: {
  readonly fileInputRef: { current: HTMLInputElement | null };
  readonly browseRef: { current: HTMLButtonElement | null };
  readonly busy: boolean;
  readonly hasStaged: boolean;
  readonly onPickFile: (file: File) => void;
}): ReactElement {
  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        hidden
        accept=".stl,.step,.stp,.iges,.igs,.3mf,.obj,.ply,.gltf,.glb"
        data-testid="import-3d-file-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onPickFile(f);
        }}
      />
      <div className="import3d-dialog__picker">
        <button
          ref={browseRef}
          type="button"
          className="dlg-btn import3d-dialog__browse"
          data-testid="import-3d-browse"
          disabled={busy}
          onClick={() => {
            fileInputRef.current?.click();
          }}
        >
          <span>{hasStaged ? 'Change 3D file…' : 'Choose 3D file…'}</span>
        </button>
      </div>
    </>
  );
}

function Import3dActions({
  busy,
  canConfirm,
  onCancel,
  onConfirm,
}: {
  readonly busy: boolean;
  readonly canConfirm: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-tooltip="Cancel (Esc)"
        data-testid="import-3d-cancel"
        onClick={onCancel}
      >
        <UiIcon name="x" size={14} strokeWidth={2.5} />
        <span>Cancel</span>
      </button>
      <button
        type="button"
        className="dlg-btn dlg-btn--ok"
        data-tooltip="Import staged 3D model (Enter)"
        data-testid="import-3d-confirm"
        disabled={!canConfirm}
        onClick={onConfirm}
      >
        <UiIcon name="check" size={14} strokeWidth={2.5} />
        <span>{busy ? 'Importing…' : 'Import'}</span>
      </button>
    </div>
  );
}

/** Modal dialog for Files > Import 3D… supporting STL, STEP, IGES, 3MF, OBJ, PLY, and glTF/GLB. */
export function Import3dDialog(props: Import3dDialogProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const browseRef = useRef<HTMLButtonElement>(null);
  const canConfirm = Boolean(props.stagedFile) && !props.busy && !props.error;

  useDialogAutoFocus(dialogRef, {
    active: props.visible,
    initialFocusRef: browseRef,
    trapFocus: true,
    onEscape: props.onCancel,
  });

  if (!props.visible) return null;

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className="dlg-card import3d-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Import 3D Model"
      data-testid="import-3d-dialog"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
          event.preventDefault();
          event.stopPropagation();
          if (canConfirm) props.onConfirm();
        }
      }}
    >
      <div className="svg-dialog__head">
        <h2 className="svg-dialog__title">Import 3D Model</h2>
        <span className="svg-dialog__sub">Offline</span>
      </div>
      <div className="import3d-dialog__formats">
        STL · STEP · IGES · 3MF · OBJ · PLY · glTF / GLB
      </div>
      <Import3dPickerRow
        fileInputRef={fileInputRef}
        browseRef={browseRef}
        busy={props.busy}
        hasStaged={Boolean(props.stagedFile)}
        onPickFile={props.onPickFile}
      />
      {props.stagedFile ? <Import3dSummaryCard stagedFile={props.stagedFile} /> : null}
      <Import3dUnitsField
        units={props.units}
        busy={props.busy}
        onChangeUnits={props.onChangeUnits}
      />
      {props.error ? (
        <div className="import3d-dialog__error" role="alert" data-testid="import-3d-error">
          {props.error}
        </div>
      ) : null}
      <Import3dActions
        busy={props.busy}
        canConfirm={canConfirm}
        onCancel={props.onCancel}
        onConfirm={props.onConfirm}
      />
    </section>
  );
}
