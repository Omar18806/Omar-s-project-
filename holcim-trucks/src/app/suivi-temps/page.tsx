"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Timer,
  Package,
  Layers,
  Truck,
  Activity,
  AlertCircle,
  CircleDot,
  ListFilter,
} from "lucide-react";
import { formatDate as formatDateValue, formatDurationFromMs, formatTime as formatTimeValue } from "@/lib/domain/formatters";
import { isVracLoadingType, normalizeLoadingType } from "@/lib/domain/loadingType";
import { getTruckStatusLabel, normalizeTruckStatus } from "@/lib/domain/truckStatus";

/**
 * Existing Truck timestamps (Prisma, no workflow changes):
 *
 * Common:
 * - arrivalTime: set at registration (porte / VRAC saisie).
 *
 * Sac / palettiseur (non-VRAC):
 * - gateOpenedAt: authorization/access time (current workflow timestamp).
 * - factoryEntryTime: observation-only HistoryLog timestamp from FACTORY_ENTRY_CONFIRMED.
 * - logisticsValidationTime: HistoryLog timestamp from VALIDATION_LOGISTIQUE when available.
 * - loadingStart: set when expedition starts loading (PATCH -> EN_CHARGEMENT).
 * - loadingEnd: set when expedition ends loading / final prep (PATCH -> CHARGE).
 * - finalizedAt: HistoryLog timestamp from FINALISATION_CAMION when available.
 *
 * VRAC:
 * - entryTime + loadingStartTime: set together on authorize.
 * - loadingEndTime + exitTime: set on VRAC complete.
 *
 * KPI model (no workflow/status changes):
 * - Parking: arrival -> authorization.
 * - Circulation: authorization -> factory entry.
 * - Logistique: factory entry -> logistics validation.
 * - Attente chargement: logistics validation -> loading start.
 * - Expedition: loading start -> loading end.
 * - Sortie: loading end -> logistics finalization.
 * - Temps Total: sum of the visible KPI durations.
 */

const PARK_WARN_MIN = 30;
const PARK_DANGER_MIN = 40;
const LOAD_WARN_MIN = 20;
const LOAD_DANGER_MIN = 35;

type TruckRow = {
  id: string;
  matricule: string;
  status: string;
  loadingType?: string | null;
  arrivalTime: string;
  authorizationTime?: string | null;
  gateOpenedAt?: string | null;
  factoryEntryTime?: string | null;
  logisticsValidationTime?: string | null;
  loadingStart?: string | null;
  loadingEnd?: string | null;
  finalizedAt?: string | null;
  entryTime?: string | null;
  loadingStartTime?: string | null;
  loadingEndTime?: string | null;
  exitTime?: string | null;
  updatedAt?: string | null;
  commentaires?: string | null;
  client?: { name?: string } | null;
};

type RowComputed = {
  t: TruckRow;
  porteMs: number | null;
  porteOngoing: boolean;
  circulationMs: number | null;
  circulationOngoing: boolean;
  logistiqueMs: number | null;
  logistiqueOngoing: boolean;
  logistiqueFallback: boolean;
  attenteChargementMs: number | null;
  attenteChargementOngoing: boolean;
  attenteChargementFallback: boolean;
  chargementMs: number | null;
  chargementOngoing: boolean;
  expeditionMs: number | null;
  expeditionOngoing: boolean;
  expeditionFallback: boolean;
  porteMin: number;
  circulationMin: number;
  logistiqueMin: number;
  attenteChargementMin: number;
  chargementMin: number;
  expeditionMin: number;
  totalCycleMs: number | null;
  totalCycleOngoing: boolean;
  totalCycleFallback: boolean;
  totalCycleMin: number;
};

type SectionKey = "sac" | "palettiseur" | "vrac" | "other";

function isVrac(t: TruckRow) {
  return isVracLoadingType(t.loadingType);
}

function transporteurHint(commentaires: string | null | undefined) {
  if (!commentaires) return undefined;
  const first = commentaires.split("|")[0]?.trim();
  return first || undefined;
}

function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function authorizationTime(t: TruckRow): Date | null {
  if (isVrac(t)) return parseDate(t.authorizationTime);
  return parseDate(t.gateOpenedAt);
}

function factoryEntryTime(t: TruckRow): Date | null {
  if (isVrac(t)) return parseDate(t.entryTime);
  return parseDate(t.factoryEntryTime);
}

