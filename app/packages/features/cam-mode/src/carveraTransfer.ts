import { XMODEM_ACK, XMODEM_CAN, XMODEM_EOT, encodeXmodemPacket } from './camSerialTransport';
import { md5Hex } from './carveraMd5';
import {
  MAKERA_FRAME_TYPE,
  type MakeraDecodedFrame,
  encodeMakeraFrame,
  escapeCarveraPath,
} from './carveraProtocol';
import {
  ByteStreamQueue,
  FrameStreamQueue,
  uint32BePayload,
  waitForSmoothieStart,
} from './carveraTransferStreams';
import {
  CARVERA_USB_CHUNK_BYTES,
  CARVERA_WIFI_CHUNK_BYTES,
  type CarveraPlayPresenceChecklist,
  type CarveraSdFileEntry,
  emptyPlayPresenceChecklist,
  encodeQuickLzFrame,
  isPlayPresenceChecklistComplete,
  parseCarveraSdList,
  selectCarveraChunkBytes,
} from './carveraTransferUtils';
import type { CarveraWireMode, MachineTransport } from './carveraTransport';

export {
  CARVERA_USB_CHUNK_BYTES,
  CARVERA_WIFI_CHUNK_BYTES,
  type CarveraPlayPresenceChecklist,
  type CarveraSdFileEntry,
  emptyPlayPresenceChecklist,
  encodeQuickLzFrame,
  isPlayPresenceChecklistComplete,
  parseCarveraSdList,
  selectCarveraChunkBytes,
};

export type CarveraTransferStage =
  'starting' | 'md5' | 'view' | 'data' | 'finishing' | 'done' | 'cancelled' | 'error';

export type CarveraTransferProgress = {
  readonly wireMode: CarveraWireMode;
  readonly remotePath: string;
  readonly chunkBytes: 128 | 8192;
  readonly totalBytes: number;
  readonly sentBytes: number;
  readonly sentPackets: number;
  readonly totalPackets: number;
  readonly retries: number;
  readonly stage: CarveraTransferStage;
};

export type CarveraTransferResult = {
  readonly ok: boolean;
  readonly remotePath: string;
  readonly wireMode: CarveraWireMode;
  readonly chunkBytes: 128 | 8192;
  readonly totalBytes: number;
  readonly packetsSent: number;
  readonly retries: number;
  readonly md5: string;
  readonly compressedLz: boolean;
  readonly cancelled: boolean;
  readonly message: string;
};

const ENCODER = new TextEncoder();

type MakeraLoopMeta = {
  readonly wireMode: 'makera';
  readonly remotePath: string;
  readonly chunkBytes: 128 | 8192;
  readonly totalBytes: number;
  readonly totalPackets: number;
  readonly md5: string;
  readonly compressedLz: boolean;
};

function buildProgress(
  meta: {
    readonly wireMode: CarveraWireMode;
    readonly remotePath: string;
    readonly chunkBytes: 128 | 8192;
    readonly totalBytes: number;
    readonly totalPackets: number;
  },
  sentPackets: number,
  sentBytes: number,
  retries: number,
  stage: CarveraTransferStage,
): CarveraTransferProgress {
  return {
    wireMode: meta.wireMode,
    remotePath: meta.remotePath,
    chunkBytes: meta.chunkBytes,
    totalBytes: meta.totalBytes,
    sentBytes: Math.min(meta.totalBytes, sentBytes),
    sentPackets,
    totalPackets: meta.totalPackets,
    retries,
    stage,
  };
}

function buildResult(
  ok: boolean,
  meta: {
    readonly remotePath: string;
    readonly wireMode: CarveraWireMode;
    readonly chunkBytes: 128 | 8192;
    readonly totalBytes: number;
    readonly md5: string;
    readonly compressedLz: boolean;
  },
  packetsSent: number,
  retries: number,
  cancelled: boolean,
  message: string,
): CarveraTransferResult {
  return { ok, ...meta, packetsSent, retries, cancelled, message };
}

