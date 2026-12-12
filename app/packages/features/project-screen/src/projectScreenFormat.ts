/** Pure helpers for the Project Screen: location text, edited-time label and new-project names. */

export const MAX_PROJECT_NAME_LENGTH = 80;
export const DEFAULT_NEW_PROJECT_NAME = 'Untitled project';

/** "Browser storage/projects/p-1/" shown as "Browser storage / projects / p-1". */
export function formatProjectLocation(location: string): string {
  return location
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(' / ');
}

function startOfDay(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "Today 6:02 PM", "Yesterday", "Dec 7" or "Dec 7, 2025" (other year). */
export function formatEditedLabel(at: number, now: number, locale?: string): string {
  const dayMs = 24 * 60 * 60 * 1000;
  const diffDays = Math.round((startOfDay(now) - startOfDay(at)) / dayMs);
  if (diffDays <= 0) {
    const time = new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
    return `Today ${time}`;
  }
  if (diffDays === 1) return 'Yesterday';
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Date(at).toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Trims, collapses spaces and caps the length; null when nothing usable is left. */
export function normalizeProjectName(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PROJECT_NAME_LENGTH).trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Returns true when a project card represents a user-saved project that can be deleted. */
export function isProjectDeletable(project: {
  readonly isSample?: boolean | undefined;
  readonly deletable?: boolean | undefined;
}): boolean {
  return !project.isSample && project.deletable !== false;
}

/** "Untitled project", then "Untitled project 2", "Untitled project 3" and so on. */
export function suggestProjectName(existing: readonly string[]): string {
  const taken = new Set(existing.map((name) => name.toLowerCase()));
  if (!taken.has(DEFAULT_NEW_PROJECT_NAME.toLowerCase())) return DEFAULT_NEW_PROJECT_NAME;
  let index = 2;
  while (taken.has(`${DEFAULT_NEW_PROJECT_NAME} ${String(index)}`.toLowerCase())) index += 1;
  return `${DEFAULT_NEW_PROJECT_NAME} ${String(index)}`;
}
