import { useEffect, useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, PcbCopperWeightOz } from '@3da/core';
import {
  addBoardCutout,
  addMountingHole,
  deleteBoardCutout,
  deleteMountingHole,
  setBoardRectOutline,
  setCopperWeightOz,
  setPcbLayerCount,
  setSilkscreenVisible,
  toggleMountingHoleLock,
} from '../model/pcbOps';
import { applySketchToPcb, type MechanicalSketchSource } from '../model/sketchToPcb';
import { FootprintInspectorCard } from './PcbFootprintInspector';

function SketchToPcbSection(props: {
  readonly data: ElectronicsProjectData;
  readonly sketches: readonly MechanicalSketchSource[];
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const [selectedSketchId, setSelectedSketchId] = useState<string>(
    props.data.pcb2d.linkedSketchId ?? props.sketches[0]?.id ?? '',
  );
  useEffect(() => {
    if (!selectedSketchId && props.sketches[0]) setSelectedSketchId(props.sketches[0].id);
  }, [props.sketches, selectedSketchId]);

  const linked = props.sketches.find((s) => s.id === props.data.pcb2d.linkedSketchId);
  return (
    <section className="elec-selected-card" aria-label="Sketch to PCB">
      <div className="elec-selected-card__title">Sketch-to-PCB</div>
      {props.sketches.length === 0 ? (
        <p className="elec-hint">
          Draw a mechanical sketch in Draw/Part mode to link outline &amp; holes.
        </p>
      ) : (
        <>
          <select
            data-testid="pcb-sketch-select"
            aria-label="Mechanical sketch source"
            className="elec-select"
            value={selectedSketchId}
            onChange={(e) => {
              setSelectedSketchId(e.target.value);
            }}
          >
            {props.sketches.map((sk) => (
              <option key={sk.id} value={sk.id}>
                {sk.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="pcb-sync-sketch"
            className="elec-btn elec-btn--primary"
            onClick={() => {
              const sk = props.sketches.find((s) => s.id === selectedSketchId);
              if (!sk) return;
              const res = applySketchToPcb(props.data, sk);
              if (!res) {
                props.onToast('Sketch needs a closed outline or geometry', 'warn');
                return;
              }
              props.onCommit(res.data, `Sync PCB from ${sk.name}`);
              props.onToast(res.summary, 'success');
            }}
          >
            Sync from Sketch
          </button>
        </>
      )}
      {linked && (
        <div className="elec-net-badge" data-testid="pcb-linked-sketch-badge">
          Linked: {linked.name}
        </div>
      )}
    </section>
  );
}

function BoardHolesAndCutoutsList(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  const holes = data.pcb2d.mountingHoles ?? [];
  const cutouts = data.pcb2d.cutouts ?? [];
  const oz = data.pcb2d.copperWeightOz ?? 1;
  return (
    <>
      <div className="elec-unit-row" aria-label="Copper weight">
        {([0.5, 1, 2] as readonly PcbCopperWeightOz[]).map((w) => (
          <button
            key={w}
            type="button"
            className={`elec-chip${oz === w ? ' elec-chip--on' : ''}`}
            onClick={() => {
              props.onCommit(setCopperWeightOz(data, w), `Set ${String(w)} oz copper`);
            }}
          >
            {String(w)} oz
          </button>
        ))}
      </div>
      {holes.map((h) => (
        <div key={h.id} className="elec-attr-pill" data-testid={`pcb-hole-row-${h.name}`}>
          <span>
            {h.name} ({String(h.drillMm)}mm) {h.locked ? 'L' : ''}
          </span>
          <span className="elec-sheet-row__acts">
            <button
              type="button"
              className="elec-chip"
              onClick={() => {
                props.onCommit(toggleMountingHoleLock(data, h.id), 'Toggle hole lock');
              }}
            >
              {h.locked ? 'Unlock' : 'Lock'}
            </button>
            <button
              type="button"
              className="elec-chip"
              onClick={() => {
                props.onCommit(deleteMountingHole(data, h.id), 'Delete mounting hole');
              }}
            >
              ×
            </button>
          </span>
        </div>
      ))}
      {cutouts.map((c) => (
        <div key={c.id} className="elec-attr-pill">
          <span>{c.name}</span>
          <button
            type="button"
            className="elec-chip"
            onClick={() => {
              props.onCommit(deleteBoardCutout(data, c.id), 'Delete cutout');
            }}
          >
            ×
          </button>
        </div>
      ))}
    </>
  );
}

function BoardDimsRow(props: {
  readonly boardW: string;
  readonly boardH: string;
  readonly onW: (v: string) => void;
  readonly onH: (v: string) => void;
}): ReactElement {
  return (
    <div className="elec-two-col">
      <label className="elec-field">
        W (mm)
        <input
          type="number"
          className="elec-input"
          data-testid="pcb-board-w"
          value={props.boardW}
          onChange={(e) => {
            props.onW(e.target.value);
          }}
        />
      </label>
      <label className="elec-field">
        H (mm)
        <input
          type="number"
          className="elec-input"
          data-testid="pcb-board-h"
          value={props.boardH}
          onChange={(e) => {
            props.onH(e.target.value);
          }}
        />
      </label>
    </div>
  );
}

function BoardQuickButtons(props: {
  readonly data: ElectronicsProjectData;
  readonly boardW: string;
  readonly boardH: string;
  readonly holeCount: number;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  return (
    <div className="elec-action-grid">
      <button
        type="button"
        className="elec-btn"
        data-testid="pcb-apply-rect"
        onClick={() => {
          props.onCommit(
            setBoardRectOutline(data, Number(props.boardW) || 60, Number(props.boardH) || 40),
            'Resize board outline',
          );
        }}
      >
        Apply Rect
      </button>
      <button
        type="button"
        className="elec-btn"
        data-testid="pcb-add-cutout"
        onClick={() => {
          props.onCommit(addBoardCutout(data, 'Slot', 24, 14, 10, 6), 'Add cutout');
        }}
      >
        + Cutout
      </button>
      <button
        type="button"
        className="elec-btn"
        data-testid="pcb-add-hole"
        onClick={() => {
          props.onCommit(
            addMountingHole(data, {
              name: `MH${String(props.holeCount + 1)}`,
              xMm: 4,
              yMm: 4,
              drillMm: 3.2,
              padDiameterMm: 5.0,
              plated: false,
              locked: true,
            }),
            'Add M3 hole',
          );
        }}
      >
        + M3 Hole
      </button>
      <button
        type="button"
        className={`elec-btn${data.pcb2d.silkscreenVisible !== false ? ' elec-btn--on' : ''}`}
        data-testid="pcb-toggle-silk"
        onClick={() => {
          props.onCommit(
            setSilkscreenVisible(data, data.pcb2d.silkscreenVisible === false),
            'Toggle silkscreen',
          );
        }}
      >
        Silkscreen
      </button>
    </div>
  );
}

function BoardControlsSection(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  const pts = data.pcb2d.boardOutlineMm;
  const defaultW =
    pts.length >= 2
      ? Math.round(Math.max(...pts.map((p) => p.xMm)) - Math.min(...pts.map((p) => p.xMm)))
      : 60;
  const defaultH =
    pts.length >= 2
      ? Math.round(Math.max(...pts.map((p) => p.yMm)) - Math.min(...pts.map((p) => p.yMm)))
      : 40;
  const [boardW, setBoardW] = useState(String(defaultW));
  const [boardH, setBoardH] = useState(String(defaultH));
  return (
    <section className="elec-selected-card" aria-label="Board geometry">
      <div className="elec-selected-card__title">Board &amp; Holes</div>
      <div className="elec-unit-row">
        {([1, 2] as const).map((cnt) => (
          <button
            key={cnt}
            type="button"
            data-testid={`pcb-layers-${String(cnt)}`}
            className={`elec-btn elec-btn--sm${data.pcb2d.layerCount === cnt ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onCommit(setPcbLayerCount(data, cnt), `Set ${String(cnt)}-layer PCB`);
            }}
          >
            {String(cnt)}-Layer
          </button>
        ))}
      </div>
      <BoardDimsRow boardW={boardW} boardH={boardH} onW={setBoardW} onH={setBoardH} />
      <BoardQuickButtons
        data={data}
        boardW={boardW}
        boardH={boardH}
        holeCount={(data.pcb2d.mountingHoles ?? []).length}
        onCommit={props.onCommit}
      />
      <BoardHolesAndCutoutsList data={data} onCommit={props.onCommit} />
    </section>
  );
}

/** Left sidebar panel for 2D PCB: Sketch-to-PCB, board geometry, holes, cutouts & footprints. */
export function PcbBoardPanel(props: {
  readonly data: ElectronicsProjectData;
  readonly mechanicalSketches: readonly MechanicalSketchSource[];
  readonly selectedFootprintIds: readonly string[];
  readonly onSelectFootprints: (ids: readonly string[]) => void;
  readonly onCrossProbeToSchematic: (footprintId: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const selectedFp =
    props.data.pcb2d.footprints.find((f) => f.id === props.selectedFootprintIds[0]) ?? null;
  return (
    <div className="elec-panel__body" data-testid="pcb-board-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">Board &amp; Parts</h2>
        <span className="elec-panel__sub">{String(props.data.pcb2d.footprints.length)} FPs</span>
      </div>
      <SketchToPcbSection
        data={props.data}
        sketches={props.mechanicalSketches}
        onCommit={props.onCommit}
        onToast={props.onToast}
      />
      <BoardControlsSection data={props.data} onCommit={props.onCommit} />
      <h3 className="elec-subhead">Footprints</h3>
      <ul className="elec-part-list" aria-label="PCB footprints">
        {props.data.pcb2d.footprints.map((fp) => {
          const on = props.selectedFootprintIds.includes(fp.id);
          return (
            <li key={fp.id}>
              <button
                type="button"
                data-testid={`pcb-fp-row-${fp.refDes}`}
                className={`elec-part-row${on ? ' elec-part-row--on' : ''}`}
                onClick={() => {
                  props.onSelectFootprints([fp.id]);
                }}
              >
                <span className="elec-part-row__name">
                  {fp.refDes} {fp.locked ? 'L' : ''}
                </span>
                <span className="elec-part-row__meta">
                  {fp.side === 'bottom' ? 'BOT' : 'TOP'} · {fp.footprintId}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {selectedFp && (
        <FootprintInspectorCard
          data={props.data}
          selectedFp={selectedFp}
          onCrossProbeToSchematic={props.onCrossProbeToSchematic}
          onCommit={props.onCommit}
          onToast={props.onToast}
        />
      )}
    </div>
  );
}
