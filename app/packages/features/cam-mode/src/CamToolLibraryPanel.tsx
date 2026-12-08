import { useRef, useState, type ReactElement } from 'react';
import type { CamTool } from '@3da/core';
import { DialogActionButtons, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import './camMode.css';

function ToolEditorFields(props: {
  readonly tool: CamTool;
  readonly onChange: (next: CamTool) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Diameter mm</span>
        <input
          type="number"
          min={0.2}
          step={0.5}
          className="cam-inp"
          data-testid="cam-tool-diameter"
          value={props.tool.diameterMm}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) props.onChange({ ...props.tool, diameterMm: v });
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Spindle RPM</span>
        <input
          type="number"
          min={1000}
          step={500}
          className="cam-inp"
          data-testid="cam-tool-rpm"
          value={props.tool.spindleRpm}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 500) props.onChange({ ...props.tool, spindleRpm: v });
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Feed mm/min</span>
        <input
          type="number"
          min={20}
          step={50}
          className="cam-inp"
          data-testid="cam-tool-feed"
          value={props.tool.feedMmMin}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 10) props.onChange({ ...props.tool, feedMmMin: v });
          }}
        />
      </div>
    </>
  );
}

/** Carvera Air / Metric CAM Tool Library dialog (`C18`, `cam-mode-02-tool-library`). */
export function CamToolLibraryPanel(props: {
  readonly tools: readonly CamTool[];
  readonly selectedToolId: string;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const initial = props.tools.find((t) => t.id === props.selectedToolId) ?? props.tools[0];
  const [editing, setEditing] = useState<CamTool | null>(initial ?? null);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="CAM Tool Library"
      className="dlg-card cam-card"
      data-testid="cam-tools-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, !editing, () => {
          if (editing) props.onSaveTool(editing);
        });
      }}
    >
      <div className="cam-card__hd">
        <h2 className="cam-card__title">Tool Library</h2>
      </div>
      <div className="cam-tool-list" role="listbox" aria-label="Cutter list">
        {props.tools.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`cam-tool-item${editing?.id === t.id ? ' cam-tool-item--active' : ''}`}
            data-testid={`cam-tool-item-${t.id}`}
            onClick={() => {
              props.onSelectTool(t.id);
              setEditing(t);
            }}
          >
            <span>
              T{t.toolNumber} {t.name}
            </span>
            <span>
              {t.diameterMm}mm {t.kind}
            </span>
          </button>
        ))}
      </div>
      {editing ? <ToolEditorFields tool={editing} onChange={setEditing} /> : null}
      <DialogActionButtons
        cancelTestId="cam-tools-cancel"
        applyTestId="cam-tools-apply"
        applyLabel="Use tool"
        cancelLabel="Close"
        applyDisabled={!editing}
        onCancel={props.onClose}
        onApply={() => {
          if (editing) props.onSaveTool(editing);
        }}
      />
    </div>
  );
}
