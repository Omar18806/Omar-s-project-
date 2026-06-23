export type EstimatedBagRounding = "nearest" | "floor" | "ceil" | "none";

export type EstimatedBagsInput = {
  quality?: string | null;
  tonnes: number;
  rounding?: EstimatedBagRounding;
};

const DEFAULT_BAG_WEIGHT_KG = 45;

export function getEstimatedBagWeightKg(quality?: string | null): number {
  const key = String(quality || "").trim().toLowerCase();
  if (key === "swari") return 50;
  return DEFAULT_BAG_WEIGHT_KG;
}

export function calculateEstimatedBags({ quality, tonnes, rounding = "nearest" }: EstimatedBagsInput): number {
  if (!Number.isFinite(tonnes) || tonnes <= 0) return 0;

  const raw = (tonnes * 1000) / getEstimatedBagWeightKg(quality);
  if (rounding === "none") return raw;
  if (rounding === "floor") return Math.floor(raw);
  if (rounding === "ceil") return Math.ceil(raw);
  return Math.round(raw);
}

export function formatEstimatedBags(value: number, locale = "fr-TN"): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(value));
}