async function handleMakeraControlFrame(args: {
  readonly frame: MakeraDecodedFrame;
  readonly transport: MachineTransport;
  readonly payload: Uint8Array;
  readonly totalPackets: number;
  readonly chunkBytes: 128 | 8192;
  readonly state: { sentPackets: number; retries: number };
}): Promise<'continue' | 'done' | 'cancelled'> {
  const { frame, transport, payload, totalPackets, chunkBytes, state } = args;
  if (frame.frameType === MAKERA_FRAME_TYPE.FILE_VIEW) {
    const viewInfo = new Uint8Array(6);
    const dv = new DataView(viewInfo.buffer);
    dv.setUint32(0, totalPackets, false);
    dv.setUint16(4, chunkBytes, false);
    await transport.write(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_VIEW, viewInfo));
    return 'continue';
  }
  if (
    frame.frameType === MAKERA_FRAME_TYPE.FILE_DATA ||
    frame.frameType === MAKERA_FRAME_TYPE.FILE_RETRY
  ) {
    const seq =
      frame.payload.length >= 4
        ? new DataView(frame.payload.buffer, frame.payload.byteOffset).getUint32(0, false)
        : 1;
    if (frame.frameType === MAKERA_FRAME_TYPE.FILE_RETRY) state.retries += 1;
    const idx = Math.max(0, seq - 1);
    const slice = payload.subarray(idx * chunkBytes, (idx + 1) * chunkBytes);
    await transport.write(
      encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_DATA, uint32BePayload(seq, slice)),
    );
    state.sentPackets = Math.max(state.sentPackets, Math.min(totalPackets, seq));
    return 'continue';
  }
  if (frame.frameType === MAKERA_FRAME_TYPE.FILE_END) return 'done';
  if (frame.frameType === MAKERA_FRAME_TYPE.FILE_CANCEL) return 'cancelled';
  return 'continue';
}

async function runMakeraStep(args: {
  readonly frame: MakeraDecodedFrame;
  readonly transport: MachineTransport;
  readonly payload: Uint8Array;
  readonly meta: MakeraLoopMeta;
  readonly state: { sentPackets: number; retries: number };
  readonly onProgress?: ((p: CarveraTransferProgress) => void) | undefined;
}): Promise<CarveraTransferResult | null> {
  const { frame, transport, payload, meta, state, onProgress } = args;
  const outcome = await handleMakeraControlFrame({
    frame,
    transport,
    payload,
    totalPackets: meta.totalPackets,
    chunkBytes: meta.chunkBytes,
    state,
  });
  if (outcome === 'done') {
    onProgress?.(buildProgress(meta, meta.totalPackets, payload.length, state.retries, 'done'));
    return buildResult(
      true,
      meta,
      meta.totalPackets,
      state.retries,
      false,
      `Uploaded ${meta.remotePath} (${String(payload.length)} B, ${String(meta.totalPackets)} pkts).`,
    );
  }
  if (outcome === 'cancelled') {
    onProgress?.(
      buildProgress(
        meta,
        state.sentPackets,
        state.sentPackets * meta.chunkBytes,
        state.retries,
        'cancelled',
      ),
    );
    return buildResult(
      false,
      meta,
      state.sentPackets,
      state.retries,
      true,
      'Upload cancelled by machine (0xB5 CAN).',
    );
  }
  const stage: CarveraTransferStage =
    frame.frameType === MAKERA_FRAME_TYPE.FILE_VIEW ? 'view' : 'data';
  onProgress?.(
    buildProgress(
      meta,
      state.sentPackets,
      state.sentPackets * meta.chunkBytes,
      state.retries,
      stage,
    ),
  );
  return null;
}

async function runMakeraLoop(args: {
  readonly queue: FrameStreamQueue;
  readonly transport: MachineTransport;
  readonly payload: Uint8Array;
  readonly meta: MakeraLoopMeta;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((p: CarveraTransferProgress) => void) | undefined;
}): Promise<CarveraTransferResult> {
  const { queue, transport, payload, meta, timeoutMs, signal, onProgress } = args;
  const state = { sentPackets: 0, retries: 0 };
  for (let steps = 0; steps < meta.totalPackets * 4 + 32; steps += 1) {
    if (signal?.aborted) {
      await transport.write(encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_CANCEL, new Uint8Array(0)));
      onProgress?.(
        buildProgress(
          meta,
          state.sentPackets,
          state.sentPackets * meta.chunkBytes,
          state.retries,
          'cancelled',
        ),
      );
      return buildResult(
        false,
        meta,
        state.sentPackets,
        state.retries,
        true,
        `Cancelled upload of ${meta.remotePath}.`,
      );
    }
    const frame = await queue.nextFrame(timeoutMs, signal);
    if (!frame) {
      onProgress?.(
        buildProgress(
          meta,
          state.sentPackets,
          state.sentPackets * meta.chunkBytes,
          state.retries,
          'error',
        ),
      );
      return buildResult(
        false,
        meta,
        state.sentPackets,
        state.retries,
        false,
        `Timed out waiting for Carvera frame on ${meta.remotePath}.`,
      );
    }
    const done = await runMakeraStep({ frame, transport, payload, meta, state, onProgress });
    if (done) return done;
  }
  return buildResult(
    false,
    meta,
    state.sentPackets,
    state.retries,
    false,
    'Makera upload exceeded packet retry limit.',
  );
}

