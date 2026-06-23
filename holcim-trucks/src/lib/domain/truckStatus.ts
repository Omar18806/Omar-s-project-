export const TRUCK_STATUSES = [
  "EN_ATTENTE",
  "ACCES_AUTORISE",
  "EN_LOGISTIQUE",
  "VALIDE_LOGISTIQUE",
  "EN_CHARGEMENT",
  "CHARGE",
  "TERMINE",
] as const;

export type TruckStatusValue = (typeof TRUCK_STATUSES)[number] | string;

export const TRUCK_STATUS_ORDER = [
  "EN_ATTENTE",
  "ACCES_AUTORISE",
  "VALIDE_LOGISTIQUE",
  "EN_CHARGEMENT",
  "CHARGE",
  "TERMINE",
] as const;

export const TRUCK_STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: "En attente",
  ACCES_AUTORISE: "Acces autorise",
  EN_LOGISTIQUE: "En logistique",
  VALIDE_LOGISTIQUE: "Valide logistique",
  EN_CHARGEMENT: "En chargement",
  CHARGE: "Charge",
  TERMINE: "Termine",
};

export const TRUCK_STATUS_COLOR_CLASSES: Record<string, string> = {
  EN_ATTENTE: "bg-amber-100 text-amber-700",
  ACCES_AUTORISE: "bg-teal-100 text-teal-700",
  EN_LOGISTIQUE: "bg-blue-100 text-blue-700",
  VALIDE_LOGISTIQUE: "bg-indigo-100 text-indigo-700",
  EN_CHARGEMENT: "bg-orange-100 text-orange-700",
  CHARGE: "bg-green-100 text-green-700",
  TERMINE: "bg-emerald-100 text-emerald-700",
};

const TRANSITIONS: Record<string, string[]> = {
  EN_ATTENTE: ["ACCES_AUTORISE", "EN_CHARGEMENT"],
  ACCES_AUTORISE: ["VALIDE_LOGISTIQUE"],
  EN_LOGISTIQUE: ["VALIDE_LOGISTIQUE", "EN_CHARGEMENT"],
  VALIDE_LOGISTIQUE: ["EN_CHARGEMENT"],
  EN_CHARGEMENT: ["CHARGE", "TERMINE"],
  CHARGE: ["TERMINE"],
  TERMINE: [],
};

export function normalizeTruckStatus(value?: string | null): string {
  return String(value || "").trim().toUpperCase();
}

export function isKnownTruckStatus(value?: string | null): boolean {
  const normalized = normalizeTruckStatus(value);
  return TRUCK_STATUSES.includes(normalized as (typeof TRUCK_STATUSES)[number]);
}

export function getTruckStatusLabel(value?: string | null): string {
  const status = normalizeTruckStatus(value);
  return TRUCK_STATUS_LABELS[status] || status.replace(/_/g, " ") || "-";
}

export function getTruckStatusColorClass(value?: string | null): string {
  const status = normalizeTruckStatus(value);
  return TRUCK_STATUS_COLOR_CLASSES[status] || "bg-gray-100 text-gray-700";
}

export function getTruckStatusOrder(value?: string | null): number {
  const status = normalizeTruckStatus(value);
  const idx = TRUCK_STATUS_ORDER.indexOf(status as (typeof TRUCK_STATUS_ORDER)[number]);
  return idx >= 0 ? idx : Number.MAX_SAFE_INTEGER;
}

export function compareTruckStatus(a?: string | null, b?: string | null): number {
  return getTruckStatusOrder(a) - getTruckStatusOrder(b);
}

export function canTransitionTruckStatus(from?: string | null, to?: string | null): boolean {
  const src = normalizeTruckStatus(from);
  const dst = normalizeTruckStatus(to);
  if (!src || !dst) return false;
  if (src === dst) return true;
  const allowed = TRANSITIONS[src] || [];
  return allowed.includes(dst);
}

export function isFinishedTruckStatus(status?: string | null): boolean {
  const normalized = normalizeTruckStatus(status);
  return normalized === "CHARGE" || normalized === "TERMINE";
}

export function isTerminatedTruckStatus(status?: string | null): boolean {
  return normalizeTruckStatus(status) === "TERMINE";
}

export function isWaitingTruckStatus(status?: string | null): boolean {
  return normalizeTruckStatus(status) === "EN_ATTENTE";
}
