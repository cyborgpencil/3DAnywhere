import { isFeatureEnabled } from '@3da/core';
import type { CamSerialPortLike } from './camSerialTransport';

export const XTOOL_D1_USB_VENDOR_ID = 0x1a86;
export const XTOOL_D1_USB_PRODUCT_ID = 0x7523;
export const XTOOL_D1_BAUD_RATE = 230400;
export const XTOOL_D1_HTTP_PORT = 8080;
export const XTOOL_D1_WS_PORT = 8081;

export type LaserSafetyChecklist = {
  readonly atMachine: boolean;
  readonly enclosureClosed: boolean;
  readonly exhaustOn: boolean;
  readonly gogglesOn: boolean;
};

export type XtoolMachineState =
  | 'UNCHECKED'
  | 'IDLE'
  | 'WORKING_ONLINE'
  | 'WORKING_ONLINE_READY'
  | 'WORKING_OFFLINE'
  | 'WORKING_FRAMING'
  | 'PAUSING'
  | 'WORK_STOPPED'
  | 'ERROR';

export type XtoolStatusSnapshot = {
  readonly state: XtoolMachineState;
  readonly raw: string;
  readonly alarmCode: string | null;
};

export function defaultLaserSafetyChecklist(): LaserSafetyChecklist {
  return {
    atMachine: false,
    enclosureClosed: false,
    exhaustOn: false,
    gogglesOn: false,
  };
}

/** True only when all 4 physical-operator safety checks are ticked. */
export function validateLaserSafetyChecklist(c: LaserSafetyChecklist): boolean {
  return c.atMachine && c.enclosureClosed && c.exhaustOn && c.gogglesOn;
}

/** Direct USB/Wi-Fi machine send stays OFF by default until verified on real xTool D1 Pro hardware. */
export function isLaserDirectSendAllowed(): boolean {
  return isFeatureEnabled('camDirectSend');
}

/** Parses status messages pushed from `ws://<ip>:8081/` or HTTP status checks. */
export function parseXtoolStatusMessage(raw: string): XtoolStatusSnapshot {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || /^unchecked$/i.test(trimmed)) {
    return { state: 'UNCHECKED', raw: trimmed || 'Unchecked', alarmCode: null };
  }
  if (trimmed.startsWith('err:')) {
    return { state: 'ERROR', raw: trimmed, alarmCode: trimmed };
  }
  if (trimmed === 'WORK_STOPPED') {
    return { state: 'WORK_STOPPED', raw: trimmed, alarmCode: null };
  }
  const suffix = trimmed.startsWith('ok:') ? trimmed.slice(3) : trimmed;
  switch (suffix) {
    case 'IDLE':
    case 'WORKING_ONLINE':
    case 'WORKING_ONLINE_READY':
    case 'WORKING_OFFLINE':
    case 'WORKING_FRAMING':
    case 'PAUSING':
      return { state: suffix, raw: trimmed, alarmCode: null };
    default:
      return { state: 'UNCHECKED', raw: trimmed, alarmCode: null };
  }
}

