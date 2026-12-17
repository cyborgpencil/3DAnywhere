import { describe, expect, it, vi } from 'vitest';
import {
  MAX_PHOTO_SIDE,
  cameraSupported,
  freezePhotoFrame,
  limitPhotoSize,
  openPhotoCamera,
  stopPhotoCamera,
} from './photoTraceCamera';

describe('photoTraceCamera', () => {
  it('scales down large photos so longest side is capped at MAX_PHOTO_SIDE', () => {
    expect(limitPhotoSize(1600, 1200)).toEqual({ width: 1600, height: 1200, scale: 1 });
    const big = limitPhotoSize(6400, 4800);
    expect(big.width).toBe(MAX_PHOTO_SIDE);
    expect(big.height).toBe(2400);
    expect(big.scale).toBe(0.5);
  });

  it('detects camera support and throws readable errors when denied or unsupported', async () => {
    expect(cameraSupported({})).toBe(false);
    expect(
      cameraSupported({ mediaDevices: { getUserMedia: vi.fn() } as unknown as MediaDevices }),
    ).toBe(true);

    const video = { play: vi.fn() } as unknown as HTMLVideoElement;
    await expect(openPhotoCamera(video, {})).rejects.toThrow('Open photo instead');

    const denied = new DOMException('Denied', 'NotAllowedError');
    const nav = {
      mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(denied) } as unknown as MediaDevices,
    };
    await expect(openPhotoCamera(video, nav)).rejects.toThrow('permission was denied');
  });

  it('stops all tracks and refuses empty video frames', () => {
    const stop = vi.fn();
    stopPhotoCamera({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    expect(stop).toHaveBeenCalledTimes(1);

    const emptyVideo = { videoWidth: 0, videoHeight: 0 } as unknown as HTMLVideoElement;
    expect(() => freezePhotoFrame(emptyVideo)).toThrow('no picture yet');
  });
});
