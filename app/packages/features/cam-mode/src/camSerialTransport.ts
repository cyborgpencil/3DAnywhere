import { isFeatureEnabled } from '@3da/core';

export const XMODEM_128_PAYLOAD_BYTES = 128;
export const XMODEM_8K_PAYLOAD_BYTES = 8192;
export const XMODEM_SOH = 0x01;
export const XMODEM_STX = 0x02;
export const XMODEM_EOT = 0x04;
export const XMODEM_ACK = 0x06;
export const XMODEM_NAK = 0x15;
export const XMODEM_CAN = 0x18;
export const XMODEM_SUB = 0x1a;
export const XMODEM_CRC_C = 0x43;

export type CamSerialPortLike = {
  readonly write: (data: Uint8Array) => Promise<void>;
  readonly readByte: (timeoutMs?: number) => Promise<number | null>;
  readonly sendCommand?: ((line: string) => Promise<void>) | undefined;
};

export type XmodemUploadResult = {
  readonly ok: boolean;
  readonly blocksSent: number;
  readonly bytesSent: number;
  readonly remotePath: string;
  readonly message: string;
};

/** Computes CRC-16/CCITT (poly 0x1021, init 0x0000) used by Carvera XMODEM-CRC transfers. */
export function crc16Ccitt(bytes: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= (bytes[i] ?? 0) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

/** Encodes one XMODEM-CRC packet (`SOH` 128 B or `STX` 8192 B, seq, ~seq, `0x1A` pad, CRC16). */
export function encodeXmodemPacket(
  blockNum: number,
  payloadSlice: Uint8Array,
  blockBytes: 128 | 8192 = XMODEM_8K_PAYLOAD_BYTES,
): Uint8Array {
  const packet = new Uint8Array(3 + blockBytes + 2);
  const seq = blockNum & 0xff;
  packet[0] = blockBytes === XMODEM_128_PAYLOAD_BYTES ? XMODEM_SOH : XMODEM_STX;
  packet[1] = seq;
  packet[2] = 0xff - seq;
  packet.fill(XMODEM_SUB, 3, 3 + blockBytes);
  const copyLen = Math.min(blockBytes, payloadSlice.length);
  packet.set(payloadSlice.subarray(0, copyLen), 3);
  const crc = crc16Ccitt(packet.subarray(3, 3 + blockBytes));
  packet[3 + blockBytes] = (crc >> 8) & 0xff;
  packet[3 + blockBytes + 1] = crc & 0xff;
  return packet;
}

/** Encodes a single 8 KB XMODEM-CRC packet (`STX`, block#, ~block#, 8192B padded payload, CRC16). */
export function encodeXmodem8kPacket(blockNum: number, payloadSlice: Uint8Array): Uint8Array {
  return encodeXmodemPacket(blockNum, payloadSlice, XMODEM_8K_PAYLOAD_BYTES);
}

/** Checks whether Web Serial API is exposed in the current browser runtime. */
export function hasWebSerialApi(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serial' in navigator &&
    typeof (navigator as { serial?: { requestPort?: unknown } }).serial?.requestPort === 'function'
  );
}

/**
 * Direct USB send remains disabled by default until verified end-to-end on Android Chrome + Carvera Air.
 * Override only via explicit `?flag-camDirectSend=1` test/hardware gate.
 */
export function isDirectUsbSendAllowed(): boolean {
  return isFeatureEnabled('camDirectSend') && hasWebSerialApi();
}

/** Uploads an `.nc` text payload over a `CamSerialPortLike` stream using XMODEM-8K framing. */
export async function uploadFileXmodem8k(args: {
  readonly port: CamSerialPortLike;
  readonly remotePath: string;
  readonly content: string;
  readonly onProgress?: ((doneBlocks: number, totalBlocks: number) => void) | undefined;
}): Promise<XmodemUploadResult> {
  const bytes = new TextEncoder().encode(args.content);
  const totalBlocks = Math.max(1, Math.ceil(bytes.length / XMODEM_8K_PAYLOAD_BYTES));
  if (args.port.sendCommand) {
    await args.port.sendCommand(`upload ${args.remotePath}`);
  }
  for (let b = 0; b < totalBlocks; b += 1) {
    const start = b * XMODEM_8K_PAYLOAD_BYTES;
    const slice = bytes.subarray(start, start + XMODEM_8K_PAYLOAD_BYTES);
    const packet = encodeXmodem8kPacket(b + 1, slice);
    let acknowledged = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await args.port.write(packet);
      const reply = await args.port.readByte(5000);
      if (reply === XMODEM_ACK) {
        acknowledged = true;
        break;
      }
      if (reply !== XMODEM_NAK && reply !== null) {
        return {
          ok: false,
          blocksSent: b,
          bytesSent: start,
          remotePath: args.remotePath,
          message: `Unexpected XMODEM byte 0x${reply.toString(16)} at block ${String(b + 1)}`,
        };
      }
    }
    if (!acknowledged) {
      return {
        ok: false,
        blocksSent: b,
        bytesSent: start,
        remotePath: args.remotePath,
        message: `XMODEM upload timed out / NAK at block ${String(b + 1)}`,
      };
    }
    args.onProgress?.(b + 1, totalBlocks);
  }
  await args.port.write(new Uint8Array([XMODEM_EOT]));
  await args.port.readByte(2000);
  return {
    ok: true,
    blocksSent: totalBlocks,
    bytesSent: bytes.length,
    remotePath: args.remotePath,
    message: `Uploaded ${String(bytes.length)} B (${String(totalBlocks)} blocks) to ${args.remotePath}`,
  };
}
