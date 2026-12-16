import { useEffect, useState, type ReactElement } from 'react';
import {
  SVG_DOCUMENT_PRESETS,
  type SvgDocumentExportSettings,
  type SvgDocumentNode,
  type SvgDocumentPresetId,
  type SvgDocumentViewBox,
} from '@3da/core';
import type { DocumentSettingsPatch } from './DocumentSettingsPanel';
import { clampDimMm, displayUnitToMm, mmToDisplayUnit } from './drawDocumentUnits';

function DocumentNameAndPresetRows(props: {
  readonly activeDoc: SvgDocumentNode;
  readonly onUpdate: (patch: DocumentSettingsPatch) => void;
}): ReactElement {
  const doc = props.activeDoc;
  const locked = doc.locked;
  const [nameDraft, setNameDraft] = useState(doc.name);
  useEffect(() => {
    setNameDraft(doc.name);
  }, [doc.id, doc.name]);

  return (
    <>
      <div className="draw-document-panel__row">
        <label className="draw-document-panel__label" htmlFor="draw-doc-name-in">
          Name
        </label>
        <input
          id="draw-doc-name-in"
          className="draw-document-panel__input"
          data-testid="draw-doc-name"
          disabled={locked}
          value={nameDraft}
          onChange={(e) => {
            setNameDraft(e.target.value);
          }}
          onBlur={() => {
            const trimmed = nameDraft.trim();
            if (trimmed && trimmed !== doc.name) props.onUpdate({ name: trimmed });
            else setNameDraft(doc.name);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const trimmed = nameDraft.trim();
              if (trimmed) props.onUpdate({ name: trimmed });
            }
          }}
        />
      </div>
      <div className="draw-document-panel__row">
        <label className="draw-document-panel__label" htmlFor="draw-doc-preset-in">
          Preset
        </label>
        <select
          id="draw-doc-preset-in"
          className="draw-document-panel__select"
          data-testid="draw-doc-preset"
          disabled={locked}
          value={doc.preset}
          onChange={(e) => {
            const nextPreset = e.target.value as SvgDocumentPresetId;
            if (nextPreset === 'custom') {
              props.onUpdate({ preset: 'custom' });
              return;
            }
            const found = SVG_DOCUMENT_PRESETS.find((p) => p.id === nextPreset);
            if (found) {
              props.onUpdate({
                preset: found.id,
                widthMm: found.widthMm,
                heightMm: found.heightMm,
                units: found.units,
              });
            }
          }}
        >
          {SVG_DOCUMENT_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="custom">Custom</option>
        </select>
      </div>
    </>
  );
}

