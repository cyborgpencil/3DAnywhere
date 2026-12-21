import { XTOOL_D1_BAUD_RATE } from './camLaserConnect';
import { XTOOL_UNSUPPORTED_BROWSER_NOTE, type XtoolUsbDetectResult } from './camLaserDetect';

export function initialDetectState(webSerialReady: boolean): XtoolUsbDetectResult {
  if (!webSerialReady) {
    return {
      status: 'unsupported',
      firmwareVersion: null,
      machineState: null,
      rawGreeting: null,
      portLabel: null,
      message: 'Web Serial unavailable in this browser.',
      hint: XTOOL_UNSUPPORTED_BROWSER_NOTE,
      queriesSent: [],
    };
  }
  return {
    status: 'unchecked',
    firmwareVersion: null,
    machineState: null,
    rawGreeting: null,
    portLabel: null,
    message: 'Unchecked — click Detect D1 (USB) to probe over Web Serial.',
    hint: `Filters CH340 (1A86:7523), opens at ${String(XTOOL_D1_BAUD_RATE)} baud (DTR ON), then closes cleanly.`,
    queriesSent: [],
  };
}

export function makeDetectingState(): XtoolUsbDetectResult {
  return {
    status: 'detecting',
    firmwareVersion: null,
    machineState: null,
    rawGreeting: null,
    portLabel: null,
    message: 'Detecting D1 Pro…',
    hint: `Opening CH340 at ${String(XTOOL_D1_BAUD_RATE)} baud (8N1, DTR ON)…`,
    queriesSent: [],
  };
}

export function formatDetectButtonLabel(status: XtoolUsbDetectResult['status']): string {
  switch (status) {
    case 'detecting':
      return 'Detecting…';
    case 'detected':
      return 'Re-check D1 (USB)';
    case 'port-busy':
    case 'timeout':
    case 'error':
      return 'Retry Detect D1 (USB)';
    case 'unsupported':
      return 'Detect D1 (USB) — Unavailable';
    default:
      return 'Detect D1 (USB)';
  }
}

export function formatStatusBannerFromDetect(res: XtoolUsbDetectResult): string {
  switch (res.status) {
    case 'detecting':
      return 'Detecting USB…';
    case 'detected': {
      const state = res.machineState ?? 'IDLE';
      const ver = res.firmwareVersion ? ` · D1Pro v${res.firmwareVersion}` : '';
      return `ok:${state}${ver}`;
    }
    case 'port-busy':
      return 'USB Error: Port busy';
    case 'timeout':
      return 'USB Error: No reply';
    case 'error':
      return 'USB Error';
    case 'unsupported':
      return 'Unsupported browser';
    default:
      return 'Unchecked';
  }
}
