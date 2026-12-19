import { useState, type ReactElement } from 'react';
import {
  CNC_TOOLS,
  MAX_CNC_DEPTH_MM,
  MIN_CNC_DEPTH_MM,
  camToolToCncToolSpec,
  formatCncToolKindLabel,
  resolveCncLayerTool,
  type CamTool,
  type CncLayerOperation,
  type CncOperation,
  type CncToolSpec,
  type CncToolSpecKind,
  type SketchLayer,
} from '@3da/core';
import { parseMachineNumber } from './sketchPaths';

const CNC_EDIT_TOOL_KINDS: readonly { readonly value: CncToolSpecKind; readonly label: string }[] =
  [
    { value: 'flat', label: 'Flat End' },
    { value: 'ball', label: 'Ball Nose' },
    { value: 'bull', label: 'Bull Nose' },
    { value: 'tapered', label: 'Tapered Ball' },
    { value: 'vbit', label: 'V-Bit' },
    { value: 'engrave', label: 'Engrave' },
    { value: 'drill', label: 'Drill' },
    { value: 'chamfer', label: 'Chamfer' },
    { value: 'thread', label: 'Thread Mill' },
  ];

function normalizeEditableKind(kind: CncToolSpecKind): CncToolSpecKind {
  if (kind === 'flat-end-mill') return 'flat';
  if (kind === 'v-bit') return 'vbit';
  return kind;
}

function needsAngleField(kind: CncToolSpecKind): boolean {
  return (
    kind === 'vbit' ||
    kind === 'v-bit' ||
    kind === 'tapered' ||
    kind === 'engrave' ||
    kind === 'chamfer' ||
    kind === 'drill'
  );
}

function needsTipDiaField(kind: CncToolSpecKind): boolean {
  return kind === 'vbit' || kind === 'v-bit' || kind === 'tapered' || kind === 'engrave';
}

function defaultAngleForKind(kind: CncToolSpecKind, current?: number): number | undefined {
  if (kind === 'tapered') return current ?? 5.4;
  if (kind === 'vbit' || kind === 'engrave') return current ?? 60;
  if (kind === 'drill') return current ?? 118;
  if (kind === 'chamfer') return current ?? 90;
  return current;
}

function defaultTipForKind(kind: CncToolSpecKind, current?: number): number | undefined {
  if (kind === 'tapered') return current ?? 0.5;
  if (kind === 'vbit' || kind === 'engrave') return current ?? 0.1;
  return current;
}

function buildUpdatedSpec(base: CncToolSpec, patch: Partial<CncToolSpec>): CncToolSpec {
  const next: CncToolSpec = { ...base, ...patch };
  const kindLabel = formatCncToolKindLabel(next.kind);
  const isAngleMain =
    (next.kind === 'vbit' || next.kind === 'v-bit' || next.kind === 'tapered') &&
    next.angleDeg !== undefined;
  const sizeText = isAngleMain
    ? `${kindLabel} ${String(next.angleDeg)}°`
    : `${kindLabel} ${String(next.diameterMm)} mm`;
  const shortLabel = `T${String(next.number)} · ${sizeText}`;
  return { ...next, shortLabel, label: shortLabel };
}

function CncInlineNumberField(props: {
  readonly label: string;
  readonly ariaLabel: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly onValue: (val: number) => void;
}): ReactElement {
  return (
    <label className="machine-dlg__tool-edit-field">
      <span>{props.label}</span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        step={props.step}
        aria-label={props.ariaLabel}
        data-testid={props.testId}
        className="machine-dlg__num"
        value={props.value}
        onChange={(e) => {
          props.onValue(parseMachineNumber(e.target.value, props.value, props.min, props.max));
        }}
      />
    </label>
  );
}