export function DocumentSizeSection(props: {
  readonly activeDoc: SvgDocumentNode;
  readonly onUpdate: (patch: DocumentSettingsPatch) => void;
}): ReactElement {
  const doc = props.activeDoc;
  const dpi = doc.exportSettings.dpi ?? 96;
  const locked = doc.locked;
  const wVal = mmToDisplayUnit(doc.widthMm, doc.units, dpi);
  const hVal = mmToDisplayUnit(doc.heightMm, doc.units, dpi);

  return (
    <div className="draw-document-panel__section">
      <DocumentNameAndPresetRows activeDoc={doc} onUpdate={props.onUpdate} />
      <div className="draw-document-panel__grid2">
        <label className="draw-document-panel__row">
          <span>W</span>
          <input
            type="number"
            step="any"
            className="draw-document-panel__input"
            aria-label="Document width"
            data-testid="draw-doc-width"
            disabled={locked}
            value={wVal}
            onChange={(e) => {
              const mm = clampDimMm(
                displayUnitToMm(Number(e.target.value), doc.units, dpi),
                doc.widthMm,
              );
              props.onUpdate({ preset: 'custom', widthMm: mm });
            }}
          />
        </label>
        <label className="draw-document-panel__row">
          <span>H</span>
          <input
            type="number"
            step="any"
            className="draw-document-panel__input"
            aria-label="Document height"
            data-testid="draw-doc-height"
            disabled={locked}
            value={hVal}
            onChange={(e) => {
              const mm = clampDimMm(
                displayUnitToMm(Number(e.target.value), doc.units, dpi),
                doc.heightMm,
              );
              props.onUpdate({ preset: 'custom', heightMm: mm });
            }}
          />
        </label>
      </div>
      <div className="draw-document-panel__row">
        <span className="draw-document-panel__label">Units</span>
        <div className="draw-document-panel__seg">
          {(['mm', 'in', 'px'] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              className={`draw-document-panel__chip${doc.units === unit ? ' is-active' : ''}`}
              data-testid={`draw-doc-unit-${unit}`}
              disabled={locked}
              onClick={() => {
                props.onUpdate({ units: unit });
              }}
            >
              {unit}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ViewBoxField(props: {
  readonly label: string;
  readonly testId: string;
  readonly disabled: boolean;
  readonly value: number;
  readonly onCommit: (value: number) => void;
}): ReactElement {
  return (
    <label className="draw-document-panel__row">
      <span>{props.label}</span>
      <input
        type="number"
        step="any"
        className="draw-document-panel__input"
        data-testid={props.testId}
        disabled={props.disabled}
        value={props.value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) props.onCommit(v);
        }}
      />
    </label>
  );
}

export function DocumentViewBoxSection(props: {
  readonly activeDoc: SvgDocumentNode;
  readonly onUpdate: (patch: DocumentSettingsPatch) => void;
}): ReactElement {
  const doc = props.activeDoc;
  const vb = doc.viewBox;
  const locked = doc.locked;
  const patchVb = (next: Partial<SvgDocumentViewBox>) => {
    props.onUpdate({ viewBox: { ...vb, ...next, autoSync: false } });
  };
  return (
    <div className="draw-document-panel__section">
      <div className="draw-document-panel__row">
        <label className="draw-document-panel__row">
          <input
            type="checkbox"
            data-testid="draw-doc-viewbox-auto"
            disabled={locked}
            checked={vb.autoSync}
            onChange={(e) => {
              const autoSync = e.target.checked;
              props.onUpdate({
                viewBox: autoSync
                  ? {
                      x: -doc.widthMm / 2,
                      y: -doc.heightMm / 2,
                      width: doc.widthMm,
                      height: doc.heightMm,
                      autoSync: true,
                    }
                  : { ...vb, autoSync: false },
              });
            }}
          />
          <span>Auto viewBox</span>
        </label>
      </div>
      <div className="draw-document-panel__grid2">
        <ViewBoxField
          label="X"
          testId="draw-doc-vb-x"
          disabled={locked || vb.autoSync}
          value={vb.x}
          onCommit={(x) => {
            patchVb({ x });
          }}
        />
        <ViewBoxField
          label="Y"
          testId="draw-doc-vb-y"
          disabled={locked || vb.autoSync}
          value={vb.y}
          onCommit={(y) => {
            patchVb({ y });
          }}
        />
        <ViewBoxField
          label="W"
          testId="draw-doc-vb-w"
          disabled={locked || vb.autoSync}
          value={vb.width}
          onCommit={(width) => {
            if (width >= 1) patchVb({ width });
          }}
        />
        <ViewBoxField
          label="H"
          testId="draw-doc-vb-h"
          disabled={locked || vb.autoSync}
          value={vb.height}
          onCommit={(height) => {
            if (height >= 1) patchVb({ height });
          }}
        />
      </div>
    </div>
  );
}

function DocumentBackgroundSection(props: {
  readonly activeDoc: SvgDocumentNode;
  readonly onUpdate: (patch: DocumentSettingsPatch) => void;
}): ReactElement {
  const doc = props.activeDoc;
  const bg = doc.background;
  const locked = doc.locked;
  return (
    <div className="draw-document-panel__section">
      <div className="draw-document-panel__row">
        <span className="draw-document-panel__label">Background</span>
        <div className="draw-document-panel__seg">
          {(
            [
              ['white', 'White'],
              ['grid', 'Grid'],
              ['transparent', 'Clear'],
              ['color', 'Color'],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              className={`draw-document-panel__chip${bg.kind === kind ? ' is-active' : ''}`}
              data-testid={`draw-doc-bg-${kind}`}
              disabled={locked}
              onClick={() => {
                props.onUpdate({
                  background:
                    kind === 'color'
                      ? { kind: 'color', colorHex: bg.colorHex ?? '#1e293b' }
                      : { kind },
                });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {bg.kind === 'color' ? (
        <div className="draw-document-panel__row">
          <label className="draw-document-panel__label" htmlFor="draw-doc-bg-hex-in">
            Hex
          </label>
          <input
            id="draw-doc-bg-hex-in"
            className="draw-document-panel__input"
            data-testid="draw-doc-bg-hex"
            disabled={locked}
            value={bg.colorHex ?? '#1e293b'}
            onChange={(e) => {
              const raw = e.target.value.trim();
              if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
                props.onUpdate({ background: { kind: 'color', colorHex: raw } });
              }
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function ExportNumericInputs(props: {
  readonly exp: SvgDocumentExportSettings;
  readonly locked: boolean;
  readonly onPatch: (patch: Partial<SvgDocumentExportSettings>) => void;
}): ReactElement {
  return (
    <>
      <label className="draw-document-panel__row">
        <span>Stroke</span>
        <input
          type="number"
          step="0.05"
          className="draw-document-panel__input"
          data-testid="draw-doc-export-stroke"
          disabled={props.locked}
          value={props.exp.strokeWidthMm ?? 0.25}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) props.onPatch({ strokeWidthMm: v });
          }}
        />
      </label>
      <label className="draw-document-panel__row">
        <span>Pad</span>
        <input
          type="number"
          step="0.5"
          className="draw-document-panel__input"
          data-testid="draw-doc-export-pad"
          disabled={props.locked}
          value={props.exp.paddingMm ?? 2}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0) props.onPatch({ paddingMm: v });
          }}
        />
      </label>
      <label className="draw-document-panel__row">
        <span>DPI</span>
        <input
          type="number"
          step="1"
          className="draw-document-panel__input"
          data-testid="draw-doc-export-dpi"
          disabled={props.locked}
          value={props.exp.dpi ?? 96}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 1) props.onPatch({ dpi: v });
          }}
        />
      </label>
    </>
  );
}

function ExportSelectInputs(props: {
  readonly exp: SvgDocumentExportSettings;
  readonly locked: boolean;
  readonly onPatch: (patch: Partial<SvgDocumentExportSettings>) => void;
}): ReactElement {
  return (
    <>
      <label className="draw-document-panel__row">
        <span>Curves</span>
        <select
          className="draw-document-panel__select"
          data-testid="draw-doc-export-curves"
          disabled={props.locked}
          value={props.exp.curves ?? 'auto'}
          onChange={(e) => {
            props.onPatch({ curves: e.target.value as SvgDocumentExportSettings['curves'] });
          }}
        >
          <option value="auto">Native</option>
          <option value="exact">Exact</option>
          <option value="polyline">Polylines</option>
        </select>
      </label>
      <label className="draw-document-panel__row">
        <span>Constr.</span>
        <select
          className="draw-document-panel__select"
          data-testid="draw-doc-export-construction"
          disabled={props.locked}
          value={props.exp.construction ?? 'omit'}
          onChange={(e) => {
            props.onPatch({
              construction: e.target.value as SvgDocumentExportSettings['construction'],
            });
          }}
        >
          <option value="omit">Omit</option>
          <option value="dashed">Dashed</option>
          <option value="layer">Own layer</option>
        </select>
      </label>
      <label className="draw-document-panel__row">
        <span>Layers</span>
        <select
          className="draw-document-panel__select"
          data-testid="draw-doc-export-layers"
          disabled={props.locked}
          value={props.exp.layers ?? 'per-sketch'}
          onChange={(e) => {
            props.onPatch({ layers: e.target.value as SvgDocumentExportSettings['layers'] });
          }}
        >
          <option value="per-sketch">Per sketch</option>
          <option value="flat">Flat</option>
        </select>
      </label>
    </>
  );
}

export function DocumentAppearanceAndExportSection(props: {
  readonly activeDoc: SvgDocumentNode;
  readonly onUpdate: (patch: DocumentSettingsPatch) => void;
}): ReactElement {
  const exp = props.activeDoc.exportSettings;
  const locked = props.activeDoc.locked;
  const onPatch = (patch: Partial<SvgDocumentExportSettings>) => {
    props.onUpdate({ exportSettings: { ...exp, ...patch } });
  };
  return (
    <>
      <DocumentBackgroundSection activeDoc={props.activeDoc} onUpdate={props.onUpdate} />
      <div className="draw-document-panel__section">
        <div className="draw-document-panel__grid2">
          <ExportNumericInputs exp={exp} locked={locked} onPatch={onPatch} />
          <ExportSelectInputs exp={exp} locked={locked} onPatch={onPatch} />
        </div>
      </div>
    </>
  );
}
