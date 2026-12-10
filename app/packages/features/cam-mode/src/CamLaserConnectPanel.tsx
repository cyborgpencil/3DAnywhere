import { useState, type ReactElement } from 'react';
import type { CamPostFlavor } from '@3da/core';
import { hasWebSerialApi } from './camSerialTransport';
import {
  XTOOL_D1_BAUD_RATE,
  XTOOL_D1_HTTP_PORT,
  XTOOL_D1_WS_PORT,
  defaultLaserSafetyChecklist,
  isLaserDirectSendAllowed,
  parseXtoolStatusMessage,
  sendLaserEmergencyCommand,
  uploadToXtoolWifi,
  validateLaserSafetyChecklist,
  type LaserSafetyChecklist,
} from './camLaserConnect';
import './camMode.css';

export type CamLaserConnectPanelProps = {
  readonly machine: CamPostFlavor;
  readonly gcodeText: string | null;
  readonly frameGcodeText: string | null;
  readonly lastExportLabel: string | null;
  readonly onDownloadTmpGcode: () => void;
  readonly onDownloadFrameGcode: () => void;
};

function LaserSafetyChecklistBox(props: {
  readonly safety: LaserSafetyChecklist;
  readonly onChange: (next: LaserSafetyChecklist) => void;
}): ReactElement {
  const items: ReadonlyArray<{
    readonly key: keyof LaserSafetyChecklist;
    readonly testId: string;
    readonly label: string;
  }> = [
    { key: 'atMachine', testId: 'cam-laser-chk-machine', label: 'Operator physically at machine' },
    { key: 'enclosureClosed', testId: 'cam-laser-chk-enclosure', label: 'Enclosure closed' },
    { key: 'exhaustOn', testId: 'cam-laser-chk-exhaust', label: 'Exhaust / vent running' },
    { key: 'gogglesOn', testId: 'cam-laser-chk-goggles', label: '450 nm safety goggles on' },
  ];
  return (
    <div className="cam-laser-safety" data-testid="cam-laser-safety-box">
      <strong>Laser Safety Prompt (Never cut PVC/vinyl; physical start required)</strong>
      {items.map((item) => (
        <label key={item.key} className="cam-laser-safety-row">
          <input
            type="checkbox"
            data-testid={item.testId}
            checked={props.safety[item.key]}
            onChange={(e) => {
              props.onChange({ ...props.safety, [item.key]: e.target.checked });
            }}
          />
          <span>{item.label}</span>
        </label>
      ))}
    </div>
  );
}

function LaserStopAndStatusBar(props: {
  readonly statusRaw: string;
  readonly machine: CamPostFlavor;
  readonly onHold: () => void;
  readonly onStop: () => void;
}): ReactElement {
  const parsedStatus = parseXtoolStatusMessage(props.statusRaw);
  return (
    <>
      <div className="cam-laser-stopbar">
        <button
          type="button"
          className="dlg-btn cam-laser-hold-btn"
          data-testid="cam-laser-hold-btn"
          onClick={props.onHold}
        >
          Hold (!)
        </button>
        <button
          type="button"
          className="dlg-btn cam-laser-stop-btn"
          data-testid="cam-laser-stop-btn"
          onClick={props.onStop}
        >
          Stop (M22 S2)
        </button>
      </div>
      <div
        className={parsedStatus.alarmCode ? 'cam-warn-bar' : 'cam-summary'}
        data-testid="cam-laser-status-banner"
      >
        <strong>{parsedStatus.raw}</strong> · Machine: {props.machine}
        {parsedStatus.alarmCode ? ' · ALARM DETECTED' : ''}
      </div>
    </>
  );
}

function LaserOfflineTfBox(props: {
  readonly hasGcode: boolean;
  readonly hasFrame: boolean;
  readonly lastExportLabel: string | null;
  readonly onDownloadTmp: () => void;
  readonly onDownloadFrame: () => void;
}): ReactElement {
  return (
    <div className="cam-laser-box">
      <strong>Offline TF Card Fallback (Verified Path)</strong>
      <div>
        Save root <code>tmp.gcode</code> cleanly (verify no stale <code>tmp.gcode</code> remains on
        card; press physical button).
      </div>
      {props.lastExportLabel ? <div>Last export: {props.lastExportLabel}</div> : null}
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-laser-download-tmp-btn"
          disabled={!props.hasGcode}
          onClick={props.onDownloadTmp}
        >
          Download tmp.gcode
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-laser-download-frame-btn"
          disabled={!props.hasFrame}
          onClick={props.onDownloadFrame}
        >
          Frame .gcode
        </button>
      </div>
    </div>
  );
}

function LaserWifiSendBox(props: {
  readonly wifiHost: string;
  readonly onChangeWifiHost: (h: string) => void;
  readonly canWifiSend: boolean;
  readonly hasFrame: boolean;
  readonly tip: string;
  readonly onWifiUpload: (kind: 'job' | 'frame') => void;
}): ReactElement {
  return (
    <div className="cam-laser-box">
      <strong>
        Wi-Fi HTTP :{XTOOL_D1_HTTP_PORT} + WS :{XTOOL_D1_WS_PORT} (No remote auto-start)
      </strong>
      <div className="dlg-row">
        <span className="dlg-row__label">IP / Host</span>
        <input
          type="text"
          className="cam-inp"
          data-testid="cam-laser-wifi-host"
          value={props.wifiHost}
          onChange={(e) => {
            props.onChangeWifiHost(e.target.value);
          }}
        />
      </div>
      <div className="dlg-btns">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-laser-wifi-upload-btn"
          disabled={!props.canWifiSend}
          title={props.tip}
          onClick={() => {
            props.onWifiUpload('job');
          }}
        >
          Upload Wi-Fi
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-laser-wifi-frame-btn"
          disabled={!props.canWifiSend || !props.hasFrame}
          onClick={() => {
            props.onWifiUpload('frame');
          }}
        >
          Frame Wi-Fi
        </button>
      </div>
    </div>
  );
}

