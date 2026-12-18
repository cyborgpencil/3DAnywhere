import type { ReactElement } from 'react';
import { CamCarveraLiveSdSection } from './CamCarveraLiveSdSection';
import { CamCarveraWifiSection } from './CamCarveraWifiSection';
import type { CarveraHandshakeStepId, CarveraLinkSnapshot, CarveraStepState } from './carveraLink';
import type { CarveraPlayPresenceChecklist } from './carveraTransfer';
import type { CarveraWireMode, MachineTransportKind } from './carveraTransport';
import type { UseCarveraWifi } from './useCarveraWifi';
import './camMode.css';

export type CarveraConnectForm = {
  readonly transport: MachineTransportKind;
  readonly useMock: boolean;
  readonly boost: boolean;
  readonly wireMode: 'auto' | CarveraWireMode;
};

export const DEFAULT_CONNECT_FORM: CarveraConnectForm = {
  transport: 'web-serial',
  useMock: false,
  boost: false,
  wireMode: 'auto',
};

const STEP_LABELS: ReadonlyArray<readonly [CarveraHandshakeStepId, string]> = [
  ['port', 'Port open, 115200 8N1, no flow control'],
  ['dtr', 'DTR low, wait 0.5 s, flush, DTR high, send newline'],
  ['protocol', 'Protocol probe: echo echo (3 tries), then makera or smoothie'],
  ['identity', 'Read model + version, start ? status polling'],
];

function mark(state: CarveraStepState): string {
  if (state === 'done') return '[x]';
  return state === 'active' ? '[>]' : '[ ]';
}

function ConnectionSteps(props: { readonly snap: CarveraLinkSnapshot }): ReactElement {
  return (
    <div className="cam-laser-box" data-testid="cam-v4-steps">
      <strong>Connection steps</strong>
      {STEP_LABELS.map(([id, label]) => (
        <div key={id} className="cam-step" data-step-state={props.snap.steps[id]}>
          <code>{mark(props.snap.steps[id])}</code> {label}
        </div>
      ))}
    </div>
  );
}

function PollingInfo(props: {
  readonly snap: CarveraLinkSnapshot;
  readonly nowMs: number;
}): ReactElement {
  const last = props.snap.lastReplyAt;
  const age = last === null ? null : Math.max(0, props.nowMs - last);
  return (
    <div className="cam-laser-box" data-testid="cam-v4-poll-info">
      <strong>Status polling (?)</strong>
      <div>
        Rate: 5 per second · Last reply: {age === null ? 'none yet' : `${String(age)} ms ago`}
      </div>
      <div>
        {props.snap.pollingPaused
          ? 'Polling PAUSED during active file transfer.'
          : 'Tolerant parser for firmware 2.2.0c and 2.3.0c status lines. Never auto-starts a job.'}
      </div>
    </div>
  );
}

function ConnectOptions(props: {
  readonly form: CarveraConnectForm;
  readonly locked: boolean;
  readonly onForm: (patch: Partial<CarveraConnectForm>) => void;
}): ReactElement {
  const { form } = props;
  const isSerial = form.transport === 'web-serial';
  return (
    <>
      {isSerial ? (
        <label className="cam-laser-safety-row">
          <input
            type="checkbox"
            data-testid="cam-v4-boost-chk"
            checked={form.boost}
            disabled={props.locked}
            onChange={(e) => {
              props.onForm({ boost: e.target.checked });
            }}
          />
          <span>Boost to 1.5 Mbaud after connect (firmware 2.1.0c or newer)</span>
        </label>
      ) : null}
      <div className="dlg-row">
        <span className="dlg-row__label">Wire mode</span>
        <select
          className="cam-sel"
          data-testid="cam-v4-wire-mode"
          value={form.wireMode}
          disabled={props.locked}
          onChange={(e) => {
            props.onForm({ wireMode: e.target.value as CarveraConnectForm['wireMode'] });
          }}
        >
          <option value="auto">Autodetect (echo echo)</option>
          <option value="makera">Makera Framed 0x8668 (M485.2)</option>
          <option value="smoothie">Smoothie Text (M485.1)</option>
        </select>
      </div>
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-mock-chk"
          checked={form.useMock}
          disabled={props.locked}
          onChange={(e) => {
            props.onForm({ useMock: e.target.checked });
          }}
        />
        <span>Mock Carvera (CI and offline demo, no hardware)</span>
      </label>
    </>
  );
}

