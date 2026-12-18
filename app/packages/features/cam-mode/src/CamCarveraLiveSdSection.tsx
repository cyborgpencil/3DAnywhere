import { useEffect, useState, type ReactElement } from 'react';
import type { CarveraLinkSnapshot } from './carveraLink';
import { md5Hex } from './carveraMd5';
import { sanitizeSdGcodePath } from './carveraProtocol';
import {
  type CarveraPlayPresenceChecklist,
  type CarveraSdFileEntry,
  type CarveraTransferProgress,
  emptyPlayPresenceChecklist,
  isPlayPresenceChecklistComplete,
} from './carveraTransfer';
import './camMode.css';

function StagedJobBox(props: {
  readonly connected: boolean;
  readonly busy: boolean;
  readonly directAllowed: boolean;
  readonly hasNc: boolean;
  readonly ncText: string | null | undefined;
  readonly projectName: string | undefined;
  readonly useQuickLz: boolean;
  readonly onToggleLz: (v: boolean) => void;
  readonly onDownloadNc: () => void;
  readonly onUploadSd: (remotePath: string, content: string, useQuickLz: boolean) => void;
}): ReactElement {
  const nc = props.ncText ?? '';
  const basePath = sanitizeSdGcodePath(props.projectName);
  const remotePath = props.useQuickLz ? `${basePath}.lz` : basePath;
  const bytes = nc.length > 0 ? new TextEncoder().encode(nc) : null;
  const md5 = bytes ? `${md5Hex(bytes).slice(0, 8)}...` : '—';
  const canUpload = props.connected && props.directAllowed && props.hasNc && !props.busy;

  return (
    <div className="cam-laser-box" data-testid="cam-v4-staged-box">
      <strong>Staged CAM G-code</strong>
      <div>
        Path: <code>{remotePath}</code>
      </div>
      <div>
        Size: {bytes ? `${String(bytes.length)} B` : 'none yet'} · MD5: <code>{md5}</code>
      </div>
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-quicklz-chk"
          checked={props.useQuickLz}
          disabled={props.busy}
          onChange={(e) => {
            props.onToggleLz(e.target.checked);
          }}
        />
        <span>QuickLZ compress (.lz, only if FW requires .lz)</span>
      </label>
      <div className="cam-estop-row">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-download-nc-btn"
          disabled={!props.hasNc}
          onClick={props.onDownloadNc}
        >
          Save .nc
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-v4-upload-btn"
          disabled={!canUpload}
          onClick={() => {
            props.onUploadSd(basePath, nc, props.useQuickLz);
          }}
        >
          Upload to SD
        </button>
      </div>
    </div>
  );
}

function TransferProgressCard(props: {
  readonly pollingPaused: boolean;
  readonly transfer: CarveraTransferProgress | null;
  readonly onCancelUpload: () => void;
}): ReactElement | null {
  const { transfer, pollingPaused } = props;
  if (!transfer && !pollingPaused) return null;
  const pct =
    transfer && transfer.totalPackets > 0
      ? Math.round((transfer.sentPackets / transfer.totalPackets) * 100)
      : 0;
  const active =
    transfer !== null &&
    transfer.stage !== 'done' &&
    transfer.stage !== 'cancelled' &&
    transfer.stage !== 'error';

  return (
    <div className="cam-laser-box" data-testid="cam-v4-upload-progress">
      {pollingPaused ? (
        <div className="cam-warn-bar" data-testid="cam-v4-poll-paused-banner">
          Status polling (?) PAUSED during file transfer.
        </div>
      ) : null}
      {transfer ? (
        <>
          <div>
            <strong>
              {transfer.wireMode === 'makera' ? 'Makera 0xB0-0xB6' : 'Smoothie XMODEM-CRC'}
            </strong>{' '}
            ({transfer.chunkBytes} B chunks) · stage: <code>{transfer.stage}</code>
          </div>
          <div className="cam-progress-track">
            <div className="cam-progress-fill" style={{ width: `${String(pct)}%` }} />
          </div>
          <div>
            {pct}% · pkts {transfer.sentPackets}/{transfer.totalPackets} · retries:{' '}
            {transfer.retries}
          </div>
        </>
      ) : null}
      {active || pollingPaused ? (
        <button
          type="button"
          className="dlg-btn cam-laser-hold-btn"
          data-testid="cam-v4-upload-cancel-btn"
          onClick={props.onCancelUpload}
        >
          Cancel Upload (CAN)
        </button>
      ) : null}
    </div>
  );
}

