import { isFeatureEnabled } from '@3da/core';
import {
  MAKERA_FRAME_TYPE,
  canExecuteMachineMotion,
  encodeMakeraFrame,
  escapeCarveraPath,
  type CarveraStatusReport,
} from './carveraProtocol';
import {
  type CarveraTransferProgress,
  type CarveraTransferResult,
  uploadCarveraFile,
} from './carveraTransfer';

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
  readonly transfer?: CarveraTransferResult | undefined;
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
    const clean = escapeCarveraPath(remotePath);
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
    readonly content: string | Uint8Array;
    readonly chunkBytes?: number | undefined;
    readonly useQuickLz?: boolean | undefined;
    readonly timeoutMs?: number | undefined;
    readonly signal?: AbortSignal | undefined;
    readonly onProgress?: ((p: CarveraTransferProgress) => void) | undefined;
  }): Promise<CarveraSdUploadResult> {
    if (!isCarveraControlAllowed()) {
      return {
        ok: false,
        chunksSent: 0,
        remotePath: args.remotePath,
        message: 'Direct upload gated OFF (camDirectSend=false). Use offline .nc export.',
      };
    }
    const transfer = await uploadCarveraFile({
      transport: this.transport,
      wireMode: this.wireMode,
      remotePath: args.remotePath,
      content: args.content,
      useQuickLz: args.useQuickLz,
      chunkBytes: args.chunkBytes,
      timeoutMs: args.timeoutMs,
      signal: args.signal,
      onProgress: args.onProgress,
    });
    return {
      ok: transfer.ok,
      chunksSent: transfer.packetsSent,
      remotePath: transfer.remotePath,
      message: transfer.message,
      transfer,
    };
  }
}