function logisticsValidationTime(
  t: TruckRow,
  fallbackLoadingStart: Date | null
): { date: Date | null; fallback: boolean; loadStartFallback: boolean } {
  const explicit = parseDate(t.logisticsValidationTime);
  if (explicit) return { date: explicit, fallback: false, loadStartFallback: false };

  if (isVrac(t)) {
    const fallback = fallbackLoadingStart || parseDate(t.authorizationTime);
    return { date: fallback, fallback: !!fallback, loadStartFallback: !!fallbackLoadingStart };
  }

  const status = normalizeTruckStatus(t.status);
  const updated = parseDate(t.updatedAt);
  if (status === "VALIDE_LOGISTIQUE" && updated) {
    return { date: updated, fallback: true, loadStartFallback: false };
  }

  if (fallbackLoadingStart) {
    return { date: fallbackLoadingStart, fallback: true, loadStartFallback: true };
  }

  return { date: null, fallback: false, loadStartFallback: false };
}

function loadingStart(t: TruckRow): Date | null {
  if (isVrac(t)) return parseDate(t.loadingStartTime);
  return parseDate(t.loadingStart);
}

function loadingEnd(t: TruckRow): Date | null {
  if (isVrac(t)) {
    const le = parseDate(t.loadingEndTime);
    const ex = parseDate(t.exitTime);
    if (le && ex) return le.getTime() <= ex.getTime() ? le : ex;
    return le || ex;
  }
  return parseDate(t.loadingEnd);
}

function finalizationEnd(t: TruckRow): { date: Date | null; fallback: boolean } {
  const explicitExit = parseDate(t.exitTime);
  if (explicitExit) return { date: explicitExit, fallback: false };

  const explicitFinalization = parseDate(t.finalizedAt);
  if (explicitFinalization) return { date: explicitFinalization, fallback: false };

  if (normalizeTruckStatus(t.status) === "TERMINE") {
    const updated = parseDate(t.updatedAt);
    if (updated) return { date: updated, fallback: true };
  }

  return { date: null, fallback: false };
}

function durationMs(start: Date | null, end: Date | null): number | null {
  if (!start || !end) return null;
  return Math.max(0, end.getTime() - start.getTime());
}

function formatDatePart(d: Date | null): string {
  return formatDateValue(d, "fr-FR", "—");
}

function formatTimePart(d: Date | null): string {
  return formatTimeValue(d, "fr-FR", "—");
}

function clientLabel(t: TruckRow) {
  if (t.client?.name) return t.client.name;
  if (isVrac(t)) return transporteurHint(t.commentaires) || "—";
  return "—";
}

/** UI-only: pill styling from same thresholds as before (no calculation change). */
function durationPillClass(ongoing: boolean, minutes: number, warn: number, danger: number): string {
  if (!ongoing || !Number.isFinite(minutes)) {
    return "border border-slate-200/90 bg-slate-50 text-slate-800 shadow-inner";
  }
  if (minutes >= danger) {
    return "border border-red-300/90 bg-red-100 text-red-950 shadow-sm ring-1 ring-red-200/60";
  }
  if (minutes >= warn) {
    return "border border-amber-300/90 bg-amber-100 text-amber-950 shadow-sm ring-1 ring-amber-200/60";
  }
  return "border border-sky-300/80 bg-sky-50 text-sky-950 shadow-sm ring-1 ring-sky-200/50";
}