type ConnectTabProps = {
  readonly snap: CarveraLinkSnapshot;
  readonly nowMs: number;
  readonly portLabel: string | null;
  readonly notice: string | null;
  readonly form: CarveraConnectForm;
  readonly hasNc: boolean;
  readonly ncText?: string | null | undefined;
  readonly projectName?: string | undefined;
  readonly directAllowed: boolean;
  readonly wifiBridgeAllowed: boolean;
  readonly wifi: UseCarveraWifi;
  readonly onForm: (patch: Partial<CarveraConnectForm>) => void;
  readonly onConnect: () => void;
  readonly onDisconnect: () => void;
  readonly onSwitchMachine: () => void;
  readonly onChoosePort: () => void;
  readonly onDownloadNc: () => void;
  readonly onListSd: () => void;
  readonly onUploadSd: (remotePath: string, content: string, useQuickLz: boolean) => void;
  readonly onCancelUpload: () => void;
  readonly onDeleteSd: (remotePath: string) => void;
  readonly onPlaySd: (remotePath: string, checklist: CarveraPlayPresenceChecklist) => void;
};

function TransportBox(props: ConnectTabProps): ReactElement {
  const { snap, form } = props;
  const live = snap.state === 'connected' || snap.state === 'connecting';
  const retry = snap.state === 'lost' || snap.state === 'error';
  const isWifi = form.transport === 'ws-bridge';
  const selectedBusy = isWifi && props.wifi.resolvedTarget()?.busy === true;
  const wifiBlocked = isWifi && (!props.wifiBridgeAllowed || selectedBusy);
  return (
    <div className="cam-laser-box">
      <div className="dlg-row">
        <span className="dlg-row__label">Transport</span>
        <select
          className="cam-sel"
          data-testid="cam-v4-transport-select"
          value={form.transport}
          disabled={live}
          onChange={(e) => {
            props.onForm({ transport: e.target.value as MachineTransportKind });
          }}
        >
          <option value="web-serial">USB Web Serial (FT232R 115200)</option>
          <option value="web-usb-ftdi">WebUSB-FTDI Fallback</option>
          <option value="ws-bridge">Wi-Fi Bridge (TCP :2222 / UDP :3333)</option>
        </select>
      </div>
      {!isWifi ? (
        <div className="cam-summary" data-testid="cam-v4-port-label">
          Port:{' '}
          {form.useMock
            ? 'Mock Carvera'
            : (props.portLabel ?? 'not chosen yet (the browser asks on Connect)')}
        </div>
      ) : null}
      <div className="cam-estop-row">
        {!isWifi ? (
          <button
            type="button"
            className="dlg-btn cam-btn--sec"
            data-testid="cam-v4-choose-port-btn"
            disabled={live || form.useMock}
            onClick={props.onChoosePort}
          >
            Choose USB port...
          </button>
        ) : null}
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-disconnect-btn"
          disabled={!live && snap.state !== 'lost'}
          onClick={props.onDisconnect}
        >
          Disconnect
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-v4-connect-btn"
          disabled={snap.state === 'connecting' || snap.state === 'connected' || wifiBlocked}
          onClick={props.onConnect}
        >
          {retry ? 'Reconnect' : 'Connect'}
        </button>
      </div>
      <ConnectOptions form={form} locked={live} onForm={props.onForm} />
    </div>
  );
}

export function LiveConnectTab(props: ConnectTabProps): ReactElement {
  const { snap } = props;
  const problem = snap.error ?? props.notice;
  const isWifi = props.form.transport === 'ws-bridge';
  return (
    <div data-testid="cam-v4-connect-tab">
      <TransportBox {...props} />
      {isWifi ? (
        <CamCarveraWifiSection
          snap={snap}
          nowMs={props.nowMs}
          useMock={props.form.useMock}
          bridgeAllowed={props.wifiBridgeAllowed}
          wifi={props.wifi}
          onSwitchMachine={props.onSwitchMachine}
        />
      ) : null}
      {problem ? (
        <div className="cam-warn-bar" data-testid="cam-v4-link-error">
          {problem}
        </div>
      ) : null}
      {snap.state === 'connected' ? (
        <PollingInfo snap={snap} nowMs={props.nowMs} />
      ) : (
        <ConnectionSteps snap={snap} />
      )}
      <CamCarveraLiveSdSection
        snap={snap}
        hasNc={props.hasNc}
        ncText={props.ncText}
        projectName={props.projectName}
        directAllowed={props.directAllowed}
        onDownloadNc={props.onDownloadNc}
        onListSd={props.onListSd}
        onUploadSd={props.onUploadSd}
        onCancelUpload={props.onCancelUpload}
        onDeleteSd={props.onDeleteSd}
        onPlaySd={props.onPlaySd}
      />
    </div>
  );
}
