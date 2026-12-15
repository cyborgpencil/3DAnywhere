// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryProjectStorage, createMemoryStoragePersistence } from '@3da/io';
import { createAppRuntime } from '../runtime';
import {
  STORAGE_QUOTA_CHECK_EVENT,
  useStorageQuotaWarning,
  type StorageQuotaWarningUiState,
} from './useStorageQuotaWarning';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MB = 1024 * 1024;

async function flushEffects(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('useStorageQuotaWarning', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  it('triggers at >=80%, suppresses while full modal is active, dismisses, and re-alerts at >=95%', async () => {
    const persistence = createMemoryStoragePersistence({
      initialEstimate: { usageBytes: 50 * MB, quotaBytes: 100 * MB },
    });
    const storage = createMemoryProjectStorage({ persistence });
    const runtime = createAppRuntime({ storage });
    const holder: { current: StorageQuotaWarningUiState | null } = { current: null };

    function Probe({ suppressed }: { readonly suppressed: boolean }) {
      const state = useStorageQuotaWarning(runtime, suppressed);
      useEffect(() => {
        holder.current = state;
      });
      return null;
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<Probe suppressed={false} />);
    });
    await flushEffects();
    expect(holder.current?.visible).toBe(false);

    persistence.setEstimate({ usageBytes: 84 * MB, quotaBytes: 100 * MB });
    act(() => {
      window.dispatchEvent(new Event(STORAGE_QUOTA_CHECK_EVENT));
    });
    await flushEffects();
    expect(holder.current?.visible).toBe(true);
    expect(holder.current?.percentUsed).toBe(84);
    expect(holder.current?.critical).toBe(false);

    act(() => {
      root?.render(<Probe suppressed />);
    });
    await flushEffects();
    expect(holder.current?.visible).toBe(false);

    act(() => {
      root?.render(<Probe suppressed={false} />);
    });
    await flushEffects();
    expect(holder.current?.visible).toBe(true);

    act(() => {
      holder.current?.dismiss();
    });
    await flushEffects();
    expect(holder.current?.visible).toBe(false);

    persistence.setEstimate({ usageBytes: 96 * MB, quotaBytes: 100 * MB });
    act(() => {
      window.dispatchEvent(new Event(STORAGE_QUOTA_CHECK_EVENT));
    });
    await flushEffects();
    expect(holder.current?.visible).toBe(true);
    expect(holder.current?.critical).toBe(true);
  });
});
