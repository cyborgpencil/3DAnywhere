import { useEffect, useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, PcbFootprintInstance } from '@3da/core';
import {
  alignFootprints,
  backAnnotateFootprint,
  flipFootprintSide,
  rotateFootprint,
  toggleFootprintLock,
} from '../model/pcbOps';

function FootprintInspectorActions(props: {
  readonly data: ElectronicsProjectData;
  readonly selectedFp: PcbFootprintInstance;
  readonly onCrossProbeToSchematic: (footprintId: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data, selectedFp } = props;
  const runOp = (
    res: { readonly data: ElectronicsProjectData; readonly blockedReason?: string | undefined },
    label: string,
  ): void => {
    if (res.blockedReason) props.onToast(res.blockedReason, 'warn');
    else props.onCommit(res.data, label);
  };
  const allIds = data.pcb2d.footprints.map((f) => f.id);
  return (
    <div className="elec-action-grid">
      <button
        type="button"
        data-testid="pcb-fp-rotate"
        className="elec-btn"
        onClick={() => {
          runOp(rotateFootprint(data, selectedFp.id), 'Rotate footprint');
        }}
      >
        Rotate
      </button>
      <button
        type="button"
        data-testid="pcb-fp-flip"
        className="elec-btn"
        onClick={() => {
          runOp(flipFootprintSide(data, selectedFp.id), 'Flip footprint');
        }}
      >
        Flip Side
      </button>
      <button
        type="button"
        data-testid="pcb-fp-lock"
        className="elec-btn"
        onClick={() => {
          props.onCommit(toggleFootprintLock(data, selectedFp.id), 'Toggle lock');
        }}
      >
        {selectedFp.locked ? 'Unlock' : 'Lock'}
      </button>
      <button
        type="button"
        data-testid="pcb-cross-probe"
        className="elec-btn"
        onClick={() => {
          props.onCrossProbeToSchematic(selectedFp.id);
        }}
      >
        → Sch
      </button>
      <button
        type="button"
        className="elec-btn"
        onClick={() => {
          props.onCommit(alignFootprints(data, allIds, 'left'), 'Align footprints left');
        }}
      >
        Align L
      </button>
      <button
        type="button"
        className="elec-btn"
        onClick={() => {
          props.onCommit(alignFootprints(data, allIds, 'top'), 'Align footprints top');
        }}
      >
        Align T
      </button>
    </div>
  );
}

/** Selected PCB footprint inspector with back-annotation to Schematic, flip, lock, align & cross-probe. */
export function FootprintInspectorCard(props: {
  readonly data: ElectronicsProjectData;
  readonly selectedFp: PcbFootprintInstance;
  readonly onCrossProbeToSchematic: (footprintId: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data, selectedFp } = props;
  const [editRef, setEditRef] = useState(selectedFp.refDes);
  const [editVal, setEditVal] = useState(selectedFp.value);
  useEffect(() => {
    setEditRef(selectedFp.refDes);
    setEditVal(selectedFp.value);
  }, [selectedFp.id, selectedFp.refDes, selectedFp.value]);

  return (
    <section className="elec-selected-card" data-testid="pcb-fp-inspector">
      <div className="elec-selected-card__title">
        {selectedFp.refDes} ({selectedFp.side.toUpperCase()})
      </div>
      <div className="elec-two-col">
        <input
          className="elec-input"
          data-testid="pcb-field-refdes"
          aria-label="Footprint RefDes"
          value={editRef}
          onChange={(e) => {
            setEditRef(e.target.value);
          }}
        />
        <input
          className="elec-input"
          data-testid="pcb-field-value"
          aria-label="Footprint value"
          value={editVal}
          onChange={(e) => {
            setEditVal(e.target.value);
          }}
        />
      </div>
      <button
        type="button"
        data-testid="pcb-apply-annotation"
        className="elec-btn elec-btn--primary"
        onClick={() => {
          props.onCommit(
            backAnnotateFootprint(data, selectedFp.id, { refDes: editRef, value: editVal }),
            'Back-annotate footprint',
          );
          props.onToast('Updated PCB & Schematic');
        }}
      >
        Apply to PCB + Sch
      </button>
      <FootprintInspectorActions
        data={data}
        selectedFp={selectedFp}
        onCrossProbeToSchematic={props.onCrossProbeToSchematic}
        onCommit={props.onCommit}
        onToast={props.onToast}
      />
    </section>
  );
}
