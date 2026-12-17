import { useState, type ReactElement } from 'react';
import type { PhotoTraceCalibrationKitKind } from '../photoTraceTypes';
import type { CalibrationKitDraft, PhotoTracePhase3Api } from './usePhotoTracePhase3State';

function KitNumField({
  label,
  testId,
  min,
  step,
  value,
  onChange,
}: {
  readonly label: string;
  readonly testId?: string;
  readonly min: number;
  readonly step: number;
  readonly value: number;
  readonly onChange: (v: number) => void;
}): ReactElement {
  return (
    <label className="ptr-field">
      <span>{label}</span>
      <input
        className="ptr-input"
        type="number"
        min={min}
        step={step}
        data-testid={testId}
        value={value}
        onChange={(e) => {
          onChange(Number(e.target.value));
        }}
      />
    </label>
  );
}

function KitDimensionInputs({
  kind,
  barLengthMm,
  markerSizeMm,
  widthMm,
  heightMm,
  onBarLengthChange,
  onMarkerSizeChange,
  onWidthChange,
  onHeightChange,
}: {
  readonly kind: PhotoTraceCalibrationKitKind;
  readonly barLengthMm: number;
  readonly markerSizeMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly onBarLengthChange: (v: number) => void;
  readonly onMarkerSizeChange: (v: number) => void;
  readonly onWidthChange: (v: number) => void;
  readonly onHeightChange: (v: number) => void;
}): ReactElement {
  if (kind === 'scale-bar') {
    return (
      <div className="ptr-grid2">
        <KitNumField
          label="Caliper length (mm)"
          testId="photo-trace-kit-bar-mm"
          min={30}
          step={0.1}
          value={barLengthMm}
          onChange={onBarLengthChange}
        />
        <KitNumField
          label="Tag size (mm)"
          min={12}
          step={1}
          value={markerSizeMm}
          onChange={onMarkerSizeChange}
        />
      </div>
    );
  }
  return (
    <div className="ptr-grid2">
      <KitNumField
        label="Span W (mm)"
        testId="photo-trace-kit-w-mm"
        min={60}
        step={1}
        value={widthMm}
        onChange={onWidthChange}
      />
      <KitNumField
        label="Span H (mm)"
        testId="photo-trace-kit-h-mm"
        min={60}
        step={1}
        value={heightMm}
        onChange={onHeightChange}
      />
    </div>
  );
}

function KitFormActions({
  onSubmit,
  onCancel,
}: {
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <div className="ptr-row">
      <button
        type="button"
        className="ptr-btn ptr-btn--primary"
        data-testid="photo-trace-kit-save-btn"
        onClick={onSubmit}
      >
        Save kit
      </button>
      <button type="button" className="ptr-btn" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

function NewKitForm({
  onSave,
  onCancel,
}: {
  readonly onSave: (draft: CalibrationKitDraft) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const [name, setName] = useState('Custom Caliper Bar');
  const [kind, setKind] = useState<PhotoTraceCalibrationKitKind>('scale-bar');
  const [barLengthMm, setBarLengthMm] = useState(150);
  const [widthMm, setWidthMm] = useState(240);
  const [heightMm, setHeightMm] = useState(180);
  const [markerSizeMm, setMarkerSizeMm] = useState(30);
  const submit = () => {
    onSave({ name, kind, barLengthMm, widthMm, heightMm, markerSizeMm, gridCols: 3, gridRows: 2 });
    onCancel();
  };

  return (
    <div className="ptr-kit-form" data-testid="photo-trace-kit-form">
      <label className="ptr-field">
        <span>Kit name</span>
        <input
          className="ptr-input"
          data-testid="photo-trace-kit-name-input"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
      </label>
      <label className="ptr-field">
        <span>Profile type</span>
        <select
          className="ptr-select"
          data-testid="photo-trace-kit-kind-select"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as PhotoTraceCalibrationKitKind);
          }}
        >
          <option value="scale-bar">3D-Printed Caliper Scale Bar</option>
          <option value="corner-tiles">4× Corner Fiducial Tiles</option>
          <option value="multi-shot-grid">Multi-Shot Stitch Mat (3×2 tags)</option>
        </select>
      </label>
      <KitDimensionInputs
        kind={kind}
        barLengthMm={barLengthMm}
        markerSizeMm={markerSizeMm}
        widthMm={widthMm}
        heightMm={heightMm}
        onBarLengthChange={setBarLengthMm}
        onMarkerSizeChange={setMarkerSizeMm}
        onWidthChange={setWidthMm}
        onHeightChange={setHeightMm}
      />
      <KitFormActions onSubmit={submit} onCancel={onCancel} />
    </div>
  );
}

function KitExportRow({ phase3 }: { readonly phase3: PhotoTracePhase3Api }): ReactElement {
  return (
    <div className="ptr-row">
      <button
        type="button"
        className="ptr-btn"
        data-testid="photo-trace-kit-svg-btn"
        title="Export 1:1 mm printable SVG kit sheet"
        onClick={phase3.downloadKitSvg}
      >
        Export SVG
      </button>
      <button
        type="button"
        className="ptr-btn"
        data-testid="photo-trace-kit-stl-btn"
        title="Export watertight 3D-printable STL laid flat on Z=0"
        onClick={phase3.downloadKitStl}
      >
        Export STL
      </button>
    </div>
  );
}

/** Saved calibration kit profiles + printable SVG / 3D-printable lay-flat STL export controls. */
export function PhotoTraceKitsSection({
  phase3,
}: {
  readonly phase3: PhotoTracePhase3Api;
}): ReactElement {
  const [creating, setCreating] = useState(false);
  const kit = phase3.selectedKit;

  return (
    <div className="ptr-card" data-testid="photo-trace-kits-section">
      <div className="ptr-field__row" style={{ marginBottom: 4 }}>
        <strong>Saved calibration kits</strong>
        <span className="ptr-meta">
          {kit.kind === 'scale-bar'
            ? `${kit.barLengthMm.toFixed(1)} mm`
            : `${String(kit.widthMm)}×${String(kit.heightMm)} mm`}
        </span>
      </div>
      <label className="ptr-field">
        <span>Active kit profile</span>
        <select
          className="ptr-select"
          data-testid="photo-trace-kit-select"
          value={phase3.selectedKitId}
          onChange={(e) => {
            phase3.setSelectedKitId(e.target.value);
          }}
        >
          {phase3.kits.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className="ptr-row">
        <button
          type="button"
          className={`ptr-btn${phase3.activeKitId === kit.id ? ' ptr-btn--active' : ' ptr-btn--primary'}`}
          data-testid="photo-trace-kit-apply-btn"
          title="Load this kit dimensions and marker layout"
          onClick={phase3.applySelectedKit}
        >
          Apply
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-kit-new-btn"
          title="Create and save a custom caliper-verified kit"
          onClick={() => {
            setCreating((v) => !v);
          }}
        >
          + New
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-kit-delete-btn"
          disabled={kit.builtIn}
          title={kit.builtIn ? 'Built-in kits cannot be deleted' : 'Delete custom kit'}
          onClick={phase3.removeSelectedKit}
        >
          Delete
        </button>
      </div>
      {creating ? (
        <NewKitForm
          onSave={phase3.saveNewKit}
          onCancel={() => {
            setCreating(false);
          }}
        />
      ) : null}
      <KitExportRow phase3={phase3} />
    </div>
  );
}
