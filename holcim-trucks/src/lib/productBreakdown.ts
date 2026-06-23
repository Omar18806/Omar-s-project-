export type ProductBreakdownEntry = {
  qualite: string;
  quantite: number;
};

export function parseProductBreakdown(value?: string | null): ProductBreakdownEntry[] {
  if (!value) return [];
  const v = String(value).trim();
  if (!v) return [];
  if (!v.startsWith("[")) return [];
  try {
    const parsed = JSON.parse(v);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x: any) => ({
        qualite: String(x?.qualite ?? "").trim(),
        quantite: Number(x?.quantite),
      }))
      .filter((x) => x.qualite && Number.isFinite(x.quantite));
  } catch {
    return [];
  }
}

export function formatProductBreakdown(value?: string | null): string | null {
  if (!value) return null;
  const v = String(value).trim();
  if (!v) return null;

  // New format: JSON array of { qualite, quantite }
  if (v.startsWith("[")) {
    try {
      const items = parseProductBreakdown(v);
      if (items.length === 0) return null;
      return items.map((x) => `${x.qualite} ${x.quantite}T`).join(" | ");
    } catch {
      // fall through to legacy formatting
    }
  }

  // Legacy: comma-separated, etc.
  return v.replace(/,/g, " | ");
}

