import { useRef, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { DialogSegmentedRow, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import type { CamMeshIntakeAnalysis } from './cam3dRelief';
import type { CamToolpathResult } from './dropCutter';
import './camMode.css';

const ROUGHING_KINDS_V1 = [
  { value: 'pocket-roughing', label: '3D Pocket', testId: 'cam-rough-pocket' },
  { value: 'contour-3d', label: '3D Contour', testId: 'cam-rough-contour' },
] as const;

const ROUGHING_KINDS_V2 = [
  ...ROUGHING_KINDS_V1,
  { value: '3d-relief', label: '3D Relief', testId: 'cam-rough-relief' },
] as const;

export type RoughingDraft = {
  readonly kind: 'pocket-roughing' | 'contour-3d' | '3d-relief';
  readonly toolId: string;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly climb: boolean;
  readonly rampLeadIn: boolean;
  readonly roughingStrategy?: 'raster' | 'z-level' | undefined;
  readonly reliefMaxDepthMm?: number | undefined;
};

function RoughNumRow(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly step: number;
  readonly onChange: (n: number) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <span className="dlg-row__label">{props.label}</span>
      <input
        type="number"
        min={props.min}
        step={props.step}
        className="cam-inp"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= props.min) props.onChange(v);
        }}
      />
    </div>
  );
}

function RoughV2Options(props: {
  readonly draft: RoughingDraft;
  readonly meshIntake?: CamMeshIntakeAnalysis | null | undefined;
  readonly onChange: (patch: Partial<RoughingDraft>) => void;
}): ReactElement {
  const { draft, meshIntake, onChange } = props;
  return (
    <>
      {draft.kind === 'pocket-roughing' ? (
        <div className="dlg-row">
          <span className="dlg-row__label">Clear Mode</span>
          <select
            className="cam-sel"
            data-testid="cam-rough-strategy"
            value={draft.roughingStrategy ?? 'z-level'}
            onChange={(e) => {
              onChange({ roughingStrategy: e.target.value as 'raster' | 'z-level' });
            }}
          >
            <option value="z-level">Z-Level Islands</option>
            <option value="raster">Raster Pocket</option>
          </select>
        </div>
      ) : null}
      {draft.kind === '3d-relief' ? (
        <RoughNumRow
          label="Max depth mm"
          testId="cam-rough-max-depth"
          value={draft.reliefMaxDepthMm ?? 12}
          min={0.5}
          step={1}
          onChange={(v) => {
            onChange({ reliefMaxDepthMm: v });
          }}
        />
      ) : null}
      {meshIntake && meshIntake.triangleCount > 0 ? (
        <div
          className={meshIntake.warning ? 'cam-warn-bar' : 'cam-summary'}
          data-testid="cam-rough-mesh-intake"
        >
          Mesh: {meshIntake.triangleCount} tris
          {meshIntake.warning ? ` · ${meshIntake.warning}` : ' (OK)'}
        </div>
      ) : null}
    </>
  );
}

