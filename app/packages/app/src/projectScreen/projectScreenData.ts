import type { ProjectIndexEntry } from '@3da/io';
import type { ProjectCardData } from '../../../features/project-screen/src/index';
import type { AppRuntime } from '../runtime';
import type { ProjectScreenFeatureModule } from './projectScreenFeatureLoader';

export type ProjectScreenData = {
  readonly projects: readonly ProjectCardData[];
  readonly loading: boolean;
  readonly defaultNewName: string;
  readonly now: number;
};

export function blankProjectScreenData(): ProjectScreenData {
  return { projects: [], loading: true, defaultNewName: 'Untitled project', now: Date.now() };
}

async function loadThumbnailUrl(
  runtime: AppRuntime,
  entry: ProjectIndexEntry,
  urls: string[],
): Promise<string | null> {
  if (entry.thumbnailAt == null) return null;
  const bytes = await runtime.storage.readThumbnail(entry.id).catch(() => null);
  if (bytes === null) return null;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/webp' }));
  urls.push(url);
  return url;
}

export type CollectProjectCardsOptions = {
  readonly includeUnsavedCurrent?: boolean | undefined;
};

/**
 * Builds the cards for every stored project, the open project first (it is listed even before its
 * first save unless `includeUnsavedCurrent` is false), the rest newest first. Picture URLs are
 * appended to `urls` so the caller can revoke them.
 */
export async function collectProjectCards(
  runtime: AppRuntime,
  feature: Pick<ProjectScreenFeatureModule, 'suggestProjectName'>,
  urls: string[],
  options?: CollectProjectCardsOptions,
): Promise<ProjectScreenData> {
  const doc = runtime.store.getDocument();
  const now = Date.now();
  const stored = await runtime.storage
    .listProjects()
    .catch(() => [] as readonly ProjectIndexEntry[]);
  const rest = stored
    .filter((entry) => entry.id !== doc.id)
    .sort((a, b) => (b.updatedAt ?? b.lastOpenedAt) - (a.updatedAt ?? a.lastOpenedAt));
  const own = stored.find((entry) => entry.id === doc.id);
  const includeUnsavedCurrent = options?.includeUnsavedCurrent ?? true;
  const entries: readonly ProjectIndexEntry[] =
    own === undefined && rest.length === 0 && !includeUnsavedCurrent
      ? []
      : [
          {
            id: doc.id,
            name: doc.name,
            lastOpenedAt: own?.lastOpenedAt ?? now,
            lastExportedAt: own?.lastExportedAt ?? null,
            updatedAt: own?.updatedAt ?? now,
            location: own?.location,
            thumbnailAt: own?.thumbnailAt ?? null,
          },
          ...rest,
        ];
  const projects = await Promise.all(
    entries.map(async (entry): Promise<ProjectCardData> => {
      const isCurrent = entry.id === doc.id;
      return {
        id: entry.id,
        name: entry.name,
        location: entry.location ?? `Browser storage/projects/${entry.id}/`,
        updatedAt: entry.updatedAt ?? entry.lastOpenedAt,
        thumbnailUrl: await loadThumbnailUrl(runtime, entry, urls),
        isCurrent,
        isSample: false,
      };
    }),
  );
  return {
    projects,
    loading: false,
    defaultNewName: feature.suggestProjectName(entries.map((entry) => entry.name)),
    now,
  };
}