function CncInlineToolEditor(props: {
  readonly layer: SketchLayer;
  readonly spec: CncToolSpec;
  readonly onUpdateSpec: (next: CncToolSpec) => void;
}): ReactElement {
  const { layer, spec, onUpdateSpec } = props;
  const normKind = normalizeEditableKind(spec.kind);
  return (
    <div className="machine-dlg__tool-edit" data-testid={`machine-cnc-tool-editor-${layer.id}`}>
      <label className="machine-dlg__tool-edit-field">
        <span>Type</span>
        <select
          aria-label={`${layer.name} tool type`}
          data-testid={`machine-cnc-tool-kind-${layer.id}`}
          className="machine-dlg__select"
          value={normKind}
          onChange={(e) => {
            const kind = e.target.value as CncToolSpecKind;
            onUpdateSpec(
              buildUpdatedSpec(spec, {
                kind,
                angleDeg: defaultAngleForKind(kind, spec.angleDeg),
                tipDiameterMm: defaultTipForKind(kind, spec.tipDiameterMm),
              }),
            );
          }}
        >
          {CNC_EDIT_TOOL_KINDS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
      <CncInlineNumberField
        label="Diameter mm"
        ariaLabel={`${layer.name} tool diameter mm`}
        testId={`machine-cnc-tool-dia-${layer.id}`}
        value={spec.diameterMm}
        min={0}
        max={100}
        step={0.1}
        onValue={(diameterMm) => {
          onUpdateSpec(buildUpdatedSpec(spec, { diameterMm }));
        }}
      />
      {needsAngleField(normKind) ? (
        <CncInlineNumberField
          label="V / Taper°"
          ariaLabel={`${layer.name} tool angle deg`}
          testId={`machine-cnc-tool-angle-${layer.id}`}
          value={spec.angleDeg ?? 60}
          min={0.5}
          max={179}
          step={0.5}
          onValue={(angleDeg) => {
            onUpdateSpec(buildUpdatedSpec(spec, { angleDeg }));
          }}
        />
      ) : null}
      {needsTipDiaField(normKind) ? (
        <CncInlineNumberField
          label="Tip Ø mm"
          ariaLabel={`${layer.name} tool tip diameter mm`}
          testId={`machine-cnc-tool-tip-${layer.id}`}
          value={spec.tipDiameterMm ?? 0}
          min={0}
          max={50}
          step={0.05}
          onValue={(tipDiameterMm) => {
            onUpdateSpec(buildUpdatedSpec(spec, { tipDiameterMm }));
          }}
        />
      ) : null}
    </div>
  );
}

function CncToolOptions(props: {
  readonly layerOp: CncLayerOperation;
  readonly resolvedSpec: CncToolSpec;
  readonly libraryTools: readonly CamTool[];
  readonly communityTools: readonly CamTool[];
  readonly camTools?: readonly CamTool[] | undefined;
}): ReactElement {
  const { layerOp, resolvedSpec, libraryTools, communityTools, camTools } = props;
  const renderCamOption = (tool: CamTool): ReactElement => {
    const spec =
      layerOp.tool === tool.id && layerOp.toolSpec ? layerOp.toolSpec : camToolToCncToolSpec(tool);
    return (
      <option key={tool.id} value={tool.id}>
        {spec.shortLabel}
      </option>
    );
  };
  const missingCurrent =
    !CNC_TOOLS.some((t) => t.id === layerOp.tool) &&
    !(camTools ?? []).some((t) => t.id === layerOp.tool);
  return (
    <>
      <optgroup label="Standard CNC">
        {CNC_TOOLS.map((tool) => (
          <option key={tool.id} value={tool.id}>
            {layerOp.tool === tool.id && layerOp.toolSpec
              ? layerOp.toolSpec.shortLabel
              : tool.shortLabel}
          </option>
        ))}
      </optgroup>
      {libraryTools.length > 0 ? (
        <optgroup label="CAM Tool Library">{libraryTools.map(renderCamOption)}</optgroup>
      ) : null}
      {communityTools.length > 0 ? (
        <optgroup label="Carvera Community">{communityTools.map(renderCamOption)}</optgroup>
      ) : null}
      {missingCurrent ? <option value={layerOp.tool}>{resolvedSpec.shortLabel}</option> : null}
    </>
  );
}

function CncToolCell(props: {
  readonly layer: SketchLayer;
  readonly layerOp: CncLayerOperation;
  readonly resolvedSpec: CncToolSpec;
  readonly camTools?: readonly CamTool[] | undefined;
  readonly editing: boolean;
  readonly onToggleEdit: () => void;
  readonly onSelectTool: (toolId: string) => void;
}): ReactElement {
  const { layer, layerOp, resolvedSpec, camTools, editing } = props;
  const isOff = layerOp.operation === 'off';
  const libraryTools = (camTools ?? []).filter((t) => t.group !== 'Carvera Community');
  const communityTools = (camTools ?? []).filter((t) => t.group === 'Carvera Community');
  return (
    <div className="machine-dlg__tool-cell">
      <select
        disabled={isOff}
        aria-label={`${layer.name} tool`}
        data-testid={`machine-cnc-tool-${layer.id}`}
        className="machine-dlg__select"
        value={layerOp.tool}
        onChange={(e) => {
          props.onSelectTool(e.target.value);
        }}
      >
        <CncToolOptions
          layerOp={layerOp}
          resolvedSpec={resolvedSpec}
          libraryTools={libraryTools}
          communityTools={communityTools}
          camTools={camTools}
        />
      </select>
      <button
        type="button"
        disabled={isOff}
        aria-expanded={editing}
        aria-label={`Edit ${layer.name} tool`}
        data-testid={`machine-cnc-edit-tool-${layer.id}`}
        className={`machine-dlg__edit-btn${editing ? ' machine-dlg__edit-btn--on' : ''}`}
        onClick={props.onToggleEdit}
      >
        Edit
      </button>
    </div>
  );
}

function CncOpAndDepthCells(props: {
  readonly layer: SketchLayer;
  readonly layerOp: CncLayerOperation;
  readonly isOff: boolean;
  readonly onPatch: (patch: Partial<CncLayerOperation>) => void;
}): ReactElement {
  const { layer, layerOp, isOff, onPatch } = props;
  return (
    <>
      <select
        aria-label={`${layer.name} operation`}
        data-testid={`machine-cnc-op-${layer.id}`}
        className="machine-dlg__select"
        value={layerOp.operation}
        onChange={(e) => {
          onPatch({ operation: e.target.value as CncOperation });
        }}
      >
        <option value="off">Off</option>
        <option value="profile-outside">Profile outside</option>
        <option value="profile-inside">Profile inside</option>
        <option value="pocket">Pocket</option>
        <option value="engrave">Engrave</option>
      </select>
      <input
        type="number"
        min={MIN_CNC_DEPTH_MM}
        max={MAX_CNC_DEPTH_MM}
        step={0.1}
        disabled={isOff}
        aria-label={`${layer.name} depth mm`}
        data-testid={`machine-cnc-depth-${layer.id}`}
        className="machine-dlg__num"
        value={layerOp.depthMm}
        onChange={(e) => {
          onPatch({
            depthMm: parseMachineNumber(
              e.target.value,
              layerOp.depthMm,
              MIN_CNC_DEPTH_MM,
              MAX_CNC_DEPTH_MM,
            ),
          });
        }}
      />
    </>
  );
}

/** Per-layer CNC router row with library/community picker and inline tool geometry editing. */
export function ExportMachineCncToolRow(props: {
  readonly layer: SketchLayer;
  readonly layerOp: CncLayerOperation;
  readonly camTools?: readonly CamTool[] | undefined;
  readonly onPatch: (patch: Partial<CncLayerOperation>) => void;
}): ReactElement {
  const { layer, layerOp, camTools, onPatch } = props;
  const [editing, setEditing] = useState(false);
  const isOff = layerOp.operation === 'off';
  const resolvedSpec = resolveCncLayerTool(layerOp, camTools);
  const handleSelectTool = (toolId: string): void => {
    const builtIn = CNC_TOOLS.find((t) => t.id === toolId);
    if (builtIn) {
      onPatch({ tool: builtIn.id, toolSpec: undefined });
      return;
    }
    const camTool = camTools?.find((t) => t.id === toolId);
    onPatch(
      camTool ? { tool: camTool.id, toolSpec: camToolToCncToolSpec(camTool) } : { tool: toolId },
    );
  };
  return (
    <div className="machine-dlg__layer-wrap" data-testid={`machine-cnc-layer-row-${layer.id}`}>
      <div className="machine-dlg__layer">
        <span className="machine-dlg__layer-label">
          <span className="machine-dlg__swatch" style={{ background: layer.color }} />
          <span>{layer.name}</span>
        </span>
        <div className="machine-dlg__layer-fields machine-dlg__layer-fields--cnc">
          <CncOpAndDepthCells layer={layer} layerOp={layerOp} isOff={isOff} onPatch={onPatch} />
          <CncToolCell
            layer={layer}
            layerOp={layerOp}
            resolvedSpec={resolvedSpec}
            camTools={camTools}
            editing={editing}
            onToggleEdit={() => {
              setEditing((v) => !v);
            }}
            onSelectTool={handleSelectTool}
          />
        </div>
      </div>
      {editing && !isOff ? (
        <CncInlineToolEditor
          layer={layer}
          spec={resolvedSpec}
          onUpdateSpec={(nextSpec) => {
            onPatch({ toolSpec: nextSpec });
          }}
        />
      ) : null}
    </div>
  );
}
