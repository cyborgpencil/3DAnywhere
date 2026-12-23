import { useState, type ReactElement } from 'react';
import type { ElectronicsDesignBlock, ElectronicsProjectData } from '@3da/core';
import {
  insertDesignBlock,
  listDesignBlocks,
  saveSelectionAsDesignBlock,
} from '../model/designBlocksAndDowels';
import { buildPcbCamHandoffSpec, type PcbCamProfileId } from '../model/pcbCamHandoff';

export type PcbCamHandoffPanelProps = {
  readonly data: ElectronicsProjectData;
  readonly selectedPartIds: readonly string[];
  readonly onSendPcbToCam: (opts: {
    readonly profileId: PcbCamProfileId;
    readonly side: 'top' | 'bottom';
    readonly cutDepthMm?: number | undefined;
    readonly isolationPasses?: number | undefined;
  }) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function DesignBlocksSection(props: {
  readonly blocks: readonly ElectronicsDesignBlock[];
  readonly selectedBlockId: string;
  readonly blockName: string;
  readonly onSelectBlock: (id: string) => void;
  readonly onBlockNameChange: (name: string) => void;
  readonly onInsert: () => void;
  readonly onSave: () => void;
}): ReactElement {
  return (
    <section className="elec-section">
      <label className="elec-label" htmlFor="mfg-block-select">
        Modular Design Blocks
      </label>
      <select
        id="mfg-block-select"
        data-testid="mfg-block-select"
        className="elec-input"
        value={props.selectedBlockId}
        onChange={(ev) => {
          props.onSelectBlock(ev.target.value);
        }}
      >
        {props.blocks.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name} ({String(b.parts.length)}p)
          </option>
        ))}
      </select>
      <button
        type="button"
        data-testid="mfg-insert-block"
        className="elec-btn elec-btn--sm"
        onClick={props.onInsert}
      >
        + Insert Block on Active Sheet
      </button>
      <div className="mfg-inline-row">
        <input
          type="text"
          data-testid="mfg-save-block-name"
          className="elec-input"
          placeholder="Block name..."
          value={props.blockName}
          onChange={(ev) => {
            props.onBlockNameChange(ev.target.value);
          }}
        />
        <button
          type="button"
          data-testid="mfg-save-block"
          className="elec-btn elec-btn--sm"
          onClick={props.onSave}
        >
          Save
        </button>
      </div>
    </section>
  );
}

function CamProfileButtons(props: {
  readonly profileId: PcbCamProfileId;
  readonly side: 'top' | 'bottom';
  readonly onProfile: (p: PcbCamProfileId, d: string) => void;
  readonly onSide: (s: 'top' | 'bottom') => void;
}): ReactElement {
  return (
    <div className="mfg-btn-grid">
      <button
        type="button"
        data-testid="mfg-profile-carvera"
        className={`elec-btn elec-btn--sm${props.profileId === 'carvera-air' ? ' elec-btn--on' : ''}`}
        onClick={() => {
          props.onProfile('carvera-air', '0.08');
        }}
      >
        Carvera Air
      </button>
      <button
        type="button"
        data-testid="mfg-profile-3040"
        className={`elec-btn elec-btn--sm${props.profileId === 'cncest-3040' ? ' elec-btn--on' : ''}`}
        onClick={() => {
          props.onProfile('cncest-3040', '0.10');
        }}
      >
        CNCEST 3040
      </button>
      <button
        type="button"
        data-testid="mfg-side-top"
        className={`elec-btn elec-btn--sm${props.side === 'top' ? ' elec-btn--on' : ''}`}
        onClick={() => {
          props.onSide('top');
        }}
      >
        Top Side
      </button>
      <button
        type="button"
        data-testid="mfg-side-bottom"
        className={`elec-btn elec-btn--sm${props.side === 'bottom' ? ' elec-btn--on' : ''}`}
        onClick={() => {
          props.onSide('bottom');
        }}
      >
        Bottom Side
      </button>
    </div>
  );
}