function RoughFields(props: {
  readonly draft: RoughingDraft;
  readonly tools: readonly CamTool[];
  readonly camV2Enabled: boolean;
  readonly meshIntake?: CamMeshIntakeAnalysis | null | undefined;
  readonly onChange: (patch: Partial<RoughingDraft>) => void;
}): ReactElement {
  return (
    <>
      <DialogSegmentedRow
        label="Strategy"
        options={props.camV2Enabled ? ROUGHING_KINDS_V2 : ROUGHING_KINDS_V1}
        selectedValue={props.draft.kind}
        onSelect={(kind) => {
          props.onChange({ kind: kind as RoughingDraft['kind'] });
        }}
      />
      <div className="dlg-row">
        <span className="dlg-row__label">Cutter</span>
        <select
          className="cam-sel"
          data-testid="cam-rough-tool"
          value={props.draft.toolId}
          onChange={(e) => {
            props.onChange({ toolId: e.target.value });
          }}
        >
          {props.tools.map((t) => (
            <option key={t.id} value={t.id}>
              T{t.toolNumber} {t.name}
            </option>
          ))}
        </select>
      </div>
      <RoughNumRow
        label="Stepover mm"
        testId="cam-rough-stepover"
        value={props.draft.stepoverMm}
        min={0.15}
        step={0.1}
        onChange={(v) => {
          props.onChange({ stepoverMm: v });
        }}
      />
      <RoughNumRow
        label="Stepdown mm"
        testId="cam-rough-stepdown"
        value={props.draft.stepdownMm}
        min={0.3}
        step={0.5}
        onChange={(v) => {
          props.onChange({ stepdownMm: v });
        }}
      />
      <RoughNumRow
        label="Stock leave mm"
        testId="cam-rough-stock-leave"
        value={props.draft.stockToLeaveMm}
        min={0}
        step={0.1}
        onChange={(v) => {
          props.onChange({ stockToLeaveMm: v });
        }}
      />
      {props.camV2Enabled ? (
        <RoughV2Options
          draft={props.draft}
          meshIntake={props.meshIntake}
          onChange={props.onChange}
        />
      ) : null}
    </>
  );
}

function RoughFooterButtons(props: {
  readonly busy: boolean;
  readonly hasNc: boolean;
  readonly onClose: () => void;
  readonly onExportNc: () => void;
  readonly onGenerate: () => void;
}): ReactElement {
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-testid="cam-rough-close"
        onPointerDown={(e) => {
          e.preventDefault();
        }}
        onClick={props.onClose}
      >
        Close
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        disabled={!props.hasNc}
        data-testid="cam-export-nc-btn"
        onPointerDown={(e) => {
          e.preventDefault();
        }}
        onClick={props.onExportNc}
      >
        Export .nc
      </button>
      <button
        type="button"
        className="dlg-btn dlg-btn--ok"
        disabled={props.busy}
        data-testid="cam-rough-generate-btn"
        onPointerDown={(e) => {
          e.preventDefault();
        }}
        onClick={props.onGenerate}
      >
        {props.busy ? 'Computing…' : 'Generate'}
      </button>
    </div>
  );
}

/** 3D Z-level Pocket Roughing, 3D Contour & 3D Relief dialog (`cam-mode-04`, `cam-v2-02`). */
export function CamRoughingPanel(props: {
  readonly draft: RoughingDraft;
  readonly tools: readonly CamTool[];
  readonly busy: boolean;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly camV2Enabled?: boolean | undefined;
  readonly meshIntake?: CamMeshIntakeAnalysis | null | undefined;
  readonly onChange: (patch: Partial<RoughingDraft>) => void;
  readonly onGenerate: () => void;
  readonly onExportNc: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="3D Pocket Roughing"
      className="dlg-card cam-card"
      data-testid="cam-roughing-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, props.busy, props.onGenerate);
      }}
    >
      <RoughFields
        draft={props.draft}
        tools={props.tools}
        camV2Enabled={Boolean(props.camV2Enabled)}
        meshIntake={props.meshIntake}
        onChange={props.onChange}
      />
      {props.result ? (
        <div className="cam-summary" data-testid="cam-rough-summary">
          {props.result.passCount} levels | {props.result.segments.length} segs |{' '}
          {props.result.cutLengthMm.toFixed(0)} mm
        </div>
      ) : null}
      {props.ncText ? (
        <pre className="cam-nc-preview" data-testid="cam-nc-preview">
          {props.ncText.split('\n').slice(0, 24).join('\n')}
        </pre>
      ) : null}
      <RoughFooterButtons
        busy={props.busy}
        hasNc={Boolean(props.ncText)}
        onClose={props.onClose}
        onExportNc={props.onExportNc}
        onGenerate={props.onGenerate}
      />
    </div>
  );
}
