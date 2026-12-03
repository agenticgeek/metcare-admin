/** Values must match the CHECK constraints in supabase/migrations/003_specialisation_access.sql. */
export const SPECIALISATIONS = ['full-body', 'full-face', 'scar-recovery', 'lymphatic-preop'] as const;
/** The database may still hold retired 'nurse-360' rows; the portal no longer shows or accepts them. */
export const MODULE_TYPES = SPECIALISATIONS;
/** 'week' unlocks every specialisation. */
export const ACCESS_TYPES = ['week', ...SPECIALISATIONS] as const;

export type ModuleType = (typeof MODULE_TYPES)[number];
export type AccessType = (typeof ACCESS_TYPES)[number];

export function isModuleType(value: unknown): value is ModuleType {
  return (MODULE_TYPES as readonly unknown[]).includes(value);
}

/** Returns a clean list, or null if the input is invalid. WEEK replaces individual entries. */
export function parseAccess(value: unknown): AccessType[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((v) => (ACCESS_TYPES as readonly unknown[]).includes(v))) return null;
  const unique = [...new Set(value as AccessType[])];
  return unique.includes('week') ? ['week'] : unique;
}

/** Sampled from each protocol's own video covers, so the portal matches what students see. */
export const TYPE_COLOR: Record<AccessType, string> = {
  week: '#2B1517',
  'full-body': '#8A6A4C',
  'full-face': '#8E3B4A',
  'scar-recovery': '#5F5858',
  'lymphatic-preop': '#4F6D88',
};

/** Gesture whose cover represents a specialisation on its card; otherwise the first video with one.
 * Keep in step with the student site (DashboardPage.tsx). */
export const CARD_COVER_GESTURE: Partial<Record<ModuleType, number>> = {
  'full-face': 10,
};