function CamIsolationSection(props: {
  readonly profileId: PcbCamProfileId;
  readonly side: 'top' | 'bottom';
  readonly depth: string;
  readonly passes: string;
  readonly summary: {
    traceCount: number;
    padCount: number;
    drillCount: number;
    dowelCount: number;
  };
  readonly onProfile: (p: PcbCamProfileId, d: string) => void;
  readonly onSide: (s: 'top' | 'bottom') => void;
  readonly onDepth: (v: string) => void;
  readonly onPasses: (v: string) => void;
  readonly onSend: () => void;
}): ReactElement {
  return (
    <section className="elec-section">
      <div className="elec-label">Send to CAM Isolation Routing</div>
      <CamProfileButtons
        profileId={props.profileId}
        side={props.side}
        onProfile={props.onProfile}
        onSide={props.onSide}
      />
      <div className="mfg-btn-grid">
        <label className="mfg-field">
          <span>Depth mm</span>
          <input
            type="number"
            data-testid="mfg-iso-depth"
            className="elec-input"
            step="0.01"
            min="0.03"
            max="0.4"
            value={props.depth}
            onChange={(ev) => {
              props.onDepth(ev.target.value);
            }}
          />
        </label>
        <label className="mfg-field">
          <span>Passes</span>
          <input
            type="number"
            data-testid="mfg-iso-passes"
            className="elec-input"
            step="1"
            min="1"
            max="4"
            value={props.passes}
            onChange={(ev) => {
              props.onPasses(ev.target.value);
            }}
          />
        </label>
      </div>
      <div className="mfg-summary-box" data-testid="mfg-cam-summary">
        <span>{String(props.summary.traceCount)} traces</span>
        <span>{String(props.summary.padCount)} pads</span>
        <span>{String(props.summary.drillCount)} drills</span>
        <span>{String(props.summary.dowelCount)} dowels</span>
      </div>
      <button
        type="button"
        data-testid="mfg-send-to-cam"
        className="elec-btn elec-btn--on"
        onClick={props.onSend}
      >
        Send to CAM Mode
      </button>
    </section>
  );
}

/** Right Manufacturing panel: modular Design Blocks & Send to CAM isolation routing. */
export function PcbCamHandoffPanel(props: PcbCamHandoffPanelProps): ReactElement {
  const { data, selectedPartIds } = props;
  const blocks = listDesignBlocks(data);
  const [selectedBlockId, setSelectedBlockId] = useState(blocks[0]?.id ?? 'blk-led-ind');
  const [blockName, setBlockName] = useState('');
  const [profileId, setProfileId] = useState<PcbCamProfileId>('carvera-air');
  const [side, setSide] = useState<'top' | 'bottom'>('top');
  const [passes, setPasses] = useState('2');
  const [depth, setDepth] = useState('0.08');
  const parsedPasses = Math.max(1, Math.min(4, Number.parseInt(passes, 10) || 2));
  const parsedDepth = Math.max(0.03, Math.min(0.4, Number.parseFloat(depth) || 0.08));
  const preview = buildPcbCamHandoffSpec(data, {
    profileId,
    side,
    cutDepthMm: parsedDepth,
    isolationPasses: parsedPasses,
  });
  return (
    <div className="elec-panel-scroll" data-testid="pcb-cam-handoff-panel">
      <div className="elec-panel-head">
        <span>Design Blocks &amp; CAM</span>
        <span className="elec-badge">{String(blocks.length)} blk</span>
      </div>
      <DesignBlocksSection
        blocks={blocks}
        selectedBlockId={selectedBlockId}
        blockName={blockName}
        onSelectBlock={setSelectedBlockId}
        onBlockNameChange={setBlockName}
        onInsert={() => {
          const res = insertDesignBlock(data, selectedBlockId, 30.48, 30.48);
          if (res.insertedCount === 0) return;
          props.onCommit(res.data, `Insert Design Block (${String(res.insertedCount)} parts)`);
          props.onToast(
            `Inserted ${String(res.insertedCount)} part(s) from Design Block`,
            'success',
          );
        }}
        onSave={() => {
          if (selectedPartIds.length === 0) {
            props.onToast('Select schematic parts first to save a block', 'warn');
            return;
          }
          const name = blockName.trim() || `Block ${String((data.designBlocks?.length ?? 0) + 1)}`;
          props.onCommit(
            saveSelectionAsDesignBlock(data, name, 'Saved project sub-circuit.', selectedPartIds),
            `Save Design Block ${name}`,
          );
          setBlockName('');
          props.onToast(`Saved Design Block "${name}"`, 'success');
        }}
      />
      <CamIsolationSection
        profileId={profileId}
        side={side}
        depth={depth}
        passes={passes}
        summary={preview.summary}
        onProfile={(p, d) => {
          setProfileId(p);
          setDepth(d);
        }}
        onSide={setSide}
        onDepth={setDepth}
        onPasses={setPasses}
        onSend={() => {
          props.onSendPcbToCam({
            profileId,
            side,
            cutDepthMm: parsedDepth,
            isolationPasses: parsedPasses,
          });
        }}
      />
    </div>
  );
}
