import type { ReactElement } from 'react';
import {
  resolveReliefGridDimensions,
  type DepthMapBuffer,
  type ReliefBorderStyle,
  type ReliefMeshOptions,
} from '@3da/mesh';
import { RELIEF_WOOD_MATERIALS, type ReliefWoodMaterialId } from '../meshReliefWood';

export type MeshReliefMeshSectionProps = {
  readonly depth: DepthMapBuffer | null;
  readonly options: ReliefMeshOptions;
  readonly lockAspect: boolean;
  readonly livePreview: boolean;
  readonly woodMaterial: ReliefWoodMaterialId;
  readonly generatedTriCount: number | null;
  readonly onChangeOptions: (patch: Partial<ReliefMeshOptions>) => void;
  readonly onToggleLockAspect: () => void;
  readonly onToggleLivePreview: () => void;
  readonly onChangeWoodMaterial: (id: ReliefWoodMaterialId) => void;
  readonly onGenerateMesh: () => void;
  readonly onSendToCam: () => void;
};

const BORDER_OPTIONS: readonly { readonly id: ReliefBorderStyle; readonly label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'flat', label: 'Flat' },
  { id: 'raised', label: 'Raised' },
];

function clampNum(raw: string, min: number, max: number, fallback: number, int = false): number {
  const n = int ? Number.parseInt(raw, 10) : Number.parseFloat(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, int ? Math.round(n) : n));
}

function MeshNumRow(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly int?: boolean | undefined;
  readonly onChange: (n: number) => void;
}): ReactElement {
  return (
    <div className="mesh-panel__row">
      <span>{props.label}</span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        step={props.step}
        className="mesh-panel__input"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          props.onChange(clampNum(e.target.value, props.min, props.max, props.value, props.int));
        }}
      />
    </div>
  );
}

function ReliefSizeFields(props: {
  readonly options: ReliefMeshOptions;
  readonly lockAspect: boolean;
  readonly aspectRatio: number;
  readonly onChangeOptions: (patch: Partial<ReliefMeshOptions>) => void;
  readonly onToggleLockAspect: () => void;
}): ReactElement {
  const { options, lockAspect, aspectRatio, onChangeOptions } = props;
  return (
    <>
      <MeshNumRow
        label="Size X (mm)"
        testId="mesh-relief-width"
        value={options.widthMm}
        min={10}
        max={1000}
        step={1}
        onChange={(widthMm) => {
          if (lockAspect) {
            const heightMm = Number(Math.max(10, widthMm / Math.max(0.1, aspectRatio)).toFixed(1));
            onChangeOptions({ widthMm, heightMm });
          } else onChangeOptions({ widthMm });
        }}
      />
      <MeshNumRow
        label="Size Y (mm)"
        testId="mesh-relief-height"
        value={options.heightMm}
        min={10}
        max={1000}
        step={1}
        onChange={(heightMm) => {
          if (lockAspect) {
            const widthMm = Number(Math.max(10, heightMm * Math.max(0.1, aspectRatio)).toFixed(1));
            onChangeOptions({ widthMm, heightMm });
          } else onChangeOptions({ heightMm });
        }}
      />
      <div className="mesh-panel__row">
        <span>Aspect Ratio</span>
        <button
          type="button"
          className={`mesh-panel__segbtn${lockAspect ? ' mesh-panel__segbtn--active' : ''}`}
          data-testid="mesh-relief-lock-aspect"
          aria-pressed={lockAspect}
          onClick={props.onToggleLockAspect}
        >
          {lockAspect ? 'Locked' : 'Unlocked'}
        </button>
      </div>
      <MeshNumRow
        label="Relief Depth Z (mm)"
        testId="mesh-relief-depth-z"
        value={options.reliefDepthMm}
        min={0.5}
        max={100}
        step={0.5}
        onChange={(reliefDepthMm) => {
          onChangeOptions({ reliefDepthMm });
        }}
      />
      <MeshNumRow
        label="Base Thickness (mm)"
        testId="mesh-relief-base-z"
        value={options.baseThicknessMm}
        min={1}
        max={100}
        step={0.5}
        onChange={(baseThicknessMm) => {
          onChangeOptions({ baseThicknessMm });
        }}
      />
    </>
  );
}