export function normalizeXtoolHost(hostInput: string): string {
  const clean =
    hostInput
      .trim()
      .replace(/^https?:\/\//i, '')
      .split('/')[0] ?? '';
  if (!/^[a-zA-Z0-9.-]+(?::\d+)?$/.test(clean)) {
    throw new Error('Enter a valid IPv4 address or .local hostname for the xTool D1 Pro.');
  }
  const colon = clean.indexOf(':');
  return colon >= 0 ? clean.slice(0, colon) : clean;
}

/**
 * Builds the multipart HTTP upload request for `:8080/cnc/data?filetype=1` (`/tmp.gcode`)
 * or `filetype=0` (`/frame.gcode`). Never generates `GET /read` (remote auto-start forbidden).
 */
export function buildXtoolWifiUploadSpec(args: {
  readonly host: string;
  readonly gcodeText: string;
  readonly kind: 'job' | 'frame';
}): { readonly url: string; readonly filename: string; readonly form: FormData } {
  const host = normalizeXtoolHost(args.host);
  const filetype = args.kind === 'frame' ? 0 : 1;
  const filename = args.kind === 'frame' ? 'frame.gcode' : 'tmp.gcode';
  const form = new FormData();
  form.append('file', new Blob([args.gcodeText], { type: 'text/plain' }), filename);
  return {
    url: `http://${host}:${String(XTOOL_D1_HTTP_PORT)}/cnc/data?filetype=${String(filetype)}`,
    filename,
    form,
  };
}

export function buildXtoolWifiActionUrl(
  hostInput: string,
  action: 'pause' | 'resume' | 'stop',
): string {
  const host = normalizeXtoolHost(hostInput);
  return `http://${host}:${String(XTOOL_D1_HTTP_PORT)}/cnc/data?action=${action}`;
}

export type LaserSendResult = {
  readonly ok: boolean;
  readonly linesSent: number;
  readonly message: string;
};

/**
 * Sends `tmp.gcode` or `frame.gcode` to the xTool D1 Pro Wi-Fi HTTP API using `no-cors` upload.
 * Requires explicit hardware gate `camDirectSend` AND operator safety confirmation; never starts job remotely.
 */
export async function uploadToXtoolWifi(args: {
  readonly host: string;
  readonly gcodeText: string;
  readonly kind: 'job' | 'frame';
  readonly safety: LaserSafetyChecklist;
  readonly fetchFn?: typeof fetch | undefined;
}): Promise<LaserSendResult> {
  if (!isLaserDirectSendAllowed()) {
    return {
      ok: false,
      linesSent: 0,
      message:
        'Direct Wi-Fi upload is gated OFF (camDirectSend=false). Download tmp.gcode instead.',
    };
  }
  if (!validateLaserSafetyChecklist(args.safety)) {
    return {
      ok: false,
      linesSent: 0,
      message: 'Complete all 4 laser safety checks before uploading to the D1 Pro.',
    };
  }
  const spec = buildXtoolWifiUploadSpec({
    host: args.host,
    gcodeText: args.gcodeText,
    kind: args.kind,
  });
  const fetcher = args.fetchFn ?? fetch;
  await fetcher(spec.url, { method: 'POST', mode: 'no-cors', body: spec.form });
  return {
    ok: true,
    linesSent: args.gcodeText.split('\n').length,
    message: `Uploaded ${spec.filename} to ${spec.url}. Press the physical start button on the machine.`,
  };
}

/** Streams laser G-code lines over CH340 Web Serial (230400 baud, send-response wait ok). */
export async function streamLaserGcodeOverSerial(args: {
  readonly port: CamSerialPortLike;
  readonly gcodeText: string;
  readonly safety: LaserSafetyChecklist;
}): Promise<LaserSendResult> {
  if (!isLaserDirectSendAllowed()) {
    return {
      ok: false,
      linesSent: 0,
      message:
        'Direct USB streaming is gated OFF (camDirectSend=false). Download tmp.gcode for TF card.',
    };
  }
  if (!validateLaserSafetyChecklist(args.safety)) {
    return {
      ok: false,
      linesSent: 0,
      message: 'Complete all 4 laser safety checks before streaming to the D1 Pro.',
    };
  }
  const enc = new TextEncoder();
  const lines = args.gcodeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith(';'));
  for (const line of lines) {
    if (args.port.sendCommand) {
      await args.port.sendCommand(line);
    } else {
      await args.port.write(enc.encode(`${line}\n`));
    }
  }
  return {
    ok: true,
    linesSent: lines.length,
    message: `Streamed ${String(lines.length)} G-code lines at ${String(XTOOL_D1_BAUD_RATE)} baud.`,
  };
}

/** Immediate Feed Hold (`!`) or Stop (`0x18` + `M22 S2` + `M5`) commands — always available regardless of send gate. */
export async function sendLaserEmergencyCommand(args: {
  readonly action: 'hold' | 'stop';
  readonly port?: CamSerialPortLike | null | undefined;
  readonly wifiHost?: string | null | undefined;
  readonly fetchFn?: typeof fetch | undefined;
}): Promise<string> {
  if (args.port) {
    const payload = args.action === 'hold' ? new Uint8Array([0x21]) : new Uint8Array([0x18]);
    await args.port.write(payload);
    if (args.action === 'stop') {
      await args.port.write(new TextEncoder().encode('M22 S2\nM5\n'));
    }
    return args.action === 'hold'
      ? 'Sent serial Feed Hold (!).'
      : 'Sent serial Cancel (0x18 + M22 S2).';
  }
  if (args.wifiHost && args.wifiHost.trim().length > 0) {
    const url = buildXtoolWifiActionUrl(args.wifiHost, args.action === 'hold' ? 'pause' : 'stop');
    await (args.fetchFn ?? fetch)(url, { method: 'GET', mode: 'no-cors' });
    return args.action === 'hold' ? `Sent Wi-Fi pause (${url}).` : `Sent Wi-Fi stop (${url}).`;
  }
  return args.action === 'hold'
    ? 'Hold command armed (! / /cnc/data?action=pause).'
    : 'Stop command armed (0x18 + M22 S2 / /cnc/data?action=stop).';
}
