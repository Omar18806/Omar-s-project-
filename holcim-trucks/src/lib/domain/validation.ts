export type ValidationResult = {
  valid: boolean;
  errors: string[];
};

export const MIN_TRUCK_REGISTRATION_QUANTITY_TONNES = 4.5;
export const MAX_TRUCK_REGISTRATION_QUANTITY_TONNES = 29.7;
export const TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE = `La quantité doit être comprise entre ${MIN_TRUCK_REGISTRATION_QUANTITY_TONNES} T et ${MAX_TRUCK_REGISTRATION_QUANTITY_TONNES} T`;

export function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function toTrimmedOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function isPositiveNumber(value: unknown): boolean {
  const n = Number(value);
  return Number.isFinite(n) && n > 0;
}

export function isTruckRegistrationQuantityInRange(value: unknown): boolean {
  const n = parseNumberOrNull(value);
  return n !== null && n >= MIN_TRUCK_REGISTRATION_QUANTITY_TONNES && n <= MAX_TRUCK_REGISTRATION_QUANTITY_TONNES;
}

export function isValidDateInput(value: unknown): boolean {
  if (!hasText(value)) return false;
  const d = new Date(String(value));
  return !Number.isNaN(d.getTime());
}

export function isValidVracStatus(value: unknown): boolean {
  const v = String(value || "").trim().toUpperCase();
  return v === "EN_ATTENTE" || v === "EN_CHARGEMENT";
}

export function validateRequiredFields(fields: Array<{ key: string; value: unknown; label: string }>): ValidationResult {
  const errors: string[] = [];
  for (const field of fields) {
    if (!hasText(field.value)) {
      errors.push(`${field.label} est obligatoire`);
    }
  }
  return { valid: errors.length === 0, errors };
}