function ReliefGridFields(props: {
  readonly options: ReliefMeshOptions;
  readonly cols: number;
  readonly onChangeOptions: (patch: Partial<ReliefMeshOptions>) => void;
}): ReactElement {
  const { options, cols, onChangeOptions } = props;
  const applyPresetRes = (c: number): void => {
    const ratio = options.heightMm / Math.max(1, options.widthMm);
    onChangeOptions({ gridCols: c, gridRows: Math.max(12, Math.round(c * ratio)) });
  };
  return (
    <>
      <div className="mesh-panel__row">
        <span>Grid</span>
        <div className="mesh-panel__seg">
          {[
            { id: 'low', label: 'Low', c: 100 },
            { id: 'med', label: 'Med', c: 160 },
            { id: 'high', label: 'High', c: 240 },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              className={`mesh-panel__segbtn${cols === p.c ? ' mesh-panel__segbtn--active' : ''}`}
              data-testid={`mesh-relief-res-${p.id}`}
              onClick={() => {
                applyPresetRes(p.c);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <MeshNumRow
        label="Grid Cols"
        testId="mesh-relief-cols"
        value={options.gridCols}
        min={12}
        max={400}
        step={10}
        int
        onChange={(gridCols) => {
          onChangeOptions({ gridCols });
        }}
      />
      <MeshNumRow
        label="Grid Rows"
        testId="mesh-relief-rows"
        value={options.gridRows}
        min={12}
        max={400}
        step={10}
        int
        onChange={(gridRows) => {
          onChangeOptions({ gridRows });
        }}
      />
      <MeshNumRow
        label="Smooth Passes"
        testId="mesh-relief-smooth"
        value={options.smoothPasses}
        min={0}
        max={5}
        step={1}
        int
        onChange={(smoothPasses) => {
          onChangeOptions({ smoothPasses });
        }}
      />
    </>
  );
}

function ReliefBorderFields(props: {
  readonly options: ReliefMeshOptions;
  readonly onChangeOptions: (patch: Partial<ReliefMeshOptions>) => void;
}): ReactElement {
  const { options, onChangeOptions } = props;
  return (
    <>
      <div className="mesh-panel__row">
        <span>Border</span>
        <div className="mesh-panel__seg">
          {BORDER_OPTIONS.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`mesh-panel__segbtn${options.borderStyle === b.id ? ' mesh-panel__segbtn--active' : ''}`}
              data-testid={`mesh-relief-border-${b.id}`}
              onClick={() => {
                onChangeOptions({ borderStyle: b.id });
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
      {options.borderStyle !== 'none' ? (
        <MeshNumRow
          label="Border Width (mm)"
          testId="mesh-relief-border-width"
          value={options.borderWidthMm}
          min={0.5}
          max={40}
          step={0.5}
          onChange={(borderWidthMm) => {
            onChangeOptions({ borderWidthMm });
          }}
        />
      ) : null}
    </>
  );
}

function ReliefWoodStockRow(props: {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly totalThickness: number;
  readonly woodMaterial: ReliefWoodMaterialId;
  readonly generatedTriCount: number | null;
  readonly onChangeWoodMaterial: (id: ReliefWoodMaterialId) => void;
}): ReactElement {
  return (
    <>
      <div className="mesh-panel__row">
        <span>Wood Stock</span>
        <select
          className="mesh-panel__select"
          data-testid="mesh-relief-wood-material"
          value={props.woodMaterial}
          onChange={(e) => {
            props.onChangeWoodMaterial(e.target.value as ReliefWoodMaterialId);
          }}
        >
          {RELIEF_WOOD_MATERIALS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <div className="mesh-panel__stats" data-testid="mesh-relief-cam-stock-summary">
        <span>CAM Wood Stock</span>
        <b>
          {props.widthMm}×{props.heightMm}×{props.totalThickness} mm
        </b>
      </div>
      {props.generatedTriCount !== null ? (
        <div className="mesh-panel__stats" data-testid="mesh-relief-generated-badge">
          <span>Watertight Solid Body</span>
          <b>{props.generatedTriCount.toLocaleString()} tris</b>
        </div>
      ) : null}
    </>
  );
}

function ReliefCamHandoffFooter(props: {
  readonly depth: DepthMapBuffer | null;
  readonly options: ReliefMeshOptions;
  readonly cols: number;
  readonly rows: number;
  readonly estTris: number;
  readonly livePreview: boolean;
  readonly woodMaterial: ReliefWoodMaterialId;
  readonly generatedTriCount: number | null;
  readonly onToggleLivePreview: () => void;
  readonly onChangeWoodMaterial: (id: ReliefWoodMaterialId) => void;
  readonly onGenerateMesh: () => void;
  readonly onSendToCam: () => void;
}): ReactElement {
  const totalThickness = Number(
    (props.options.baseThicknessMm + props.options.reliefDepthMm).toFixed(2),
  );
  return (
    <>
      <div className="mesh-panel__row">
        <span>Live 3D Preview</span>
        <button
          type="button"
          className={`mesh-panel__segbtn${props.livePreview ? ' mesh-panel__segbtn--active' : ''}`}
          data-testid="mesh-relief-live-preview"
          aria-pressed={props.livePreview}
          onClick={props.onToggleLivePreview}
        >
          {props.livePreview ? 'On' : 'Off'}
        </button>
      </div>
      <div className="mesh-panel__stats" data-testid="mesh-relief-mesh-stats">
        <span>
          {props.cols}×{props.rows} grid · Watertight
        </span>
        <b>{props.estTris.toLocaleString()} tris</b>
      </div>
      <ReliefWoodStockRow
        widthMm={props.options.widthMm}
        heightMm={props.options.heightMm}
        totalThickness={totalThickness}
        woodMaterial={props.woodMaterial}
        generatedTriCount={props.generatedTriCount}
        onChangeWoodMaterial={props.onChangeWoodMaterial}
      />
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-relief-generate"
          disabled={!props.depth}
          onClick={props.onGenerateMesh}
        >
          Generate Mesh
        </button>
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-relief-send-to-cam"
          disabled={!props.depth}
          onClick={props.onSendToCam}
        >
          Send to CAM Mode
        </button>
      </div>
    </>
  );
}

export function MeshReliefMeshSection(props: MeshReliefMeshSectionProps): ReactElement {
  const { depth, options, lockAspect, onChangeOptions } = props;
  const { cols, rows } = resolveReliefGridDimensions(options.gridCols, options.gridRows);
  const estTris = 2 * (cols - 1) * (rows - 1) + 6 * (cols + rows - 2);
  const aspectRatio =
    depth && depth.height > 0
      ? depth.width / depth.height
      : options.widthMm / Math.max(1, options.heightMm);
  return (
    <>
      <ReliefSizeFields
        options={options}
        lockAspect={lockAspect}
        aspectRatio={aspectRatio}
        onChangeOptions={onChangeOptions}
        onToggleLockAspect={props.onToggleLockAspect}
      />
      <ReliefGridFields options={options} cols={cols} onChangeOptions={onChangeOptions} />
      <ReliefBorderFields options={options} onChangeOptions={onChangeOptions} />
      <ReliefCamHandoffFooter
        depth={depth}
        options={options}
        cols={cols}
        rows={rows}
        estTris={estTris}
        livePreview={props.livePreview}
        woodMaterial={props.woodMaterial}
        generatedTriCount={props.generatedTriCount}
        onToggleLivePreview={props.onToggleLivePreview}
        onChangeWoodMaterial={props.onChangeWoodMaterial}
        onGenerateMesh={props.onGenerateMesh}
        onSendToCam={props.onSendToCam}
      />
    </>
  );
}
