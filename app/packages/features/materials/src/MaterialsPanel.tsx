import { useEffect, useState, type ReactElement } from 'react';
import type { BodyStyle } from '@3da/core';
import { MATERIAL_PRESETS, bodyStyleFromPreset } from './presets';
import './materials.css';

export type MaterialsPanelProps = {
  readonly selectedCount: number;
  readonly targetLabel: string;
  readonly activeStyle: BodyStyle | null;
  readonly onAssignStyle: (style: BodyStyle) => void;
  readonly onClearStyle: () => void;
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function SwatchGrid({
  activePreset,
  disabled,
  onAssignStyle,
}: {
  readonly activePreset: BodyStyle['preset'];
  readonly disabled: boolean;
  readonly onAssignStyle: (style: BodyStyle) => void;
}): ReactElement {
  return (
    <div className="matpanel__grid">
      {MATERIAL_PRESETS.map((preset) => {
        const active = activePreset === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            disabled={disabled}
            className={`matpanel__swatch${active ? ' matpanel__swatch--on' : ''}`}
            data-testid={`mat-preset-${preset.id}`}
            title={`${preset.label} (${preset.colorHex})`}
            onClick={() => {
              onAssignStyle(bodyStyleFromPreset(preset));
            }}
          >
            <span
              className="matpanel__chip"
              style={{ backgroundColor: preset.colorHex }}
              aria-hidden="true"
            />
            <span className="matpanel__swatch-name">{preset.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function CustomColorRow({
  disabled,
  hasActiveStyle,
  displayColor,
  hexDraft,
  setHexDraft,
  commitHex,
  onClearStyle,
}: {
  readonly disabled: boolean;
  readonly hasActiveStyle: boolean;
  readonly displayColor: string;
  readonly hexDraft: string;
  readonly setHexDraft: (v: string) => void;
  readonly commitHex: (raw: string) => void;
  readonly onClearStyle: () => void;
}): ReactElement {
  return (
    <div className="matpanel__custom">
      <input
        type="color"
        className="matpanel__color-input"
        aria-label="Custom material color"
        data-testid="mat-color-picker"
        disabled={disabled}
        value={displayColor}
        onChange={(e) => {
          setHexDraft(e.target.value);
          commitHex(e.target.value);
        }}
      />
      <input
        type="text"
        className="matpanel__hex"
        aria-label="Custom hex color"
        data-testid="mat-hex-input"
        disabled={disabled}
        value={hexDraft}
        maxLength={7}
        onChange={(e) => {
          setHexDraft(e.target.value);
          if (HEX_RE.test(e.target.value.trim())) {
            commitHex(e.target.value.trim());
          }
        }}
        onBlur={() => {
          commitHex(hexDraft.trim());
        }}
      />
      <button
        type="button"
        className="matpanel__clear"
        data-testid="mat-clear"
        disabled={disabled || !hasActiveStyle}
        onClick={onClearStyle}
      >
        Reset
      </button>
    </div>
  );
}

/** Left-docked Material swatches & custom colour card for Materials mode (`spb2-14`). */
export function MaterialsPanel({
  selectedCount,
  targetLabel,
  activeStyle,
  onAssignStyle,
  onClearStyle,
}: MaterialsPanelProps): ReactElement {
  const [hexDraft, setHexDraft] = useState(activeStyle?.colorHex ?? '#C8CED4');

  useEffect(() => {
    setHexDraft(activeStyle?.colorHex ?? '#C8CED4');
  }, [activeStyle?.colorHex]);

  const disabled = selectedCount === 0;
  const displayColor = HEX_RE.test(hexDraft) ? hexDraft.toUpperCase() : '#C8CED4';

  const commitHex = (raw: string): void => {
    const clean = raw.startsWith('#') ? raw : `#${raw}`;
    if (!HEX_RE.test(clean) || disabled) return;
    onAssignStyle({
      colorHex: clean.toUpperCase(),
      roughness: activeStyle?.roughness ?? 0.45,
      metalness: activeStyle?.metalness ?? 0.05,
    });
  };

  return (
    <section className="matpanel" aria-label="Materials" data-testid="materials-panel">
      <div className="matpanel__hd">
        <span className="matpanel__title">Materials</span>
        <span className="matpanel__target" data-testid="materials-target">
          {targetLabel}
        </span>
      </div>
      <SwatchGrid
        activePreset={activeStyle?.preset}
        disabled={disabled}
        onAssignStyle={onAssignStyle}
      />
      <CustomColorRow
        disabled={disabled}
        hasActiveStyle={Boolean(activeStyle)}
        displayColor={displayColor}
        hexDraft={hexDraft}
        setHexDraft={setHexDraft}
        commitHex={commitHex}
        onClearStyle={onClearStyle}
      />
      <div className="matpanel__meta">
        <span>
          Roughness: {activeStyle ? activeStyle.roughness.toFixed(2) : '0.60'} · Metal:{' '}
          {activeStyle ? activeStyle.metalness.toFixed(2) : '0.00'}
        </span>
        <span>Outliner &amp; 3MF synced</span>
      </div>
    </section>
  );
}
