import { useRef, useState, type ReactElement } from 'react';
import { isFeatureEnabled } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import {
  CARVERA_DEFAULT_BAUD,
  CARVERA_TCP_PORT,
  canExecuteMachineMotion,
  type CarveraStatusReport,
} from './carveraProtocol';
import {
  isCarveraControlAllowed,
  type CarveraWireMode,
  type MachineTransportKind,
} from './carveraTransport';
import { CarveraJogSpindleTab, CarveraProbeSettingsTab } from './CamCarveraControlTabs';
import { CamCarveraLivePanel } from './CamCarveraLivePanel';
import './camMode.css';

export type CarveraControllerTab = 'connect' | 'jog' | 'probe';

const DEFAULT_STATUS: CarveraStatusReport = {
  state: 'Idle',
  model: 'CA1',
  mpos: [0, 0, 0, 0],
  wpos: [0, 0, 5, 0],
  feedMmMin: 0,
  spindleRpm: 0,
  toolNum: 1,
  wcs: 'G54',
  progressPct: null,
  halted: false,
  raw: '<Idle|MPos:0,0,0,0|WPos:0,0,5,0|C:CA1|G:G54>',
};

function ControllerStatusAndEmergencyBar(props: {
  readonly status: CarveraStatusReport;
  readonly onHold: () => void;
  readonly onStop: () => void;
  readonly onUnlock: () => void;
}): ReactElement {
  return (
    <>
      <div
        className={props.status.halted ? 'cam-warn-bar' : 'cam-summary'}
        data-testid="cam-v4-status-dro"
      >
        <strong>
          {props.status.state} · {props.status.model} · {props.status.wcs}
        </strong>{' '}
        | WPos X:{props.status.wpos[0].toFixed(2)} Y:{props.status.wpos[1].toFixed(2)} Z:
        {props.status.wpos[2].toFixed(2)} A:{props.status.wpos[3].toFixed(2)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginTop: 6 }}>
        <button
          type="button"
          className="dlg-btn cam-laser-hold-btn"
          data-testid="cam-v4-hold-btn"
          onClick={props.onHold}
        >
          Hold (!)
        </button>
        <button
          type="button"
          className="dlg-btn cam-laser-stop-btn"
          data-testid="cam-v4-stop-btn"
          onClick={props.onStop}
        >
          Stop (0x18)
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-unlock-btn"
          onClick={props.onUnlock}
        >
          Unlock ($X)
        </button>
      </div>
    </>
  );
}

