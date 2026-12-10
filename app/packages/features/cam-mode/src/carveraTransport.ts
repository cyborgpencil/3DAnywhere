import { isFeatureEnabled } from '@3da/core';
import {
  MAKERA_FRAME_TYPE,
  canExecuteMachineMotion,
  encodeMakeraFrame,
  escapeSmoothiePath,
  type CarveraStatusReport,
} from './carveraProtocol';

export type MachineTransportKind = 'web-serial' | 'web-usb-ftdi' | 'ws-bridge';
export type CarveraWireMode = 'makera' | 'smoothie';

export type MachineTransport = {
  readonly kind: MachineTransportKind;
  readonly open: () => Promise<void>;
  readonly close: () => Promise<void>;
  readonly write: (bytes: Uint8Array) => Promise<void>;
  readonly onBytes: (cb: (bytes: Uint8Array) => void) => () => void;
};

/** Direct machine control & upload stays OFF by default until verified on physical Carvera Air. */
export function isCarveraControlAllowed(): boolean {
  return isFeatureEnabled('camDirectSend');
}

export type CarveraSdUploadResult = {
  readonly ok: boolean;
  readonly chunksSent: number;
  readonly remotePath: string;
  readonly message: string;
};

const TEXT_ENCODER = new TextEncoder();

/** Clean-room controller client working over USB Serial, WebUSB-FTDI, or external WS relay. */
export class CarveraControllerClient {
  readonly autoStartOnReconnect = false;

  constructor(
    private readonly transport: MachineTransport,
    private wireMode: CarveraWireMode = 'makera',
  ) {}

  setWireMode(mode: CarveraWireMode): void {
    this.wireMode = mode;
  }

  async sendRealtime(byte: number): Promise<void> {
    const payload = new Uint8Array([byte & 0xff]);
    const bytes =
      this.wireMode === 'makera' ? encodeMakeraFrame(MAKERA_FRAME_TYPE.REALTIME, payload) : payload;
    await this.transport.write(bytes);
  }

  async sendFeedHold(): Promise<void> {
    await this.sendRealtime(0x21);
  }

  async sendEmergencyStop(): Promise<void> {
    await this.sendRealtime(0x18);
  }

  async sendCommand(
    line: string,
    status: CarveraStatusReport,
    presenceConfirmed = false,
  ): Promise<boolean> {
    const guard = canExecuteMachineMotion({
      directSendAllowed: isCarveraControlAllowed(),
      presenceConfirmed,
      status,
    });
    if (!guard.ok) return false;
    const raw = TEXT_ENCODER.encode(this.wireMode === 'makera' ? line.trim() : `${line.trim()}\n`);
    const bytes =
      this.wireMode === 'makera' ? encodeMakeraFrame(MAKERA_FRAME_TYPE.COMMAND, raw) : raw;
    await this.transport.write(bytes);
    return true;
  }

  async playSdFile(
    remotePath: string,
    status: CarveraStatusReport,
    presenceConfirmed: boolean,
  ): Promise<{ readonly ok: boolean; readonly message: string }> {
    const guard = canExecuteMachineMotion({
      directSendAllowed: isCarveraControlAllowed(),
      presenceConfirmed,
      status,
      requirePresence: true,
    });
    if (!guard.ok) return { ok: false, message: guard.reason ?? 'Blocked.' };
    const clean = this.wireMode === 'smoothie' ? escapeSmoothiePath(remotePath) : remotePath;
    const raw = TEXT_ENCODER.encode(`play ${clean}`);
    const bytes =
      this.wireMode === 'makera'
        ? encodeMakeraFrame(MAKERA_FRAME_TYPE.COMMAND, raw)
        : TEXT_ENCODER.encode(`play ${clean}\n`);
    await this.transport.write(bytes);
    return { ok: true, message: `Started SD job ${remotePath}` };
  }

  async uploadFramedFile(args: {
    readonly remotePath: string;
    readonly content: string;
    readonly chunkBytes?: number | undefined;
  }): Promise<CarveraSdUploadResult> {
    if (!isCarveraControlAllowed()) {
      return {
        ok: false,
        chunksSent: 0,
        remotePath: args.remotePath,
        message: 'Direct upload gated OFF (camDirectSend=false). Use offline .nc export.',
      };
    }
    const payload = TEXT_ENCODER.encode(args.content);
    const step = Math.max(128, Math.min(8192, args.chunkBytes ?? 128));
    await this.transport.write(
      encodeMakeraFrame(
        MAKERA_FRAME_TYPE.FILE_START,
        TEXT_ENCODER.encode(`upload ${args.remotePath}`),
      ),
    );
    await this.transport.write(
      encodeMakeraFrame(
        MAKERA_FRAME_TYPE.FILE_MD5,
        TEXT_ENCODER.encode(`len:${String(payload.length)}`),
      ),
    );
    let sent = 0;
    for (let idx = 0; idx * step < payload.length; idx += 1) {
      const slice = payload.subarray(idx * step, (idx + 1) * step);
      const chunk = new Uint8Array(4 + slice.length);
      new DataView(chunk.buffer).setUint32(0, idx, false);
      chunk.set(slice, 4);
      await this.transport.write(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_DATA, chunk));
      sent += 1;
    }
    await this.transport.write(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_END, new Uint8Array(0)));
    return {
      ok: true,
      chunksSent: sent,
      remotePath: args.remotePath,
      message: `Uploaded ${args.remotePath}`,
    };
  }
}