function SdJobsListBox(props: {
  readonly connected: boolean;
  readonly busy: boolean;
  readonly directAllowed: boolean;
  readonly sdFiles: readonly CarveraSdFileEntry[];
  readonly selectedPath: string | null;
  readonly onSelect: (path: string) => void;
  readonly onRefresh: () => void;
  readonly onDelete: (path: string) => void;
  readonly onRequestPlay: (path: string) => void;
  readonly playAllowed: boolean;
}): ReactElement {
  return (
    <div className="cam-laser-box">
      <div className="cam-sec-hdr">
        <span>SD Jobs (/sd/gcodes/)</span>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-sd-refresh-btn"
          disabled={!props.connected || props.busy}
          onClick={props.onRefresh}
        >
          Refresh
        </button>
      </div>
      <div className="cam-sd-list" data-testid="cam-v4-sd-list">
        {props.sdFiles.length === 0 ? (
          <div className="cam-summary">Press Refresh to list /sd/gcodes/</div>
        ) : (
          props.sdFiles.map((f, idx) => (
            <div
              key={f.path}
              className={`cam-sd-row${props.selectedPath === f.path ? ' cam-sd-row--sel' : ''}`}
            >
              <button
                type="button"
                className="dlg-btn cam-btn--sec cam-sd-select-btn"
                data-testid={`cam-v4-sd-item-${String(idx)}`}
                onClick={() => {
                  props.onSelect(f.path);
                }}
              >
                {f.name}
                {f.sizeBytes !== null ? ` (${String(f.sizeBytes)} B)` : ''}
              </button>
              <button
                type="button"
                className="dlg-btn cam-btn--sec"
                data-testid={`cam-v4-sd-rm-${String(idx)}`}
                disabled={!props.connected || !props.directAllowed || props.busy}
                onClick={() => {
                  props.onDelete(f.path);
                }}
              >
                rm
              </button>
            </div>
          ))
        )}
      </div>
      <button
        type="button"
        className="dlg-btn dlg-btn--ok"
        style={{ width: '100%', marginTop: 6 }}
        data-testid="cam-v4-play-btn"
        disabled={!props.playAllowed || !props.selectedPath}
        onClick={() => {
          if (props.selectedPath) props.onRequestPlay(props.selectedPath);
        }}
      >
        Play SD{props.selectedPath ? `: ${props.selectedPath.split('/').pop() ?? ''}` : ''}
      </button>
    </div>
  );
}