function ControllerTabBar(props: {
  readonly tab: CarveraControllerTab;
  readonly onChange: (t: CarveraControllerTab) => void;
}): ReactElement {
  const tabs: ReadonlyArray<{ readonly id: CarveraControllerTab; readonly label: string }> = [
    { id: 'connect', label: 'Connect & Files' },
    { id: 'jog', label: 'Jog & Spindle' },
    { id: 'probe', label: 'Probe & Config' },
  ];
  return (
    <div className="cam-seg" style={{ marginTop: 6 }}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`cam-seg__btn${props.tab === t.id ? ' cam-seg__btn--on' : ''}`}
          data-testid={`cam-v4-tab-${t.id}`}
          onClick={() => {
            props.onChange(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function ConnectTransportFields(props: {
  readonly transport: MachineTransportKind;
  readonly relayUrl: string;
  readonly wireMode: CarveraWireMode;
  readonly presenceOk: boolean;
  readonly onChangeTransport: (k: MachineTransportKind) => void;
  readonly onChangeRelayUrl: (u: string) => void;
  readonly onChangeWireMode: (w: CarveraWireMode) => void;
  readonly onChangePresence: (v: boolean) => void;
}): ReactElement {
  return (
    <div className="cam-laser-box">
      <div className="dlg-row">
        <span className="dlg-row__label">Transport</span>
        <select
          className="cam-sel"
          data-testid="cam-v4-transport-select"
          value={props.transport}
          onChange={(e) => {
            props.onChangeTransport(e.target.value as MachineTransportKind);
          }}
        >
          <option value="web-serial">USB Web Serial (FT232R {CARVERA_DEFAULT_BAUD})</option>
          <option value="web-usb-ftdi">WebUSB-FTDI Fallback</option>
          <option value="ws-bridge">Wi-Fi WS Relay (:2222 / UDP :3333)</option>
        </select>
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Relay / Host</span>
        <input
          type="text"
          className="cam-inp"
          data-testid="cam-v4-relay-url"
          value={props.relayUrl}
          onChange={(e) => {
            props.onChangeRelayUrl(e.target.value);
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Wire Mode</span>
        <select
          className="cam-sel"
          data-testid="cam-v4-wire-mode"
          value={props.wireMode}
          onChange={(e) => {
            props.onChangeWireMode(e.target.value as CarveraWireMode);
          }}
        >
          <option value="makera">Makera Framed 0x8668 (M485.2)</option>
          <option value="smoothie">Smoothie Text (M485.1)</option>
        </select>
      </div>
      <label className="cam-laser-safety-row" style={{ marginTop: 4 }}>
        <input
          type="checkbox"
          data-testid="cam-v4-presence-chk"
          checked={props.presenceOk}
          onChange={(e) => {
            props.onChangePresence(e.target.checked);
          }}
        />
        <span>Operator at machine (required for Play; never auto-starts)</span>
      </label>
    </div>
  );
}

function ConnectSdFilesBox(props: {
  readonly canSend: boolean;
  readonly canPlay: boolean;
  readonly hasNc: boolean;
  readonly onActionFeedback: (msg: string) => void;
  readonly onDownloadNc: () => void;
}): ReactElement {
  return (
    <div className="cam-laser-box">
      <strong>SD Jobs (/sd/gcodes/ · Direct TCP :{CARVERA_TCP_PORT} via external relay)</strong>
      <div className="cam-summary" data-testid="cam-v4-sd-list">
        part-op1.nc · probing-wcs.nc (Offline .nc fallback active)
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginTop: 6 }}>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-upload-btn"
          disabled={!props.canSend}
          title={
            props.canSend ? 'Upload framed .nc to /sd/gcodes/' : 'Gated OFF (camDirectSend=false)'
          }
          onClick={() => {
            props.onActionFeedback('Framed 0xB0 upload queued to /sd/gcodes/.');
          }}
        >
          Upload
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-play-btn"
          disabled={!props.canPlay}
          title={props.canPlay ? 'Start SD job' : 'Requires presence check + camDirectSend=true'}
          onClick={() => {
            props.onActionFeedback('Started SD job.');
          }}
        >
          Play SD
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-v4-download-nc-btn"
          disabled={!props.hasNc}
          onClick={props.onDownloadNc}
        >
          Save .nc
        </button>
      </div>
    </div>
  );
}

function ControllerTabsContent(props: {
  readonly tab: CarveraControllerTab;
  readonly transport: MachineTransportKind;
  readonly relayUrl: string;
  readonly wireMode: CarveraWireMode;
  readonly presenceOk: boolean;
  readonly directAllowed: boolean;
  readonly halted: boolean;
  readonly motionOk: boolean;
  readonly playOk: boolean;
  readonly hasNc: boolean;
  readonly onChangeTransport: (k: MachineTransportKind) => void;
  readonly onChangeRelayUrl: (u: string) => void;
  readonly onChangeWireMode: (w: CarveraWireMode) => void;
  readonly onChangePresence: (v: boolean) => void;
  readonly onFeedback: (msg: string) => void;
  readonly onDownloadNc: () => void;
}): ReactElement {
  if (props.tab === 'connect') {
    return (
      <div data-testid="cam-v4-connect-tab">
        <ConnectTransportFields
          transport={props.transport}
          relayUrl={props.relayUrl}
          wireMode={props.wireMode}
          presenceOk={props.presenceOk}
          onChangeTransport={props.onChangeTransport}
          onChangeRelayUrl={props.onChangeRelayUrl}
          onChangeWireMode={props.onChangeWireMode}
          onChangePresence={props.onChangePresence}
        />
        <ConnectSdFilesBox
          canSend={props.directAllowed && !props.halted}
          canPlay={props.playOk}
          hasNc={props.hasNc}
          onActionFeedback={props.onFeedback}
          onDownloadNc={props.onDownloadNc}
        />
      </div>
    );
  }
  if (props.tab === 'jog') {
    return <CarveraJogSpindleTab controlsEnabled={props.motionOk} onSend={props.onFeedback} />;
  }
  return <CarveraProbeSettingsTab controlsEnabled={props.motionOk} onSend={props.onFeedback} />;
}

function ControllerFooter(props: {
  readonly directAllowed: boolean;
  readonly feedback: string | null;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <>
      {!props.directAllowed ? (
        <div className="cam-warn-bar" data-testid="cam-v4-direct-gated-note">
          Machine control &amp; direct send gated OFF (<code>camDirectSend=false</code>) until
          verified on real hardware.
        </div>
      ) : null}
      {props.feedback ? (
        <div className="cam-summary" data-testid="cam-v4-feedback">
          {props.feedback}
        </div>
      ) : null}
      <div className="dlg-btns" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-v4-close"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </>
  );
}

function computeMotionGates(
  directAllowed: boolean,
  presenceConfirmed: boolean,
  status: CarveraStatusReport,
): { readonly motionOk: boolean; readonly playOk: boolean } {
  const motionOk = canExecuteMachineMotion({
    directSendAllowed: directAllowed,
    presenceConfirmed,
    status,
  }).ok;
  const playOk = canExecuteMachineMotion({
    directSendAllowed: directAllowed,
    presenceConfirmed,
    status,
    requirePresence: true,
  }).ok;
  return { motionOk, playOk };
}

function CamCarveraSimulatedPanel(props: {
  readonly hasNc: boolean;
  readonly onDownloadNc: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const cardRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<CarveraControllerTab>('connect');
  const [transport, setTransport] = useState<MachineTransportKind>('web-serial');
  const [relayUrl, setRelayUrl] = useState('ws://localhost:8222');
  const [wireMode, setWireMode] = useState<CarveraWireMode>('makera');
  const [presenceOk, setPresenceOk] = useState(false);
  const [status, setStatus] = useState<CarveraStatusReport>(DEFAULT_STATUS);
  const [feedback, setFeedback] = useState<string | null>(null);
  useDialogAutoFocus(cardRef);

  const directAllowed = isCarveraControlAllowed();
  const { motionOk, playOk } = computeMotionGates(directAllowed, presenceOk, status);

  function applyEmergencyAction(state: string, halted: boolean, msg: string): void {
    setStatus((s) => ({ ...s, state, halted }));
    setFeedback(msg);
  }

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Carvera Air Controller"
      className="dlg-card cam-card cam-card--v1"
      data-testid="cam-v4-controller-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, false, props.onClose);
      }}
    >
      <div className="dlg-hdr">
        <span className="dlg-hdr__dot" />
        Carvera Air Controller (v4)
      </div>
      <ControllerStatusAndEmergencyBar
        status={status}
        onHold={() => {
          applyEmergencyAction('Hold', false, 'Feed Hold (!) armed.');
        }}
        onStop={() => {
          applyEmergencyAction('Alarm', true, 'Reset / Stop (0x18) latched.');
        }}
        onUnlock={() => {
          applyEmergencyAction('Idle', false, 'Unlocked ($X).');
        }}
      />
      <ControllerTabBar tab={tab} onChange={setTab} />
      <ControllerTabsContent
        tab={tab}
        transport={transport}
        relayUrl={relayUrl}
        wireMode={wireMode}
        presenceOk={presenceOk}
        directAllowed={directAllowed}
        halted={status.halted}
        motionOk={motionOk}
        playOk={playOk}
        hasNc={props.hasNc}
        onChangeTransport={setTransport}
        onChangeRelayUrl={setRelayUrl}
        onChangeWireMode={setWireMode}
        onChangePresence={setPresenceOk}
        onFeedback={setFeedback}
        onDownloadNc={props.onDownloadNc}
      />
      <ControllerFooter directAllowed={directAllowed} feedback={feedback} onClose={props.onClose} />
    </div>
  );
}

/** CAM v4 Carvera Air controller: live link behind `carveraLink`, simulated panel otherwise. */
export function CamCarveraControllerPanel(props: {
  readonly hasNc: boolean;
  readonly ncText?: string | null | undefined;
  readonly projectName?: string | undefined;
  readonly onDownloadNc: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return isFeatureEnabled('carveraLink') ? (
    <CamCarveraLivePanel {...props} />
  ) : (
    <CamCarveraSimulatedPanel
      hasNc={props.hasNc}
      onDownloadNc={props.onDownloadNc}
      onClose={props.onClose}
    />
  );
}
