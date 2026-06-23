import { isPalettiseurLoadingType, isSacLoadingType, isVracLoadingType, normalizeLoadingType } from "./loadingType";
import type { ProductBreakdownEntry } from "../productBreakdown";

export type PalettiseurAuditInput = {
  loadingType?: unknown;
  quantity?: unknown;
  quality?: unknown;
  productType?: unknown;
  productBreakdown?: unknown;
};

export type PalettiseurAuditResult = {
  isPalettiseur: boolean;
  entries: ProductBreakdownEntry[];
  totalFromBreakdown: number;
  warnings: string[];
};

const QUANTITY_TOLERANCE = 0.001;

function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

function parseQuantity(value: unknown): number | null {
  if (!hasValue(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function analyzeRawEntry(value: unknown, index: number, warnings: string[]): ProductBreakdownEntry | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    warnings.push(`productBreakdown[${index}] has invalid entry structure`);
    return null;
  }

  const raw = value as Record<string, unknown>;
  const qualite = String(raw.qualite ?? "").trim();
  const quantite = Number(raw.quantite);

  if (!qualite) {
    warnings.push(`productBreakdown[${index}] is missing qualite`);
  }

  if (!Number.isFinite(quantite) || quantite <= 0) {
    warnings.push(`productBreakdown[${index}] has invalid quantite`);
  }

  if (!qualite || !Number.isFinite(quantite) || quantite <= 0) {
    return null;
  }

  return { qualite, quantite };
}

function parseBreakdownForAudit(value: unknown, warnings: string[]): ProductBreakdownEntry[] {
  if (!hasValue(value)) return [];

  let rawItems: unknown;

  if (Array.isArray(value)) {
    rawItems = value;
  } else {
    const text = String(value).trim();
    if (!text.startsWith("[") && !text.startsWith("{")) {
      warnings.push("productBreakdown uses legacy/non-JSON string format");
      return [];
    }

    try {
      rawItems = JSON.parse(text);
    } catch {
      warnings.push("productBreakdown is malformed JSON");
      return [];
    }
  }

  if (!Array.isArray(rawItems)) {
    warnings.push("productBreakdown JSON is not an array");
    return [];
  }

  return rawItems
    .map((entry, index) => analyzeRawEntry(entry, index, warnings))
    .filter((entry): entry is ProductBreakdownEntry => entry !== null);
}

export function analyzePalettiseurPayload(input: PalettiseurAuditInput): PalettiseurAuditResult {
  const warnings: string[] = [];
  const loadingType = normalizeLoadingType(String(input.loadingType ?? ""));
  const isPalettiseur = isPalettiseurLoadingType(String(input.loadingType ?? ""));
  const hasBreakdown = hasValue(input.productBreakdown);
  const entries = parseBreakdownForAudit(input.productBreakdown, warnings);
  const totalFromBreakdown = entries.reduce((sum, entry) => sum + entry.quantite, 0);
  const quantity = parseQuantity(input.quantity);

  if (isSacLoadingType(String(input.loadingType ?? "")) && hasBreakdown) {
    warnings.push("SAC payload contains productBreakdown");
  }

  if (isVracLoadingType(String(input.loadingType ?? "")) && hasBreakdown) {
    warnings.push("VRAC payload contains productBreakdown");
  }

  if (loadingType === "other" && hasBreakdown) {
    warnings.push("Unknown loadingType contains productBreakdown");
  }

  if (isPalettiseur && entries.length === 0) {
    warnings.push("Palettiseur payload has no valid productBreakdown entries");
  }

  if (isPalettiseur && entries.length > 0 && quantity !== null && Math.abs(quantity - totalFromBreakdown) > QUANTITY_TOLERANCE) {
    warnings.push(`Palettiseur quantity mismatch: quantity=${quantity}, productBreakdownTotal=${totalFromBreakdown}`);
  }

  if (isPalettiseur && !hasValue(input.quality)) {
    warnings.push("Palettiseur payload is missing quality");
  }

  if (isPalettiseur && !hasValue(input.productType)) {
    warnings.push("Palettiseur payload is missing productType");
  }

  return {
    isPalettiseur,
    entries,
    totalFromBreakdown,
    warnings,
  };
}
