import type { ReactElement } from 'react';
import type { RenderLightingPresetId } from '@3da/core';
import { RENDER_LIGHTING_PRESETS, type RenderModePrefs } from './renderModePresets';

export type RenderLightingPanelProps = {
  readonly prefs: RenderModePrefs;
  readonly previousModeLabel: string;
  readonly onReturn: () => void;
  readonly onSelectPreset: (id: RenderLightingPresetId) => void;
  readonly onResetPreset: () => void;
  readonly onUpdatePrefs: (patch: Partial<RenderModePrefs>) => void;
};

function RenderSliderRow(props: {
  readonly label: string;
  readonly valueText: string;
  readonly valueTestId?: string;
  readonly inputTestId: string;
  readonly ariaLabel: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly onChange: (val: number) => void;
}): ReactElement {
  return (
    <label className="render-slider-row">
      <span className="render-slider-row__head">
        <span>{props.label}</span>
        <output data-testid={props.valueTestId}>{props.valueText}</output>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        data-testid={props.inputTestId}
        aria-label={props.ariaLabel}
        onChange={(e) => {
          props.onChange(Number(e.target.value));
        }}
      />
    </label>
  );
}

function RenderLightingControls(props: {
  readonly prefs: RenderModePrefs;
  readonly onUpdatePrefs: (patch: Partial<RenderModePrefs>) => void;
}): ReactElement {
  const { prefs, onUpdatePrefs } = props;
  return (
    <>
      <RenderSliderRow
        label="Key Azimuth"
        valueText={`${String(Math.round(prefs.keyAzimuthDeg))}°`}
        valueTestId="render-azimuth-val"
        inputTestId="render-azimuth-slider"
        ariaLabel="Key light azimuth degrees"
        min={0}
        max={360}
        step={1}
        value={prefs.keyAzimuthDeg}
        onChange={(keyAzimuthDeg) => {
          onUpdatePrefs({ keyAzimuthDeg });
        }}
      />
      <RenderSliderRow
        label="Key Elevation"
        valueText={`${String(Math.round(prefs.keyElevationDeg))}°`}
        valueTestId="render-elevation-val"
        inputTestId="render-elevation-slider"
        ariaLabel="Key light elevation degrees"
        min={5}
        max={85}
        step={1}
        value={prefs.keyElevationDeg}
        onChange={(keyElevationDeg) => {
          onUpdatePrefs({ keyElevationDeg });
        }}
      />
      <RenderSliderRow
        label="Key Intensity"
        valueText={prefs.keyIntensity.toFixed(2)}
        inputTestId="render-intensity-slider"
        ariaLabel="Key light intensity"
        min={0.4}
        max={3.5}
        step={0.05}
        value={prefs.keyIntensity}
        onChange={(keyIntensity) => {
          onUpdatePrefs({ keyIntensity });
        }}
      />
      <RenderSliderRow
        label="Ambient / Fill"
        valueText={`${String(Math.round(prefs.ambientFill * 100))}%`}
        valueTestId="render-fill-val"
        inputTestId="render-fill-slider"
        ariaLabel="Ambient and fill strength percent"
        min={0}
        max={100}
        step={1}
        value={Math.round(prefs.ambientFill * 100)}
        onChange={(v) => {
          onUpdatePrefs({ ambientFill: v / 100 });
        }}
      />
    </>
  );
}

function RenderLightingToggles(props: {
  readonly prefs: RenderModePrefs;
  readonly onUpdatePrefs: (patch: Partial<RenderModePrefs>) => void;
}): ReactElement {
  const { prefs, onUpdatePrefs } = props;
  return (
    <>
      <label className="render-check">
        <input
          type="checkbox"
          checked={prefs.softShadows}
          data-testid="render-shadows-toggle"
          onChange={(e) => {
            onUpdatePrefs({ softShadows: e.target.checked });
          }}
        />
        <span>Soft shadows</span>
      </label>
      <label className="render-check">
        <input
          type="checkbox"
          checked={prefs.creviceAo}
          data-testid="render-ao-toggle"
          onChange={(e) => {
            onUpdatePrefs({ creviceAo: e.target.checked });
          }}
        />
        <span>Ambient occlusion / crevices</span>
      </label>
      {prefs.creviceAo ? (
        <RenderSliderRow
          label="Crevice AO"
          valueText={`${String(Math.round(prefs.creviceStrength * 100))}%`}
          inputTestId="render-ao-slider"
          ariaLabel="Crevice ambient occlusion strength percent"
          min={0}
          max={100}
          step={1}
          value={Math.round(prefs.creviceStrength * 100)}
          onChange={(v) => {
            onUpdatePrefs({ creviceStrength: v / 100 });
          }}
        />
      ) : null}
    </>
  );
}

export function RenderLightingPanel(p: RenderLightingPanelProps): ReactElement {
  return (
    <section
      className="render-card"
      data-testid="render-lighting-panel"
      aria-label="Studio Lighting"
    >
      <header className="render-card__head">
        <span className="render-card__title">Studio Lighting</span>
        <button
          type="button"
          className="render-btn render-btn--sm"
          data-testid="render-panel-return-btn"
          title={`Return to ${p.previousModeLabel}`}
          onClick={p.onReturn}
        >
          ← {p.previousModeLabel}
        </button>
      </header>
      <div className="render-field">
        <span className="render-label">Preset</span>
        <div className="render-pill-grid">
          {RENDER_LIGHTING_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`render-pill${p.prefs.presetId === preset.id ? ' render-pill--active' : ''}`}
              data-testid={`render-preset-${preset.id}`}
              aria-pressed={p.prefs.presetId === preset.id}
              onClick={() => {
                p.onSelectPreset(preset.id);
              }}
            >
              {preset.shortLabel}
            </button>
          ))}
        </div>
      </div>
      <RenderLightingControls prefs={p.prefs} onUpdatePrefs={p.onUpdatePrefs} />
      <RenderLightingToggles prefs={p.prefs} onUpdatePrefs={p.onUpdatePrefs} />
      <p className="render-hint">
        Non-destructive preview vs default 59° overhead light. Geometry and toolpaths stay
        untouched.
      </p>
      <div className="render-actions">
        <button
          type="button"
          className="render-btn"
          data-testid="render-reset-preset-btn"
          onClick={p.onResetPreset}
        >
          Reset Preset
        </button>
      </div>
    </section>
  );
}