function DurationPill({
  ms,
  ongoing,
  minutes,
  warn,
  danger,
  pulseClass,
  fallback = false,
}: {
  ms: number | null;
  ongoing: boolean;
  minutes: number;
  warn: number;
  danger: number;
  pulseClass: string;
  fallback?: boolean;
}) {
  const pillClass = durationPillClass(ongoing, minutes, warn, danger);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-semibold tabular-nums ${pillClass}`}>
      {ongoing && <CircleDot className={`h-3.5 w-3.5 shrink-0 animate-pulse ${pulseClass}`} aria-hidden />}
      {ms != null ? formatDurationFromMs(ms) : "—"}
      {ongoing && (
        <span className="font-sans text-[10px] font-normal uppercase tracking-wide text-slate-500">live</span>
      )}
      {fallback && !ongoing && ms != null && (
        <span className="font-sans text-[10px] font-normal uppercase tracking-wide text-slate-500">approx.</span>
      )}
    </span>
  );
}

function bucketForTruck(t: TruckRow): SectionKey {
  const lt = normalizeLoadingType(t.loadingType);
  if (lt === "vrac") return "vrac";
  if (lt === "sac") return "sac";
  if (lt === "palettiseur") return "palettiseur";
  return "other";
}

const SECTION_META: Record<
  SectionKey,
  { title: string; subtitle: string; icon: typeof Package; accent: string }
> = {
  sac: {
    title: "Sac",
    subtitle: "Flux palettisé — sacs",
    icon: Package,
    accent: "from-orange-600/90 to-amber-700/90",
  },
  palettiseur: {
    title: "Palettiseur",
    subtitle: "Palettisation et palettes",
    icon: Layers,
    accent: "from-sky-700/95 to-blue-800/95",
  },
  vrac: {
    title: "VRAC",
    subtitle: "Transport en vrac",
    icon: Truck,
    accent: "from-violet-700/95 to-indigo-900/95",
  },
  other: {
    title: "Autre",
    subtitle: "Type de chargement non classé",
    icon: Activity,
    accent: "from-slate-600 to-slate-800",
  },
};

const SECTION_ORDER: SectionKey[] = ["sac", "palettiseur", "vrac", "other"];

function statusBadge(status: string): { label: string; className: string } {
  const s = normalizeTruckStatus(status);
  const base = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase border shadow-sm";
  switch (s) {
    case "EN_ATTENTE":
      return { label: "En attente", className: `${base} border-amber-300/80 bg-amber-100 text-amber-950` };
    case "ACCES_AUTORISE":
      return { label: "Accès autorisé", className: `${base} border-cyan-400/70 bg-cyan-100 text-cyan-950` };
    case "VALIDE_LOGISTIQUE":
      return { label: "Validé logistique", className: `${base} border-indigo-300/80 bg-indigo-100 text-indigo-950` };
    case "EN_CHARGEMENT":
      return { label: "En chargement", className: `${base} border-orange-400/80 bg-orange-100 text-orange-950 ring-1 ring-orange-300/40` };
    case "CHARGE":
      return { label: "Chargé", className: `${base} border-emerald-400/70 bg-emerald-100 text-emerald-950` };
    case "TERMINE":
      return { label: "Terminé", className: `${base} border-slate-400/60 bg-slate-200 text-slate-900` };
    default:
      return {
        label: getTruckStatusLabel(status),
        className: `${base} border-slate-300/80 bg-slate-100 text-slate-800`,
      };
  }
}

/** Same finished list as Historique (last 100 TERMINE by exitTime). */
function mergeActiveAndFinished(mainList: TruckRow[], finishedList: TruckRow[]): TruckRow[] {
  const byId = new Map<string, TruckRow>();
  for (const t of mainList) {
    if (t.status !== "TERMINE") byId.set(t.id, t);
  }
  for (const t of finishedList) {
    byId.set(t.id, t);
  }
  const merged = Array.from(byId.values());
  const lastActivityMs = (t: TruckRow) =>
    parseDate(t.exitTime)?.getTime() ??
    loadingEnd(t)?.getTime() ??
    parseDate(t.arrivalTime)?.getTime() ??
    0;
  merged.sort((a, b) => lastActivityMs(b) - lastActivityMs(a));
  return merged;
}

function groupRowsBySection(rows: RowComputed[]): { key: SectionKey; rows: RowComputed[] }[] {
  const buckets: Record<SectionKey, RowComputed[]> = {
    sac: [],
    palettiseur: [],
    vrac: [],
    other: [],
  };
  for (const row of rows) {
    buckets[bucketForTruck(row.t)].push(row);
  }
  return SECTION_ORDER.map((key) => ({ key, rows: buckets[key] })).filter((s) => s.rows.length > 0);
}

export default function SuiviTempsPage() {
  const [trucks, setTrucks] = useState<TruckRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [activeFilter, setActiveFilter] = useState<"all" | SectionKey>("all");

  const fetchTrucks = useCallback(async () => {
    setLoading(true);
    try {
      const param = encodeURIComponent("sac,palettiseur,palittiseur,vrac");
      const [resMain, resFinished] = await Promise.all([
        fetch(`/api/trucks?loadingType=${param}`),
        fetch("/api/trucks/finished"),
      ]);

      const mainData = resMain.ok ? await resMain.json() : [];
      const finishedData = resFinished.ok ? await resFinished.json() : [];
      const mainList = Array.isArray(mainData) ? mainData : [];
      const finishedList = Array.isArray(finishedData) ? finishedData : [];

      setTrucks(mergeActiveAndFinished(mainList as TruckRow[], finishedList as TruckRow[]));
    } catch {
      setTrucks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTrucks();
  }, [fetchTrucks]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const rows = useMemo(() => {
    return trucks.map((t) => {
      const arrival = parseDate(t.arrivalTime);
      const authorization = authorizationTime(t);
      const factoryEntry = factoryEntryTime(t);
      const lStart = loadingStart(t);
      const lEnd = loadingEnd(t);
      const validation = logisticsValidationTime(t, lStart);
      const finalization = finalizationEnd(t);
      const status = normalizeTruckStatus(t.status);

      let porteMs = durationMs(arrival, authorization || lStart);
      let porteOngoing = false;
      if (porteMs == null && arrival && !authorization && !lStart && status === "EN_ATTENTE") {
        porteMs = durationMs(arrival, now);
        porteOngoing = true;
      }

      let circulationMs = durationMs(authorization, factoryEntry);
      let circulationOngoing = false;
      if (circulationMs == null && authorization && !factoryEntry && !lStart && status === "ACCES_AUTORISE") {
        circulationMs = durationMs(authorization, now);
        circulationOngoing = true;
      }

      let logistiqueMs = durationMs(factoryEntry, validation.date);
      let logistiqueOngoing = false;
      let logistiqueFallback = validation.fallback;
      if (logistiqueMs == null && factoryEntry && !validation.date && (status === "ACCES_AUTORISE" || status === "VALIDE_LOGISTIQUE")) {
        logistiqueMs = durationMs(factoryEntry, now);
        logistiqueOngoing = true;
      }
      if (logistiqueMs == null && !factoryEntry && authorization && validation.date) {
        logistiqueMs = durationMs(authorization, validation.date);
        logistiqueFallback = true;
      }

      let attenteChargementMs = validation.loadStartFallback ? null : durationMs(validation.date, lStart);
      let attenteChargementOngoing = false;
      const attenteChargementFallback = validation.fallback;
      if (attenteChargementMs == null && validation.date && !lStart && status === "VALIDE_LOGISTIQUE") {
        attenteChargementMs = durationMs(validation.date, now);
        attenteChargementOngoing = true;
      }

      let chargementMs: number | null = null;
      let chargementOngoing = false;
      if (lStart) {
        const end = lEnd || now;
        chargementMs = durationMs(lStart, end);
        chargementOngoing = !lEnd;
      }

      let expeditionMs = durationMs(lEnd, finalization.date);
      let expeditionOngoing = false;
      if (expeditionMs == null && lEnd && !finalization.date && status === "CHARGE") {
        expeditionMs = durationMs(lEnd, now);
        expeditionOngoing = true;
      }

      const porteMin = porteMs != null ? porteMs / 60000 : NaN;
      const circulationMin = circulationMs != null ? circulationMs / 60000 : NaN;
      const logistiqueMin = logistiqueMs != null ? logistiqueMs / 60000 : NaN;
      const attenteChargementMin = attenteChargementMs != null ? attenteChargementMs / 60000 : NaN;
      const chargementMin = chargementMs != null ? chargementMs / 60000 : NaN;
      const expeditionMin = expeditionMs != null ? expeditionMs / 60000 : NaN;
      const cycleParts = [
        { ms: porteMs, ongoing: porteOngoing, fallback: false },
        { ms: circulationMs, ongoing: circulationOngoing, fallback: false },
        { ms: logistiqueMs, ongoing: logistiqueOngoing, fallback: logistiqueFallback },
        { ms: attenteChargementMs, ongoing: attenteChargementOngoing, fallback: attenteChargementFallback },
        { ms: chargementMs, ongoing: chargementOngoing, fallback: false },
        { ms: expeditionMs, ongoing: expeditionOngoing, fallback: finalization.fallback },
      ];
      const totalCycleMs = cycleParts.some((part) => part.ms != null)
        ? cycleParts.reduce((sum, part) => sum + (part.ms ?? 0), 0)
        : null;
      const totalCycleOngoing = cycleParts.some((part) => part.ongoing);
      const totalCycleFallback = cycleParts.some((part) => part.ms != null && part.fallback);
      const totalCycleMin = totalCycleMs != null ? totalCycleMs / 60000 : NaN;

      return {
        t,
        porteMs,
        porteOngoing,
        circulationMs,
        circulationOngoing,
        logistiqueMs,
        logistiqueOngoing,
        logistiqueFallback,
        attenteChargementMs,
        attenteChargementOngoing,
        attenteChargementFallback,
        chargementMs,
        chargementOngoing,
        expeditionMs,
        expeditionOngoing,
        expeditionFallback: finalization.fallback,
        porteMin,
        circulationMin,
        logistiqueMin,
        attenteChargementMin,
        chargementMin,
        expeditionMin,
        totalCycleMs,
        totalCycleOngoing,
        totalCycleFallback,
        totalCycleMin,
      };
    });
  }, [trucks, now]);

  const sections = useMemo(() => {
    const grouped = groupRowsBySection(rows);
    if (activeFilter === "all") return grouped;
    return grouped.filter((s) => s.key === activeFilter);
  }, [rows, activeFilter]);

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100 -m-8 p-6 sm:p-8">
      <div className="mx-auto max-w-[1600px] space-y-8">
        {/* Hero */}
        <header className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm ring-1 ring-slate-900/5">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-slate-700 via-blue-700 to-slate-700" />
          <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-start sm:justify-between sm:p-8">
            <div className="flex gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-lg shadow-slate-900/20">
                <Timer className="h-7 w-7" strokeWidth={1.75} />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">Suivi opérationnel</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Suivi des temps</h1>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
                  Parking, circulation, logistique, attente chargement, expedition et sortie — mise à jour temps réel des durées en cours.
                  Historique aligné sur la page Historique (100 derniers terminés). Date = jour d&apos;arrivée.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Temps actif hors chargement: ≥{PARK_WARN_MIN} min ambre · ≥{PARK_DANGER_MIN} min rouge
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                <span>
                  Expedition/sortie active: ≥{LOAD_WARN_MIN} min ambre · ≥{LOAD_DANGER_MIN} min rouge
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Filter buttons */}
        <div className="flex flex-wrap gap-2">
          {([
            { key: "all" as const, label: "Tous", icon: ListFilter },
            { key: "sac" as const, label: "SAC", icon: Package },
            { key: "palettiseur" as const, label: "PALETTISEUR", icon: Layers },
            { key: "vrac" as const, label: "VRAC", icon: Truck },
          ] as const).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveFilter(key)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all shadow-sm ${
                activeFilter === key
                  ? "bg-slate-900 text-white shadow-md ring-1 ring-slate-700"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 hover:text-slate-800"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/80">
            <div className="flex flex-col items-center gap-3 text-slate-500">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
              <p className="text-sm font-medium">Chargement des données…</p>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-slate-600">Aucun camion à afficher.</p>
          </div>
        ) : (
          <div className="space-y-10">
            {sections.map(({ key, rows: sectionRows }) => {
              const meta = SECTION_META[key];
              const Icon = meta.icon;
              return (
                <section
                  key={key}
                  className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-md shadow-slate-900/5 ring-1 ring-slate-900/[0.04]"
                >
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r px-5 py-4 text-white ${meta.accent}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 backdrop-blur-sm">
                        <Icon className="h-5 w-5" strokeWidth={2} />
                      </span>
                      <div>
                        <h2 className="text-lg font-bold tracking-tight">{meta.title}</h2>
                        <p className="text-xs font-medium text-white/80">{meta.subtitle}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-black/20 px-3 py-1 text-xs font-semibold tabular-nums backdrop-blur-sm">
                      {sectionRows.length} camion{sectionRows.length > 1 ? "s" : ""}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1750px] border-collapse text-left text-xs sm:text-sm">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-slate-700 bg-slate-900 text-[11px] font-semibold uppercase tracking-wider text-slate-200 shadow-md">
                          <th className="whitespace-nowrap px-4 py-3.5 first:pl-6">Matricule</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Client</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Statut</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Date</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Heure arrivée</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Autorisation</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Entrée usine</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Validation logistique</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Début chargement</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Fin chargement</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Finalisation</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Parking</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Circulation</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Logistique</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Att. Charg.</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Expédition</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Sortie</th>
                          <th className="whitespace-nowrap px-4 py-3.5">Temps Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {sectionRows.map(
                          ({
                            t,
                            porteMs,
                            porteOngoing,
                            circulationMs,
                            circulationOngoing,
                            logistiqueMs,
                            logistiqueOngoing,
                            logistiqueFallback,
                            attenteChargementMs,
                            attenteChargementOngoing,
                            attenteChargementFallback,
                            chargementMs,
                            chargementOngoing,
                            expeditionMs,
                            expeditionOngoing,
                            expeditionFallback,
                            porteMin,
                            circulationMin,
                            logistiqueMin,
                            attenteChargementMin,
                            chargementMin,
                            expeditionMin,
                            totalCycleMs,
                            totalCycleOngoing,
                            totalCycleFallback,
                            totalCycleMin,
                          }) => {
                            const arrival = parseDate(t.arrivalTime);
                            const authorization = authorizationTime(t);
                            const factoryEntry = factoryEntryTime(t);
                            const loadStart = loadingStart(t);
                            const loadEnd = loadingEnd(t);
                            const validation = logisticsValidationTime(t, loadStart);
                            const finalization = finalizationEnd(t);
                            const badge = statusBadge(t.status);
                            return (
                              <tr
                                key={t.id}
                                className="group transition-colors hover:bg-slate-50/90"
                              >
                                <td className="whitespace-nowrap px-4 py-3.5 pl-6 font-mono text-sm font-semibold tracking-tight text-slate-900 first:rounded-none">
                                  {t.matricule}
                                </td>
                                <td className="max-w-[min(180px,28vw)] truncate px-4 py-3.5 text-slate-700" title={clientLabel(t)}>
                                  {clientLabel(t)}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5">
                                  <span className={badge.className}>{badge.label}</span>
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-500">{formatDatePart(arrival)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums font-medium text-slate-800">{formatTimePart(arrival)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-800">{formatTimePart(authorization)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-800">{formatTimePart(factoryEntry)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-800">{formatTimePart(validation.date)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-800">{formatTimePart(loadStart)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-800">{formatTimePart(loadEnd)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-800">{formatTimePart(finalization.date)}</td>
                                <td className="whitespace-nowrap px-4 py-3.5">
                                  <DurationPill ms={porteMs} ongoing={porteOngoing} minutes={porteMin} warn={PARK_WARN_MIN} danger={PARK_DANGER_MIN} pulseClass="text-sky-600" />
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5">
                                  <DurationPill ms={circulationMs} ongoing={circulationOngoing} minutes={circulationMin} warn={PARK_WARN_MIN} danger={PARK_DANGER_MIN} pulseClass="text-cyan-600" />
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5">
                                  <DurationPill ms={logistiqueMs} ongoing={logistiqueOngoing} minutes={logistiqueMin} warn={PARK_WARN_MIN} danger={PARK_DANGER_MIN} pulseClass="text-indigo-600" fallback={logistiqueFallback} />
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5">
                                  <DurationPill ms={attenteChargementMs} ongoing={attenteChargementOngoing} minutes={attenteChargementMin} warn={PARK_WARN_MIN} danger={PARK_DANGER_MIN} pulseClass="text-violet-600" fallback={attenteChargementFallback} />
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5">
                                  <DurationPill ms={chargementMs} ongoing={chargementOngoing} minutes={chargementMin} warn={LOAD_WARN_MIN} danger={LOAD_DANGER_MIN} pulseClass="text-orange-600" />
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5">
                                  <DurationPill ms={expeditionMs} ongoing={expeditionOngoing} minutes={expeditionMin} warn={LOAD_WARN_MIN} danger={LOAD_DANGER_MIN} pulseClass="text-emerald-600" fallback={expeditionFallback} />
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5 pr-6">
                                  <DurationPill ms={totalCycleMs} ongoing={totalCycleOngoing} minutes={totalCycleMin} warn={Number.POSITIVE_INFINITY} danger={Number.POSITIVE_INFINITY} pulseClass="text-blue-600" fallback={totalCycleFallback} />
                                </td>
                              </tr>
                            );
                          }
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}
