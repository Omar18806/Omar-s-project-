const DEFAULT_DATE_LOCALE = "fr-FR";

export function formatDecimal(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(digits);
}

export function formatQuantity(value: number, digits = 2): string {
  return `${formatDecimal(value, digits)} T`;
}

export function formatDate(value: string | Date | null | undefined, locale = DEFAULT_DATE_LOCALE, fallback = "-"): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatTime(value: string | Date | null | undefined, locale = DEFAULT_DATE_LOCALE, fallback = "-"): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(value: string | Date | null | undefined, locale = DEFAULT_DATE_LOCALE, fallback = "-"): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleString(locale);
}

export function formatDurationFromMs(ms: number, fallback = "—"): string {
  if (!Number.isFinite(ms) || ms < 0) return fallback;
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatDurationFromMinutes(minutes: number, fallback = "—"): string {
  if (!Number.isFinite(minutes) || minutes < 0) return fallback;
  return formatDurationFromMs(minutes * 60000, fallback);
}
