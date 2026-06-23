export type CanonicalLoadingType = "vrac" | "sac" | "palettiseur" | "other";

const LOADING_TYPE_ALIASES: Record<string, CanonicalLoadingType> = {
  vrac: "vrac",
  sac: "sac",
  palettiseur: "palettiseur",
  palittiseur: "palettiseur",
};

export function normalizeLoadingType(value?: string | null): CanonicalLoadingType {
  const key = String(value || "").trim().toLowerCase();
  return LOADING_TYPE_ALIASES[key] || "other";
}

export function normalizeLoadingTypeForStorage(value?: string | null): string | null {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return null;
  const normalized = normalizeLoadingType(raw);
  return normalized === "other" ? raw : normalized;
}

export function isVracLoadingType(value?: string | null): boolean {
  return normalizeLoadingType(value) === "vrac";
}

export function isSacLoadingType(value?: string | null): boolean {
  return normalizeLoadingType(value) === "sac";
}

export function isPalettiseurLoadingType(value?: string | null): boolean {
  return normalizeLoadingType(value) === "palettiseur";
}

export const LOADING_TYPE_LABELS: Record<CanonicalLoadingType, string> = {
  vrac: "VRAC",
  sac: "SAC",
  palettiseur: "PALETTISEUR",
  other: "AUTRE",
};

export const LOADING_TYPE_BADGE_CLASSES: Record<CanonicalLoadingType, string> = {
  vrac: "bg-purple-100 text-purple-800",
  sac: "bg-amber-100 text-amber-800",
  palettiseur: "bg-sky-100 text-sky-800",
  other: "bg-gray-100 text-gray-800",
};

export function getLoadingTypeLabel(value?: string | null): string {
  const normalized = normalizeLoadingType(value);
  if (normalized === "other") {
    const raw = String(value || "").trim();
    return raw ? raw.toUpperCase() : "N/A";
  }
  return LOADING_TYPE_LABELS[normalized];
}

export function getLoadingTypeBadgeClass(value?: string | null): string {
  return LOADING_TYPE_BADGE_CLASSES[normalizeLoadingType(value)];
}

export function splitAndNormalizeLoadingTypes(param?: string | null): string[] {
  if (!param) return [];

  const set = new Set<string>();
  for (const value of param.split(",")) {
    const normalized = normalizeLoadingTypeForStorage(value);
    if (normalized) set.add(normalized);
  }
  return Array.from(set);
}

export function getLoadingTypeQueryValues(value?: string | null): string[] {
  const normalized = normalizeLoadingType(value);
  if (normalized === "palettiseur") {
    return ["palettiseur", "palittiseur"];
  }
  if (normalized === "other") {
    const raw = String(value || "").trim().toLowerCase();
    return raw ? [raw] : [];
  }
  return [normalized];
}

export function splitAndExpandLoadingTypes(param?: string | null): string[] {
  if (!param) return [];
  const set = new Set<string>();
  for (const value of param.split(",")) {
    for (const queryValue of getLoadingTypeQueryValues(value)) {
      set.add(queryValue);
    }
  }
  return Array.from(set);
}
