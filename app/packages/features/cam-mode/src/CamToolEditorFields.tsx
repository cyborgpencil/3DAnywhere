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
  className = 'cam-inp',
): ReactElement {
  return (
    <input
      type="number"
      min={min}
      step={step}
      className={className}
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
        <span className="dlg-row__label">Name</span>
        <input
          type="text"
          className="cam-inp"
          data-testid="cam-tool-name"
          value={tool.name}
          onChange={(e) => {
            onChange({ ...tool, name: e.target.value });
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Diameter mm</span>
        {numInput('cam-tool-diameter', tool.diameterMm, 0.1, 0.1, (v) => {
          onChange({ ...tool, diameterMm: v });
        })}
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">RPM · Feed · Plunge</span>
        <div className="cam-fixed-grid">
          <label className="cam-fixed-cell">
            <span>RPM</span>
            {numInput(
              'cam-tool-rpm',
              tool.spindleRpm,
              500,
              500,
              (v) => {
                onChange({ ...tool, spindleRpm: v });
              },
              'cam-inp cam-inp--sm',
            )}
          </label>
          <label className="cam-fixed-cell">
            <span>Feed</span>
            {numInput(
              'cam-tool-feed',
              tool.feedMmMin,
              10,
              50,
              (v) => {
                onChange({ ...tool, feedMmMin: v });
              },
              'cam-inp cam-inp--sm',
            )}
          </label>
          <label className="cam-fixed-cell">
            <span>Plunge</span>
            {numInput(
              'cam-tool-plunge',
              tool.plungeMmMin,
              10,
              25,
              (v) => {
                onChange({ ...tool, plungeMmMin: v });
              },
              'cam-inp cam-inp--sm',
            )}
          </label>
        </div>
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
              const nextKind = e.target.value as CamToolKind;
              onChange({
                ...tool,
                kind: nextKind,
                taperAngleDeg:
                  nextKind === 'tapered' ? (tool.taperAngleDeg ?? 5.4) : tool.taperAngleDeg,
                tipDiameterMm:
                  nextKind === 'tapered' || nextKind === 'vbit' || nextKind === 'engrave'
                    ? (tool.tipDiameterMm ?? 0.2)
                    : tool.tipDiameterMm,
              });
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

function ToolTipCornerShankRow(props: {
  readonly tool: CamTool;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  const { tool, onChange } = props;
  return (
    <div className="cam-fixed-grid">
      <label className="cam-fixed-cell">
        <span>Tip Ø</span>
        {numInput(
          'cam-tool-tip-dia',
          tool.tipDiameterMm ?? 0,
          0,
          0.05,
          (v) => {
            onChange({ ...tool, tipDiameterMm: v });
          },
          'cam-inp cam-inp--sm',
        )}
      </label>
      <label className="cam-fixed-cell">
        <span>Corner R</span>
        {numInput(
          'cam-tool-corner-radius',
          tool.cornerRadiusMm ?? 0,
          0,
          0.05,
          (v) => {
            onChange({ ...tool, cornerRadiusMm: v });
          },
          'cam-inp cam-inp--sm',
        )}
      </label>
      <label className="cam-fixed-cell">
        <span>Shank Ø</span>
        {numInput(
          'cam-tool-shank-dia',
          tool.shankDiameterMm ?? tool.holder?.colletMm ?? 3.175,
          0.5,
          0.1,
          (v) => {
            onChange({
              ...tool,
              shankDiameterMm: v,
              holder: { ...tool.holder, type: 'collet', colletMm: v },
            });
          },
          'cam-inp cam-inp--sm',
        )}
      </label>
    </div>
  );
}

function ToolGeometryFields(props: {
  readonly tool: CamTool;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  const { tool, onChange } = props;
  const stickOut = tool.stickOutMm ?? DEFAULT_STICK_OUT_MM;
  const isTapered = tool.kind === 'tapered';
  const angleValue = isTapered ? (tool.taperAngleDeg ?? 5.4) : (tool.tipAngleDeg ?? 0);
  return (
    <>
      <div className="cam-fixed-grid">
        <label className="cam-fixed-cell">
          <span>Flute L</span>
          {numInput(
            'cam-tool-flute-len',
            tool.fluteLengthMm,
            1,
            0.5,
            (v) => {
              onChange({ ...tool, fluteLengthMm: v });
            },
            'cam-inp cam-inp--sm',
          )}
        </label>
        <label className="cam-fixed-cell">
          <span>Stick-out</span>
          {numInput(
            'cam-tool-stickout',
            stickOut,
            5,
            1,
            (v) => {
              onChange({ ...tool, stickOutMm: v });
            },
            'cam-inp cam-inp--sm',
          )}
        </label>
        <label className="cam-fixed-cell">
          <span>{isTapered ? 'Taper°' : 'Tip°'}</span>
          {numInput(
            'cam-tool-tip-angle',
            angleValue,
            0,
            0.5,
            (v) => {
              onChange(isTapered ? { ...tool, taperAngleDeg: v } : { ...tool, tipAngleDeg: v });
            },
            'cam-inp cam-inp--sm',
          )}
        </label>
      </div>
      <ToolTipCornerShankRow tool={tool} onChange={onChange} />
    </>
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
              onChange({
                ...tool,
                shankDiameterMm: c,
                holder: { ...tool.holder, type: 'collet', colletMm: c },
              });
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

/** Cutter geometry, collet, feeds/speeds preset and basic fields for `CamToolLibraryPanel`. */
export function CamToolEditorFields(props: {
  readonly tool: CamTool;
  readonly materialId: string;
  readonly onMaterialChange: (id: string) => void;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  return (
    <>
      <BasicGeometryRows tool={props.tool} onChange={props.onChange} />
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