/** Runs Makera binary `0xB0`-`0xB6` upload handshake over any `MachineTransport`. */
export async function uploadMakeraFramed(args: {
  readonly transport: MachineTransport;
  readonly escapedPath: string;
  readonly payload: Uint8Array;
  readonly md5: string;
  readonly compressedLz: boolean;
  readonly chunkBytes: 128 | 8192;
  readonly timeoutMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((p: CarveraTransferProgress) => void) | undefined;
}): Promise<CarveraTransferResult> {
  const meta: MakeraLoopMeta = {
    wireMode: 'makera',
    remotePath: args.escapedPath,
    chunkBytes: args.chunkBytes,
    totalBytes: args.payload.length,
    totalPackets: Math.max(1, Math.ceil(args.payload.length / args.chunkBytes)),
    md5: args.md5,
    compressedLz: args.compressedLz,
  };
  const queue = new FrameStreamQueue(args.transport);
  try {
    args.onProgress?.(buildProgress(meta, 0, 0, 0, 'starting'));
    await args.transport.write(
      encodeMakeraFrame(
        MAKERA_FRAME_TYPE.FILE_START,
        ENCODER.encode(`upload ${args.escapedPath}\n`),
      ),
    );
    args.onProgress?.(buildProgress(meta, 0, 0, 0, 'md5'));
    await args.transport.write(
      encodeMakeraFrame(MAKERA_FRAME_TYPE.FILE_MD5, ENCODER.encode(args.md5)),
    );
    return await runMakeraLoop({
      queue,
      transport: args.transport,
      payload: args.payload,
      meta,
      timeoutMs: args.timeoutMs ?? 5000,
      signal: args.signal,
      onProgress: args.onProgress,
    });
  } finally {
    queue.dispose();
  }
}

async function sendSmoothieBlock(args: {
  readonly transport: MachineTransport;
  readonly queue: ByteStreamQueue;
  readonly blockNum: number;
  readonly slice: Uint8Array;
  readonly chunkBytes: 128 | 8192;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal | undefined;
}): Promise<{ readonly status: 'ack' | 'cancel' | 'fail'; readonly retries: number }> {
  const pkt = encodeXmodemPacket(args.blockNum, args.slice, args.chunkBytes);
  let retries = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await args.transport.write(pkt);
    const ack = await args.queue.nextByte(args.timeoutMs, args.signal);
    if (ack === XMODEM_ACK) return { status: 'ack', retries };
    if (ack === XMODEM_CAN || args.signal?.aborted) return { status: 'cancel', retries };
    retries += 1;
  }
  return { status: 'fail', retries };
}

async function streamSmoothieBlocks(args: {
  readonly transport: MachineTransport;
  readonly queue: ByteStreamQueue;
  readonly payload: Uint8Array;
  readonly meta: {
    readonly remotePath: string;
    readonly wireMode: 'smoothie';
    readonly chunkBytes: 128 | 8192;
    readonly totalBytes: number;
    readonly totalPackets: number;
    readonly md5: string;
    readonly compressedLz: boolean;
  };
  readonly timeoutMs: number;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((p: CarveraTransferProgress) => void) | undefined;
}): Promise<CarveraTransferResult> {
  const { transport, queue, payload, meta, timeoutMs, signal, onProgress } = args;
  let retries = 0;
  for (let blk = 0; blk < meta.totalPackets; blk += 1) {
    if (signal?.aborted) {
      await transport.write(new Uint8Array([XMODEM_CAN, XMODEM_CAN]));
      return buildResult(
        false,
        meta,
        blk,
        retries,
        true,
        `Cancelled Smoothie upload of ${meta.remotePath}.`,
      );
    }
    const slice = payload.subarray(blk * meta.chunkBytes, (blk + 1) * meta.chunkBytes);
    const step = await sendSmoothieBlock({
      transport,
      queue,
      blockNum: blk + 1,
      slice,
      chunkBytes: meta.chunkBytes,
      timeoutMs,
      signal,
    });
    retries += step.retries;
    if (step.status !== 'ack') {
      const msg =
        step.status === 'cancel'
          ? 'Smoothie upload cancelled.'
          : `Smoothie XMODEM NAK/timeout at packet ${String(blk + 1)}.`;
      return buildResult(false, meta, blk, retries, step.status === 'cancel', msg);
    }
    onProgress?.(buildProgress(meta, blk + 1, (blk + 1) * meta.chunkBytes, retries, 'data'));
  }
  onProgress?.(buildProgress(meta, meta.totalPackets, payload.length, retries, 'finishing'));
  await transport.write(new Uint8Array([XMODEM_EOT]));
  await queue.nextByte(timeoutMs, signal);
  onProgress?.(buildProgress(meta, meta.totalPackets, payload.length, retries, 'done'));
  return buildResult(
    true,
    meta,
    meta.totalPackets,
    retries,
    false,
    `Uploaded ${meta.remotePath} via XMODEM-CRC (${String(payload.length)} B).`,
  );
}

