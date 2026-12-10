import { useMemo, useState, type ReactElement } from 'react';
import type { CamProbeMacroKind, CamStockSetup } from '@3da/core';
import { generateCamProbeMacroGcode } from './camProbing';
import { isDirectUsbSendAllowed } from './camSerialTransport';
import './camMode.css';

const MACRO_OPTIONS: ReadonlyArray<{ readonly value: CamProbeMacroKind; readonly label: string }> =
  [
    { value: 'z-probe', label: 'Z Probe (G38.2)' },
    { value: 'corner-xyz', label: 'Corner XYZ (M460 + M463)' },
    { value: 'bore-pocket', label: 'Bore / Pocket (M461)' },
    { value: 'boss-block', label: 'Boss / Block (M462)' },
    { value: 'auto-level', label: 'Auto-Level Grid (M495 + G32)' },
    { value: 'rotary-level', label: '4th-Axis Level (M495 R)' },
  ];

function ProbeConfigRows(props: {
  readonly macroKind: CamProbeMacroKind;
  readonly probeToolMode: 'wired-z' | '3d-probe';
  readonly remotePath: string;
  readonly onChangeMacro: (k: CamProbeMacroKind) => void;
  readonly onChangeTool: (m: 'wired-z' | '3d-probe') => void;
  readonly onChangeRemotePath: (p: string) => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Macro</span>
        <select
          className="cam-sel"
          data-testid="cam-probe-macro-select"
          value={props.macroKind}
          onChange={(e) => {
            props.onChangeMacro(e.target.value as CamProbeMacroKind);
          }}
        >
          {MACRO_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Probe Tool</span>
        <select
          className="cam-sel"
          data-testid="cam-probe-tool-select"
          value={props.probeToolMode}
          onChange={(e) => {
            props.onChangeTool(e.target.value as 'wired-z' | '3d-probe');
          }}
        >
          <option value="wired-z">Wired Z + XYZ (T0 · M460)</option>
          <option value="3d-probe">3D Touch Probe (T999990)</option>
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Target SD</span>
        <input
          type="text"
          className="cam-inp"
          data-testid="cam-probe-remote-path"
          value={props.remotePath}
          onChange={(e) => {
            props.onChangeRemotePath(e.target.value);
          }}
        />
      </div>
    </>
  );
}

function ProbeActionButtons(props: {
  readonly disabledEmit: boolean;
  readonly directSendAllowed: boolean;
  readonly hasNc: boolean;
  readonly onEmit: () => void;
  readonly onSendUsb: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-testid="cam-probe-close"
        onClick={props.onClose}
      >
        Close
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        data-testid="cam-probe-emit-btn"
        disabled={props.disabledEmit}
        onClick={props.onEmit}
      >
        Emit .nc
      </button>
      <button
        type="button"
        className="dlg-btn dlg-btn--ok"
        data-testid="cam-probe-send-usb-btn"
        disabled={!props.directSendAllowed || !props.hasNc}
        title={
          props.directSendAllowed
            ? 'Upload .nc over USB Web Serial (XMODEM 8k)'
            : 'Direct USB Send disabled by default pending physical Carvera Air verification'
        }
        onClick={props.onSendUsb}
      >
        Send USB
      </button>
    </div>
  );
}

/** Probing macro generator & device-gated Web Serial XMODEM 8k transfer (`cam-v3-03`). */
export function CamProbeSendPanel(props: {
  readonly setup: CamStockSetup;
  readonly projectName?: string | undefined;
  readonly ncText: string | null;
  readonly onEmitProbeNc: (nc: string, macroKind: CamProbeMacroKind) => void;
  readonly onClose: () => void;
}): ReactElement {
  const [macroKind, setMacroKind] = useState<CamProbeMacroKind>('auto-level');
  const [probeToolMode, setProbeToolMode] = useState<'wired-z' | '3d-probe'>('wired-z');
  const [remotePath, setRemotePath] = useState(
    `/sd/gcodes/${(props.projectName || 'part').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase()}.nc`,
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const directSendAllowed = isDirectUsbSendAllowed();

  const probePreview = useMemo(() => {
    try {
      return generateCamProbeMacroGcode({
        machine: props.setup.machine,
        wcsCode: props.setup.wcsCode,
        macroKind,
        probeToolMode,
        rotaryDiameterMm: props.setup.cylinderDiameterMm,
        rotaryLengthMm: props.setup.cylinderLengthMm,
      });
    } catch (err) {
      return `; ${(err as Error).message}`;
    }
  }, [macroKind, probeToolMode, props.setup]);

  return (
    <div data-testid="cam-probe-panel">
      <div className="cam-sec-hdr">
        <span>Probe Macros &amp; Send</span>
        <span className="cam-tag">Web Serial · XMODEM 8k</span>
      </div>
      <ProbeConfigRows
        macroKind={macroKind}
        probeToolMode={probeToolMode}
        remotePath={remotePath}
        onChangeMacro={setMacroKind}
        onChangeTool={setProbeToolMode}
        onChangeRemotePath={setRemotePath}
      />
      <div className="cam-summary" data-testid="cam-probe-fallback-badge">
        Fallback active: Save .nc offline / Share to Controller
      </div>
      {!directSendAllowed ? (
        <div className="cam-warn-bar" data-testid="cam-probe-send-gated">
          Direct USB Send off by default (`camDirectSend=false`, hardware verification required)
        </div>
      ) : null}
      {statusMsg ? <div className="cam-summary">{statusMsg}</div> : null}
      <pre className="cam-nc-preview" data-testid="cam-probe-preview">
        {probePreview}
      </pre>
      <ProbeActionButtons
        disabledEmit={probePreview.startsWith(';')}
        directSendAllowed={directSendAllowed}
        hasNc={Boolean(props.ncText)}
        onEmit={() => {
          props.onEmitProbeNc(probePreview, macroKind);
          setStatusMsg(`Generated ${macroKind}.nc`);
        }}
        onSendUsb={() => {
          setStatusMsg(`Ready to send ${remotePath} via Web Serial`);
        }}
        onClose={props.onClose}
      />
    </div>
  );
}
