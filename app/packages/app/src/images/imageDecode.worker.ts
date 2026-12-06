const MAX_TEXTURE_SIDE_PX = 4096;

type DecodeRequest = {
  readonly reqId: number;
  readonly bytes: ArrayBuffer;
  readonly mime: string;
};

type DecodeResponse =
  | {
      readonly reqId: number;
      readonly ok: true;
      readonly bitmap: ImageBitmap;
      readonly pixelWidth: number;
      readonly pixelHeight: number;
    }
  | {
      readonly reqId: number;
      readonly ok: false;
      readonly error: string;
    };

async function clampBitmap(bitmap: ImageBitmap): Promise<ImageBitmap> {
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= MAX_TEXTURE_SIDE_PX || typeof OffscreenCanvas === 'undefined') {
    return bitmap;
  }
  const scale = MAX_TEXTURE_SIDE_PX / longest;
  const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
  const targetHeight = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(targetWidth, targetHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return bitmap;
  }
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();
  return createImageBitmap(canvas);
}

type WorkerGlobal = {
  readonly addEventListener: (
    type: 'message',
    listener: (ev: MessageEvent<DecodeRequest>) => void,
  ) => void;
  readonly postMessage: (message: DecodeResponse, transfer?: Transferable[]) => void;
};

const workerScope = self as unknown as WorkerGlobal;

workerScope.addEventListener('message', (event: MessageEvent<DecodeRequest>) => {
  const { reqId, bytes, mime } = event.data;
  void (async () => {
    try {
      const rawBitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
      const pixelWidth = rawBitmap.width;
      const pixelHeight = rawBitmap.height;
      const bitmap = await clampBitmap(rawBitmap);
      const response: DecodeResponse = {
        reqId,
        ok: true,
        bitmap,
        pixelWidth,
        pixelHeight,
      };
      workerScope.postMessage(response, [bitmap]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to decode image.';
      const response: DecodeResponse = { reqId, ok: false, error: message };
      workerScope.postMessage(response);
    }
  })();
});