/** Smoothie legacy upload (`upload <path>\n` + XMODEM-CRC `128 B` `SOH` or `8192 B` `STX`). */
export async function uploadSmoothieXmodem(args: {
  readonly transport: MachineTransport;
  readonly escapedPath: string;
  readonly payload: Uint8Array;
  readonly md5: string;
  readonly compressedLz: boolean;
  readonly chunkBytes: 128 | 8192;
  readonly timeoutMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((p: CarveraTransferProgress) => void) | undefined;
}): Promise<CarveraTransferResult> {
  const timeoutMs = args.timeoutMs ?? 5000;
  const meta = {
    wireMode: 'smoothie' as const,
    remotePath: args.escapedPath,
    chunkBytes: args.chunkBytes,
    totalBytes: args.payload.length,
    totalPackets: Math.max(1, Math.ceil(args.payload.length / args.chunkBytes)),
    md5: args.md5,
    compressedLz: args.compressedLz,
  };
  const queue = new ByteStreamQueue(args.transport);
  try {
    args.onProgress?.(buildProgress(meta, 0, 0, 0, 'starting'));
    await args.transport.write(ENCODER.encode(`upload ${args.escapedPath}\n`));
    const ready = await waitForSmoothieStart(queue, timeoutMs, args.signal);
    if (!ready) {
      return buildResult(
        false,
        meta,
        0,
        0,
        Boolean(args.signal?.aborted),
        args.signal?.aborted
          ? 'Cancelled Smoothie upload.'
          : 'Smoothie did not send XMODEM-CRC start byte.',
      );
    }
    return await streamSmoothieBlocks({
      transport: args.transport,
      queue,
      payload: args.payload,
      meta,
      timeoutMs,
      signal: args.signal,
      onProgress: args.onProgress,
    });
  } finally {
    queue.dispose();
  }
}

/** Dispatches a Carvera file upload in `makera` (`0xB0`-`0xB6`) or `smoothie` (`XMODEM-CRC`) mode. */
export async function uploadCarveraFile(args: {
  readonly transport: MachineTransport;
  readonly wireMode: CarveraWireMode;
  readonly remotePath: string;
  readonly content: string | Uint8Array;
  readonly useQuickLz?: boolean | undefined;
  readonly chunkBytes?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((p: CarveraTransferProgress) => void) | undefined;
}): Promise<CarveraTransferResult> {
  const rawBytes = typeof args.content === 'string' ? ENCODER.encode(args.content) : args.content;
  const compressedLz = args.useQuickLz === true;
  const payload = compressedLz ? encodeQuickLzFrame(rawBytes) : rawBytes;
  const targetRaw =
    compressedLz && !args.remotePath.toLowerCase().endsWith('.lz')
      ? `${args.remotePath}.lz`
      : args.remotePath;
  const opts = {
    transport: args.transport,
    escapedPath: escapeCarveraPath(targetRaw),
    payload,
    md5: md5Hex(payload),
    compressedLz,
    chunkBytes: selectCarveraChunkBytes(args.transport.kind, args.chunkBytes),
    timeoutMs: args.timeoutMs,
    signal: args.signal,
    onProgress: args.onProgress,
  };
  return args.wireMode === 'makera' ? uploadMakeraFramed(opts) : uploadSmoothieXmodem(opts);
}
