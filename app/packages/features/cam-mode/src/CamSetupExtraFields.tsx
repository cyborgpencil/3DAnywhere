import { useEffect, useState, type ReactElement } from 'react';
import type { CamFixturePresetId, CamPlateGridKind, CamPostFlavor, CamStockBox } from '@3da/core';
import { CAM_MATERIAL_PRESETS } from './toolLibraryPresets';
import { getStockTravelInfo, SMW_FIXTURE_PLATE_REF_TEXT } from './camSavedSetups';

export function DraftNumberInput(props: {
  readonly className: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly step: number;
  readonly ariaLabel?: string | undefined;
  readonly onChange: (n: number) => void;
}): ReactElement {
  const [draft, setDraft] = useState(String(props.value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(props.value));
  }, [focused, props.value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(String(props.value));
      return;
    }
    const v = Number(trimmed);
    if (!Number.isFinite(v)) {
      setDraft(String(props.value));
      return;
    }
    const clamped = Math.max(props.min, v);
    setDraft(String(clamped));
    props.onChange(clamped);
  };

  return (
    <input
      type="number"
      min={props.min}
      step={props.step}
      aria-label={props.ariaLabel}
      className={props.className}
      data-testid={props.testId}
      value={focused ? draft : String(props.value)}
      onFocus={() => {
        setDraft(String(props.value));
        setFocused(true);
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (next.trim() !== '') {
          const v = Number(next);
          if (Number.isFinite(v) && v >= props.min) props.onChange(v);
        }
      }}
      onBlur={() => {
        commit();
        setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}

export function CamSetupTravelInfoBanner(props: {
  readonly stockPreview: CamStockBox;
  readonly machine: CamPostFlavor;
}): ReactElement | null {
  const info = getStockTravelInfo(props.stockPreview, props.machine);
  if (!info.exceeds) return null;
  return (
    <div className="cam-info-bar" role="status" data-testid="cam-setup-travel-info">
      Info: {info.stockX.toFixed(0)} × {info.stockY.toFixed(0)} mm exceeds {info.machineName}{' '}
      {info.travelX} × {info.travelY} mm travel — not an error; stock XY stays editable.
    </div>
  );
}

export function CamSetupSmwPlateFields(props: {
  readonly fixturePreset: CamFixturePresetId;
  readonly showPlateGrid: boolean;
  readonly plateGridKind: CamPlateGridKind;
  readonly onChangeShowPlateGrid: (show: boolean) => void;
  readonly onChangePlateGridKind: (kind: CamPlateGridKind) => void;
}): ReactElement | null {
  if (props.fixturePreset !== 'smw-plate' && props.fixturePreset !== 'smw-and-vise') return null;
  return (
    <>
      <div className="cam-smw-ref" data-testid="cam-setup-smw-ref">
        {SMW_FIXTURE_PLATE_REF_TEXT}
      </div>
      <label className="cam-checkbox-row">
        <span>Show plate outline &amp; hole grid</span>
        <input
          type="checkbox"
          data-testid="cam-setup-plate-grid"
          checked={props.showPlateGrid}
          onChange={(e) => {
            props.onChangeShowPlateGrid(e.target.checked);
          }}
        />
      </label>
      <div className="dlg-row">
        <span className="dlg-row__label">Hole Grid</span>
        <select
          className="cam-sel"
          data-testid="cam-setup-plate-grid-kind"
          value={props.plateGridKind}
          disabled={!props.showPlateGrid}
          onChange={(e) => {
            props.onChangePlateGridKind(e.target.value as CamPlateGridKind);
          }}
        >
          <option value="inch-quarter-20">Inch 1/4-20 @ 0.75 in</option>
          <option value="metric-m6">Metric M6 @ 20 mm</option>
        </select>
      </div>
    </>
  );
}

export function CamSetupMetaFields(props: {
  readonly materialId: string;
  readonly clamps: string;
  readonly notes: string;
  readonly onChangeMaterial: (id: string) => void;
  readonly onChangeClamps: (text: string) => void;
  readonly onChangeNotes: (text: string) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Material</span>
        <select
          className="cam-sel"
          data-testid="cam-setup-material"
          value={props.materialId}
          onChange={(e) => {
            props.onChangeMaterial(e.target.value);
          }}
        >
          {CAM_MATERIAL_PRESETS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Clamps</span>
        <input
          type="text"
          className="cam-inp"
          style={{ width: 170 }}
          data-testid="cam-setup-clamps"
          placeholder="e.g. 2 toe clamps"
          value={props.clamps}
          onChange={(e) => {
            props.onChangeClamps(e.target.value);
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Notes</span>
        <input
          type="text"
          className="cam-inp"
          style={{ width: 170 }}
          data-testid="cam-setup-notes"
          placeholder="Setup notes"
          value={props.notes}
          onChange={(e) => {
            props.onChangeNotes(e.target.value);
          }}
        />
      </div>
    </>
  );
}
