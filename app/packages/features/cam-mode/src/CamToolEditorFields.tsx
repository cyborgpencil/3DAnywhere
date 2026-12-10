import type { ReactElement } from 'react';
import type { CamTool, CamToolKind } from '@3da/core';
import {
  CAM_MATERIAL_PRESETS,
  CAM_TOOL_KINDS,
  CARVERA_AIR_COLLETS,
  DEFAULT_STICK_OUT_MM,
  calculateFeedsAndSpeeds,
} from './toolLibraryPresets';

function numInput(
  testId: string,
  value: number,
  min: number,
  step: number,
  onNum: (n: number) => void,
): ReactElement {
  return (
    <input
      type="number"
      min={min}
      step={step}
      className="cam-inp"
      data-testid={testId}
      value={value}
      onChange={(e) => {
        const v = Number(e.target.value);
        if (Number.isFinite(v) && v >= min) onNum(v);
      }}
    />
  );
}

function BasicGeometryRows(props: {
  readonly tool: CamTool;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  const { tool, onChange } = props;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Diameter mm</span>
        {numInput('cam-tool-diameter', tool.diameterMm, 0.2, 0.5, (v) => {
          onChange({ ...tool, diameterMm: v });
        })}
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Spindle RPM</span>
        {numInput('cam-tool-rpm', tool.spindleRpm, 500, 500, (v) => {
          onChange({ ...tool, spindleRpm: v });
        })}
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Feed mm/min</span>
        {numInput('cam-tool-feed', tool.feedMmMin, 10, 50, (v) => {
          onChange({ ...tool, feedMmMin: v });
        })}
      </div>
    </>
  );
}

function ToolIdentityFields(props: {
  readonly tool: CamTool;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  const { tool, onChange } = props;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">T# · Enabled</span>
        <div className="cam-inline-pair">
          <input
            type="number"
            min={1}
            step={1}
            className="cam-inp cam-inp--xs"
            data-testid="cam-tool-number"
            value={tool.toolNumber}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              if (Number.isFinite(n) && n >= 1) onChange({ ...tool, toolNumber: n });
            }}
          />
          <label className="cam-check">
            <input
              type="checkbox"
              data-testid="cam-tool-enabled"
              checked={tool.enabled !== false}
              onChange={(e) => {
                onChange({ ...tool, enabled: e.target.checked });
              }}
            />
            <span>Active</span>
          </label>
        </div>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Type · Flutes</span>
        <div className="cam-inline-pair">
          <select
            className="cam-sel cam-sel--sm"
            data-testid="cam-tool-kind"
            value={tool.kind}
            onChange={(e) => {
              onChange({ ...tool, kind: e.target.value as CamToolKind });
            }}
          >
            {CAM_TOOL_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={8}
            step={1}
            className="cam-inp cam-inp--xs"
            data-testid="cam-tool-flutes"
            value={tool.flutes}
            onChange={(e) => {
              const f = Math.round(Number(e.target.value));
              if (Number.isFinite(f) && f >= 1) onChange({ ...tool, flutes: f });
            }}
          />
        </div>
      </div>
    </>
  );
}

function ToolGeometryFields(props: {
  readonly tool: CamTool;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  const { tool, onChange } = props;
  const stickOut = tool.stickOutMm ?? DEFAULT_STICK_OUT_MM;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Flute L</span>
        <input
          type="number"
          min={1}
          step={1}
          className="cam-inp cam-inp--sm"
          data-testid="cam-tool-flute-len"
          value={tool.fluteLengthMm}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) onChange({ ...tool, fluteLengthMm: v });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Stick-out</span>
        <input
          type="number"
          min={5}
          step={1}
          className="cam-inp cam-inp--sm"
          data-testid="cam-tool-stickout"
          value={stickOut}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 5) onChange({ ...tool, stickOutMm: v });
          }}
        />
      </label>
      <label className="cam-fixed-cell">
        <span>Tip / Taper°</span>
        <input
          type="number"
          min={0}
          step={5}
          className="cam-inp cam-inp--sm"
          data-testid="cam-tool-tip-angle"
          value={tool.tipAngleDeg ?? 0}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0) onChange({ ...tool, tipAngleDeg: v });
          }}
        />
      </label>
    </div>
  );
}

function ToolHolderMaterialFields(props: {
  readonly tool: CamTool;
  readonly materialId: string;
  readonly onMaterialChange: (id: string) => void;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  const { tool, onChange } = props;
  const colletMm = tool.holder?.colletMm ?? 3.175;
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Collet</span>
        <select
          className="cam-sel"
          data-testid="cam-tool-collet"
          value={colletMm}
          onChange={(e) => {
            const c = Number(e.target.value);
            if (Number.isFinite(c) && c > 0) {
              onChange({ ...tool, holder: { ...tool.holder, type: 'collet', colletMm: c } });
            }
          }}
        >
          {CARVERA_AIR_COLLETS.map((c) => (
            <option key={c.id} value={c.colletMm}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Material feeds</span>
        <div className="cam-inline-pair">
          <select
            className="cam-sel cam-sel--sm"
            data-testid="cam-tool-material"
            value={props.materialId}
            onChange={(e) => {
              props.onMaterialChange(e.target.value);
            }}
          >
            {CAM_MATERIAL_PRESETS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-secondary cam-btn--sec cam-btn--xs"
            data-testid="cam-tool-calc-feeds"
            onClick={() => {
              const calc = calculateFeedsAndSpeeds(tool, props.materialId, 13_000);
              onChange({
                ...tool,
                spindleRpm: calc.rpm,
                feedMmMin: calc.feedXyMmMin,
                plungeMmMin: calc.plungeMmMin,
                perMaterial: { ...tool.perMaterial, [props.materialId]: calc },
              });
            }}
          >
            Preset
          </button>
        </div>
      </div>
    </>
  );
}

function ExtendedV1Fields(props: {
  readonly tool: CamTool;
  readonly materialId: string;
  readonly onMaterialChange: (id: string) => void;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  return (
    <>
      <ToolIdentityFields tool={props.tool} onChange={props.onChange} />
      <ToolGeometryFields tool={props.tool} onChange={props.onChange} />
      <ToolHolderMaterialFields
        tool={props.tool}
        materialId={props.materialId}
        onMaterialChange={props.onMaterialChange}
        onChange={props.onChange}
      />
    </>
  );
}

/** Cutter geometry, collet, feeds/speeds preset and basic fields for `CamToolLibraryPanel`. */
export function CamToolEditorFields(props: {
  readonly tool: CamTool;
  readonly v1: boolean;
  readonly materialId: string;
  readonly onMaterialChange: (id: string) => void;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  return (
    <>
      <BasicGeometryRows tool={props.tool} onChange={props.onChange} />
      {props.v1 ? (
        <ExtendedV1Fields
          tool={props.tool}
          materialId={props.materialId}
          onMaterialChange={props.onMaterialChange}
          onChange={props.onChange}
        />
      ) : null}
    </>
  );
}