function LaserRemoteSendBoxes(props: {
  readonly wifiHost: string;
  readonly onChangeWifiHost: (h: string) => void;
  readonly directAllowed: boolean;
  readonly safetyOk: boolean;
  readonly canWifiSend: boolean;
  readonly hasFrame: boolean;
  readonly canUsbSend: boolean;
  readonly webSerialReady: boolean;
  readonly onWifiUpload: (kind: 'job' | 'frame') => void;
  readonly onUsbClick: () => void;
}): ReactElement {
  const wifiTip = props.directAllowed
    ? props.safetyOk
      ? 'Upload /tmp.gcode to TF card via POST /cnc/data?filetype=1'
      : 'Complete all 4 safety checks first'
    : 'Direct Wi-Fi upload gated OFF (camDirectSend=false)';
  const usbTip = props.directAllowed
    ? props.webSerialReady
      ? 'Stream over CH340 Web Serial (230400 baud)'
      : 'Web Serial API unavailable'
    : 'Direct USB send gated OFF (camDirectSend=false)';
  return (
    <>
      <LaserWifiSendBox
        wifiHost={props.wifiHost}
        onChangeWifiHost={props.onChangeWifiHost}
        canWifiSend={props.canWifiSend}
        hasFrame={props.hasFrame}
        tip={wifiTip}
        onWifiUpload={props.onWifiUpload}
      />
      <div className="cam-laser-box">
        <strong>USB Serial (CH340 1A86:7523 · {XTOOL_D1_BAUD_RATE} baud DTR)</strong>
        <div className="dlg-btns">
          <button
            type="button"
            className="dlg-btn cam-btn--sec"
            data-testid="cam-laser-usb-send-btn"
            disabled={!props.canUsbSend}
            title={usbTip}
            onClick={props.onUsbClick}
          >
            {props.directAllowed ? 'Stream USB' : 'USB Gated (Flag OFF)'}
          </button>
        </div>
      </div>
    </>
  );
}

/** xTool D1 Pro safety gate, Hold/Stop, offline `tmp.gcode` fallback, and gated Wi-Fi / USB send. */
export function CamLaserConnectPanel(props: CamLaserConnectPanelProps): ReactElement {
  const [safety, setSafety] = useState<LaserSafetyChecklist>(() => defaultLaserSafetyChecklist());
  const [wifiHost, setWifiHost] = useState('xtool-d1-pro.local');
  const [statusRaw, setStatusRaw] = useState('ok:IDLE');
  const [feedback, setFeedback] = useState<string | null>(null);

  const directAllowed = isLaserDirectSendAllowed();
  const safetyOk = validateLaserSafetyChecklist(safety);
  const webSerialReady = hasWebSerialApi();

  const handleEmergency = async (action: 'hold' | 'stop') => {
    const msg = await sendLaserEmergencyCommand({
      action,
      wifiHost: directAllowed ? wifiHost : null,
    });
    setStatusRaw(action === 'hold' ? 'ok:PAUSING' : 'WORK_STOPPED');
    setFeedback(msg);
  };

  const handleWifiUpload = async (kind: 'job' | 'frame') => {
    const gcode = kind === 'frame' ? props.frameGcodeText : props.gcodeText;
    if (!gcode) return;
    try {
      const res = await uploadToXtoolWifi({ host: wifiHost, gcodeText: gcode, kind, safety });
      setFeedback(res.message);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Wi-Fi upload failed.');
    }
  };

  return (
    <div data-testid="cam-laser-connect-panel">
      <LaserSafetyChecklistBox safety={safety} onChange={setSafety} />
      <LaserStopAndStatusBar
        statusRaw={statusRaw}
        machine={props.machine}
        onHold={() => {
          void handleEmergency('hold');
        }}
        onStop={() => {
          void handleEmergency('stop');
        }}
      />
      <LaserOfflineTfBox
        hasGcode={Boolean(props.gcodeText)}
        hasFrame={Boolean(props.frameGcodeText)}
        lastExportLabel={props.lastExportLabel}
        onDownloadTmp={props.onDownloadTmpGcode}
        onDownloadFrame={props.onDownloadFrameGcode}
      />
      <LaserRemoteSendBoxes
        wifiHost={wifiHost}
        onChangeWifiHost={setWifiHost}
        directAllowed={directAllowed}
        safetyOk={safetyOk}
        canWifiSend={directAllowed && safetyOk && Boolean(props.gcodeText)}
        hasFrame={Boolean(props.frameGcodeText)}
        canUsbSend={directAllowed && webSerialReady && safetyOk && Boolean(props.gcodeText)}
        webSerialReady={webSerialReady}
        onWifiUpload={(k) => {
          void handleWifiUpload(k);
        }}
        onUsbClick={() => {
          setFeedback('Select CH340 230400 baud port to stream.');
        }}
      />
      {!directAllowed ? (
        <div className="cam-warn-bar" data-testid="cam-laser-direct-gated-note">
          Direct USB &amp; Wi-Fi send disabled by default (<code>camDirectSend=false</code>) until
          verified on xTool D1 Pro hardware.
        </div>
      ) : null}
      {feedback ? (
        <div className="cam-summary" data-testid="cam-laser-connect-feedback">
          {feedback}
        </div>
      ) : null}
    </div>
  );
}
