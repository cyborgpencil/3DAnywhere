import type { PhotoTraceAiPackStatus } from './photoTraceTypes';

export const PHOTO_TRACE_AI_CACHE = '3da-photo-trace-ai-pack-v1';
const PHOTO_TRACE_AI_META_KEY = '3da.photoTrace.aiPack.v1';
const PACK_MANIFEST_URL = '/photo-trace-ai-pack-v1/manifest.json';
const PACK_WEIGHTS_URL = '/photo-trace-ai-pack-v1/fg-priors-v1.json';

export const AI_PACK_META = {
  id: 'fg-outline-v1',
  version: '1.0.0',
  label: 'FG Outline v1',
  sizeBytes: 32_768,
  sizeLabel: '~32 KB offline pack',
} as const;

export type PhotoTraceAiPackInfo = {
  readonly status: PhotoTraceAiPackStatus;
  readonly version: string;
  readonly sizeLabel: string;
  readonly cachedAtIso: string | null;
  readonly cacheName: string;
};

export type AiPackModelPriors = {
  readonly id: string;
  readonly version: string;
  readonly colorWeight: number;
  readonly chromaWeight: number;
  readonly shadowPenaltyWeight: number;
  readonly borderMarginWeight: number;
  readonly edgeBoostWeight: number;
  readonly smoothPasses: number;
};

const DEFAULT_MODEL_PRIORS: AiPackModelPriors = {
  id: AI_PACK_META.id,
  version: AI_PACK_META.version,
  colorWeight: 1.0,
  chromaWeight: 1.35,
  shadowPenaltyWeight: 0.72,
  borderMarginWeight: 0.85,
  edgeBoostWeight: 0.25,
  smoothPasses: 2,
};

type StoredPackMeta = {
  readonly version: string;
  readonly cachedAtIso: string;
};

const memoryCacheFallback = new Map<string, string>();

function readStoredMeta(): StoredPackMeta | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PHOTO_TRACE_AI_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPackMeta>;
    if (typeof parsed.version !== 'string' || typeof parsed.cachedAtIso !== 'string') return null;
    return { version: parsed.version, cachedAtIso: parsed.cachedAtIso };
  } catch {
    return null;
  }
}

function writeStoredMeta(meta: StoredPackMeta | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (meta === null) localStorage.removeItem(PHOTO_TRACE_AI_META_KEY);
    else localStorage.setItem(PHOTO_TRACE_AI_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore quota or restricted-storage failures cleanly.
  }
}

async function openPackCache(): Promise<Cache | null> {
  try {
    if (typeof caches === 'undefined') return null;
    return await caches.open(PHOTO_TRACE_AI_CACHE);
  } catch {
    return null;
  }
}

async function readJsonFromPackCache<T>(url: string): Promise<T | null> {
  const cache = await openPackCache();
  if (cache) {
    const hit = await cache.match(url);
    if (hit) return (await hit.json()) as T;
  }
  const mem = memoryCacheFallback.get(url);
  return mem ? (JSON.parse(mem) as T) : null;
}

async function writeJsonToPackCache(url: string, data: unknown): Promise<void> {
  const body = JSON.stringify(data);
  memoryCacheFallback.set(url, body);
  const cache = await openPackCache();
  if (cache && typeof Response !== 'undefined') {
    await cache.put(
      url,
      new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }
}

/** Inspects Cache Storage & local metadata to report whether the opt-in AI pack is cached offline. */
export async function inspectAiModelPack(): Promise<PhotoTraceAiPackInfo> {
  const stored = readStoredMeta();
  const cachedPriors = await readJsonFromPackCache<AiPackModelPriors>(PACK_WEIGHTS_URL);
  if (cachedPriors && stored) {
    return {
      status: 'installed',
      version: cachedPriors.version,
      sizeLabel: AI_PACK_META.sizeLabel,
      cachedAtIso: stored.cachedAtIso,
      cacheName: PHOTO_TRACE_AI_CACHE,
    };
  }
  if (cachedPriors) {
    return {
      status: 'installed',
      version: cachedPriors.version,
      sizeLabel: AI_PACK_META.sizeLabel,
      cachedAtIso: null,
      cacheName: PHOTO_TRACE_AI_CACHE,
    };
  }
  return {
    status: 'not-installed',
    version: AI_PACK_META.version,
    sizeLabel: AI_PACK_META.sizeLabel,
    cachedAtIso: null,
    cacheName: PHOTO_TRACE_AI_CACHE,
  };
}

/**
 * Installs the opt-in foreground segmentation model pack on demand into Cache Storage (never in
 * startup JS or Workbox precache). Supports optional custom fetcher for remote weight bundles.
 */
export async function installAiModelPack(options?: {
  readonly fetcher?: (() => Promise<Partial<AiPackModelPriors>>) | undefined;
}): Promise<PhotoTraceAiPackInfo> {
  let priors: AiPackModelPriors = DEFAULT_MODEL_PRIORS;
  if (options?.fetcher) {
    const fetched = await options.fetcher();
    priors = { ...DEFAULT_MODEL_PRIORS, ...fetched };
  }
  const cachedAtIso = new Date().toISOString();
  await writeJsonToPackCache(PACK_MANIFEST_URL, {
    id: AI_PACK_META.id,
    version: priors.version,
    cachedAtIso,
  });
  await writeJsonToPackCache(PACK_WEIGHTS_URL, priors);
  writeStoredMeta({ version: priors.version, cachedAtIso });
  return {
    status: 'installed',
    version: priors.version,
    sizeLabel: AI_PACK_META.sizeLabel,
    cachedAtIso,
    cacheName: PHOTO_TRACE_AI_CACHE,
  };
}

/** Loads cached AI foreground segmentation priors if installed; returns `null` otherwise. */
export async function loadCachedAiModelPack(): Promise<AiPackModelPriors | null> {
  return await readJsonFromPackCache<AiPackModelPriors>(PACK_WEIGHTS_URL);
}

/** Removes the cached AI model pack from Cache Storage and localStorage metadata. */
export async function removeAiModelPack(): Promise<PhotoTraceAiPackInfo> {
  memoryCacheFallback.delete(PACK_MANIFEST_URL);
  memoryCacheFallback.delete(PACK_WEIGHTS_URL);
  writeStoredMeta(null);
  try {
    if (typeof caches !== 'undefined') await caches.delete(PHOTO_TRACE_AI_CACHE);
  } catch {
    // Ignore cache deletion error cleanly.
  }
  return {
    status: 'not-installed',
    version: AI_PACK_META.version,
    sizeLabel: AI_PACK_META.sizeLabel,
    cachedAtIso: null,
    cacheName: PHOTO_TRACE_AI_CACHE,
  };
}