function PlayPresenceConfirmModal(props: {
  readonly path: string | null;
  readonly checklist: CarveraPlayPresenceChecklist;
  readonly onChange: (c: CarveraPlayPresenceChecklist) => void;
  readonly onCancel: () => void;
  readonly onConfirm: (path: string, checklist: CarveraPlayPresenceChecklist) => void;
}): ReactElement | null {
  if (!props.path) return null;
  const ready = isPlayPresenceChecklistComplete(props.checklist);
  const path = props.path;
  return (
    <div className="cam-confirm-box" role="alertdialog" data-testid="cam-v4-play-confirm-dialog">
      <strong>Operator-at-Machine Check (Play SD)</strong>
      <div>
        Command: <code>play {path}</code>
      </div>
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-play-chk-present"
          checked={props.checklist.physicallyPresent}
          onChange={(e) => {
            props.onChange({ ...props.checklist, physicallyPresent: e.target.checked });
          }}
        />
        <span>I am physically present at the Carvera Air now.</span>
      </label>
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-play-chk-setup"
          checked={props.checklist.setupVerified}
          onChange={(e) => {
            props.onChange({ ...props.checklist, setupVerified: e.target.checked });
          }}
        />
        <span>Stock clamped, collet tightened, zero set, cover closed.</span>
      </label>
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-play-chk-clear"
          checked={props.checklist.clearAndEstopReady}
          onChange={(e) => {
            props.onChange({ ...props.checklist, clearAndEstopReady: e.target.checked });
          }}
        />
        <span>Toolpath clear of fixtures and E-STOP within reach.</span>
      </label>
      <div className="dlg-btns" style={{ marginTop: 6 }}>
        <button type="button" className="dlg-btn dlg-btn--no" onClick={props.onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-v4-play-confirm-btn"
          disabled={!ready}
          onClick={() => {
            props.onConfirm(path, props.checklist);
          }}
        >
          Start Job (play)
        </button>
      </div>
    </div>
  );
}

/** Phase 3 SD jobs list, `0xB0`-`0xB6` / `XMODEM-CRC` upload progress, and 3-check `Play SD`. */
export function CamCarveraLiveSdSection(props: {
  readonly snap: CarveraLinkSnapshot;
  readonly hasNc: boolean;
  readonly ncText?: string | null | undefined;
  readonly projectName?: string | undefined;
  readonly directAllowed: boolean;
  readonly onDownloadNc: () => void;
  readonly onListSd: () => void;
  readonly onUploadSd: (remotePath: string, content: string, useQuickLz: boolean) => void;
  readonly onCancelUpload: () => void;
  readonly onDeleteSd: (remotePath: string) => void;
  readonly onPlaySd: (remotePath: string, checklist: CarveraPlayPresenceChecklist) => void;
}): ReactElement {
  const { snap } = props;
  const [useQuickLz, setUseQuickLz] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [confirmPlayPath, setConfirmPlayPath] = useState<string | null>(null);
  const [presence, setPresence] = useState(emptyPlayPresenceChecklist);

  useEffect(() => {
    if (snap.sdFiles.length === 0) return;
    if (!selectedPath || !snap.sdFiles.some((f) => f.path === selectedPath)) {
      setSelectedPath(snap.sdFiles[0]?.path ?? null);
    }
  }, [selectedPath, snap.sdFiles]);

  const connected = snap.state === 'connected';
  const idle = snap.status?.state.toLowerCase() === 'idle' && !snap.status.halted;
  const playAllowed = connected && props.directAllowed && !snap.pollingPaused && idle;

  return (
    <>
      <StagedJobBox
        connected={connected}
        busy={snap.pollingPaused}
        directAllowed={props.directAllowed}
        hasNc={props.hasNc}
        ncText={props.ncText}
        projectName={props.projectName}
        useQuickLz={useQuickLz}
        onToggleLz={setUseQuickLz}
        onDownloadNc={props.onDownloadNc}
        onUploadSd={props.onUploadSd}
      />
      <TransferProgressCard
        pollingPaused={snap.pollingPaused}
        transfer={snap.transfer}
        onCancelUpload={props.onCancelUpload}
      />
      <SdJobsListBox
        connected={connected}
        busy={snap.pollingPaused}
        directAllowed={props.directAllowed}
        sdFiles={snap.sdFiles}
        selectedPath={selectedPath}
        onSelect={setSelectedPath}
        onRefresh={props.onListSd}
        onDelete={props.onDeleteSd}
        onRequestPlay={(path) => {
          setPresence(emptyPlayPresenceChecklist());
          setConfirmPlayPath(path);
        }}
        playAllowed={playAllowed}
      />
      <PlayPresenceConfirmModal
        path={confirmPlayPath}
        checklist={presence}
        onChange={setPresence}
        onCancel={() => {
          setConfirmPlayPath(null);
        }}
        onConfirm={(path, chk) => {
          setConfirmPlayPath(null);
          props.onPlaySd(path, chk);
        }}
      />
    </>
  );
}
