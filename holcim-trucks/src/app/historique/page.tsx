"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { History, Truck, Search, Package, Trash2, AlertTriangle, ListFilter, BarChart3, Table2, Building2, ShoppingBag, Layers, FlaskConical } from "lucide-react";
import { parseProductBreakdown } from "@/lib/productBreakdown";
import { formatDate as formatDateValue, formatDecimal, formatTime as formatTimeValue } from "@/lib/domain/formatters";
import { getLoadingTypeLabel, isPalettiseurLoadingType, isVracLoadingType, normalizeLoadingType } from "@/lib/domain/loadingType";
import { calculateEstimatedBags, formatEstimatedBags } from "@/lib/domain/reporting";

interface FinishedTruck {
  id: string;
  matricule: string;
  loadingType: string | null;
  productType: string | null;
  quantity: number;
  quality: string | null;
  bonDeLogon: string | null;
  productBreakdown: string | null;
  vracCommand: string | null;
  commentaires: string | null;
  codeVAS: string | null;
  client: { id: string; name: string } | null;
  arrivalTime: string;
  exitTime: string | null;
  loadingEnd: string | null;
  finalizedBy?: { id: string; name: string | null; email: string | null; role: string | null } | null;
  finalizedAt?: string | null;
  finalizationSource?: string | null;
  updatedAt: string;
  createdAt: string;
}

type LoadingFilter = "tous" | "sac" | "palettiseur" | "vrac";
type ViewMode = "liste" | "rapport";
type ExpeditionReportGroup = {
  key: string;
  label: string;
  subtitle: string;
  count: number;
  sac: number;
  palettiseur: number;
  totalQuantity: number;
  estimatedBags: number;
};

const LOADING_LABELS: Record<LoadingFilter, string> = {
  tous: "Tous",
  sac: "SAC",
  palettiseur: "PALETTISEUR",
  vrac: "VRAC",
};

const qualityBadgeClass = (quality: string) => {
  const colors: Record<string, string> = {
    CLC_45: "bg-gray-100 text-gray-800 ring-gray-300/50",
    CPJ_55: "bg-blue-100 text-blue-800 ring-blue-300/50",
    CPJ_55_PLUS: "bg-green-100 text-green-800 ring-green-300/50",
  };
  const c = colors[quality] || "bg-yellow-100 text-yellow-800 ring-yellow-300/50";
  return `inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold ring-1 ${c}`;
};

const sortieTime = (t: FinishedTruck): string | null =>
  t.exitTime || t.loadingEnd || t.updatedAt;

const getExpeditionGroup = (t: FinishedTruck) => {
  const user = t.finalizedBy;
  if (!user) {
    return { key: "unassigned", label: "Non attribué", subtitle: "Historique sans finalisateur identifié" };
  }

  const identity = `${user.name || ""} ${user.email || ""}`.toLowerCase();
  if (identity.includes("poste 1") || identity.includes("poste1") || identity.includes("expedition1")) {
    return { key: "poste-1", label: "Poste 1", subtitle: user.name || user.email || "Expedition Poste 1" };
  }
  if (identity.includes("poste 2") || identity.includes("poste2") || identity.includes("expedition2")) {
    return { key: "poste-2", label: "Poste 2", subtitle: user.name || user.email || "Expedition Poste 2" };
  }

  return {
    key: user.id || user.email || "unknown-user",
    label: user.name || user.email || "Compte expedition",
    subtitle: user.role || "Utilisateur",
  };
};

const operationTimestampMs = (t: FinishedTruck): number => {
  const primary = sortieTime(t);
  const parsed = primary ? new Date(primary).getTime() : NaN;
  if (Number.isFinite(parsed)) return parsed;

  const created = new Date(t.createdAt).getTime();
  return Number.isFinite(created) ? created : 0;
};

export default function HistoriquePage() {
  const { data: session } = useSession();
  const [trucks, setTrucks] = useState<FinishedTruck[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingFilter, setLoadingFilter] = useState<LoadingFilter>("tous");
  const [viewMode, setViewMode] = useState<ViewMode>("liste");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => {
    fetchFinishedTrucks();
  }, []);

  const fetchFinishedTrucks = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/trucks/finished");
      if (!response.ok) { setTrucks([]); return; }
      const ct = response.headers.get("content-type");
      if (!ct || !ct.includes("application/json")) { setTrucks([]); return; }
      const text = await response.text();
      if (!text || text.trim() === "") { setTrucks([]); return; }
      try { setTrucks(Array.isArray(JSON.parse(text)) ? JSON.parse(text) : []); }
      catch { setTrucks([]); }
    } catch { setTrucks([]); }
    finally { setLoading(false); }
  };

  const handleDeleteAllHistory = async () => {
    setDeleteLoading(true);
    try {
      const res = await fetch("/api/trucks/finished", { method: "DELETE" });
      if (res.ok) {
        const r = await res.json();
        alert(`Succès! ${r.deletedCount} camion(s) terminé(s) supprimé(s).`);
        setTrucks([]);
        setShowDeleteConfirm(false);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Erreur: ${err.error || "Échec"}`);
      }
    } catch { alert("Erreur"); }
    finally { setDeleteLoading(false); }
  };

  const isAdmin = (session?.user as any)?.role === "ADMIN";
  const isExpeditionUser = (session?.user as any)?.role === "AGENT_EXPEDITION";
  const canViewOperationalReport = isAdmin || isExpeditionUser;

  useEffect(() => {
    if (!canViewOperationalReport && viewMode === "rapport") {
      setViewMode("liste");
    }
  }, [canViewOperationalReport, viewMode]);

  const filteredTrucks = useMemo(() => {
    let list = trucks;
    if (loadingFilter !== "tous") {
      const type = (t: FinishedTruck) => normalizeLoadingType(t.loadingType) === loadingFilter;
      list = list.filter(type);
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(t =>
        t.matricule.toLowerCase().includes(q) ||
        t.client?.name?.toLowerCase().includes(q) ||
        (t.quality ?? "").toLowerCase().includes(q) ||
        (t.productType ?? "").toLowerCase().includes(q) ||
        (t.bonDeLogon ?? "").toLowerCase().includes(q) ||
        (t.vracCommand ?? "").toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      const diff = operationTimestampMs(b) - operationTimestampMs(a);
      if (diff !== 0) return diff;

      const createdDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (Number.isFinite(createdDiff) && createdDiff !== 0) return createdDiff;

      return b.id.localeCompare(a.id);
    });
  }, [trucks, loadingFilter, searchQuery]);

  const formatDate = (iso: string | null) =>
    formatDateValue(iso, "fr-TN", "-");

  const formatTime = (iso: string | null) =>
    formatTimeValue(iso, "fr-TN", "-");

  const formatQuantity = (value: number, digits = 2) => `${formatDecimal(value, digits)} T`;

  const typeBadge = (type: string | null) => {
    const normalized = normalizeLoadingType(type);
    const label = getLoadingTypeLabel(type);
    const colors: Record<string, string> = { vrac: "bg-purple-100 text-purple-800", sac: "bg-amber-100 text-amber-800", palettiseur: "bg-blue-100 text-blue-800" };
    return <span className={`px-2.5 py-1 text-xs font-semibold rounded-full ${colors[normalized] || "bg-gray-100 text-gray-800"}`}>{label}</span>;
  };

  const getClientName = (t: FinishedTruck) => {
    if (t.client?.name) return t.client.name;
    if (isVracLoadingType(t.loadingType)) {
      const first = t.commentaires?.split("|")[0]?.trim();
      return first || "-";
    }
    return "-";
  };

  const reportTrucks = filteredTrucks;

  // ---- Rapport Journalier aggregation (SAC + PALETTISEUR only) ----
  const dailyReport = useMemo(() => {
    const byQuality = new Map<string, { count: number; totalQuantity: number; sac: number; palettiseur: number; estimatedBags: number; expeditionGroups: Map<string, ExpeditionReportGroup> }>();
    const byExpedition = new Map<string, ExpeditionReportGroup>();
    const nonVrac = reportTrucks.filter(t => !isVracLoadingType(t.loadingType));

    const ensureQuality = (quality: string) => {
      if (!byQuality.has(quality)) {
        byQuality.set(quality, { count: 0, totalQuantity: 0, sac: 0, palettiseur: 0, estimatedBags: 0, expeditionGroups: new Map() });
      }
      return byQuality.get(quality)!;
    };

    const addExpeditionTotals = (
      groups: Map<string, ExpeditionReportGroup>,
      group: ReturnType<typeof getExpeditionGroup>,
      loadingType: string,
      quantity: number,
      estimatedBags: number,
      count = 1
    ) => {
      if (!groups.has(group.key)) {
        groups.set(group.key, { key: group.key, label: group.label, subtitle: group.subtitle, count: 0, sac: 0, palettiseur: 0, totalQuantity: 0, estimatedBags: 0 });
      }
      const data = groups.get(group.key)!;
      data.count += count;
      data.totalQuantity += quantity;
      data.estimatedBags += estimatedBags;
      if (loadingType === "sac") data.sac += quantity;
      else if (loadingType === "palettiseur") data.palettiseur += quantity;
    };

    for (const t of nonVrac) {
      const isPal = isPalettiseurLoadingType(t.loadingType);
      const lt = normalizeLoadingType(t.loadingType);
      const group = getExpeditionGroup(t);

      if (isPal && t.productBreakdown) {
        const entries = parseProductBreakdown(t.productBreakdown);
        for (const e of entries) {
          const key = e.qualite;
          const d = ensureQuality(key);
          const estimatedBags = calculateEstimatedBags({ quality: key, tonnes: e.quantite });
          d.count += 1;
          d.totalQuantity += e.quantite;
          d.estimatedBags += estimatedBags;
          if (lt === "palettiseur") d.palettiseur += e.quantite;
          addExpeditionTotals(d.expeditionGroups, group, lt, e.quantite, estimatedBags);
          addExpeditionTotals(byExpedition, group, lt, e.quantite, estimatedBags);
        }
      } else {
        const key = t.quality || t.productType || "N/A";
        const d = ensureQuality(key);
        const estimatedBags = calculateEstimatedBags({ quality: key, tonnes: t.quantity });
        d.count += 1;
        d.totalQuantity += t.quantity;
        d.estimatedBags += estimatedBags;
        if (lt === "sac") d.sac += t.quantity;
        else if (lt === "palettiseur") d.palettiseur += t.quantity;
        addExpeditionTotals(d.expeditionGroups, group, lt, t.quantity, estimatedBags);
        addExpeditionTotals(byExpedition, group, lt, t.quantity, estimatedBags);
      }
    }

    const entries = Array.from(byQuality.entries())
      .map(([quality, data]) => ({
        quality,
        count: data.count,
        totalQuantity: data.totalQuantity,
        sac: data.sac,
        palettiseur: data.palettiseur,
        estimatedBags: data.estimatedBags,
        expeditionGroups: Array.from(data.expeditionGroups.values()).sort((a, b) => b.totalQuantity - a.totalQuantity),
      }))
      .sort((a, b) => b.totalQuantity - a.totalQuantity);

    const totals = entries.reduce((acc, e) => ({
      totalTrucks: acc.totalTrucks + e.count,
      totalQuantity: acc.totalQuantity + e.totalQuantity,
      estimatedBags: acc.estimatedBags + e.estimatedBags,
    }), { totalTrucks: 0, totalQuantity: 0, estimatedBags: 0 });

    const expeditionGroups = Array.from(byExpedition.values()).sort((a, b) => b.totalQuantity - a.totalQuantity);

    return { entries, totals, expeditionGroups };
  }, [reportTrucks]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
            <History className="w-8 h-8 text-blue-600" />
            Historique
          </h1>
          <p className="text-gray-500 mt-2">
            Rapport des sorties et production — {viewMode === "rapport" ? dailyReport.totals.totalTrucks : filteredTrucks.length} camion(s)
          </p>
        </div>
        {isAdmin && (
          <button onClick={() => setShowDeleteConfirm(true)}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors">
            <Trash2 className="w-4 h-4" /> Supprimer tout
          </button>
        )}
      </div>

      {/* Loading type filter tabs */}
      <div className="flex gap-2">
        {(Object.keys(LOADING_LABELS) as LoadingFilter[]).map((tab) => {
          const isDisabled = viewMode === "rapport" && tab === "vrac";
          return (
            <button key={tab} onClick={() => !isDisabled && setLoadingFilter(tab)}
              disabled={isDisabled}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                loadingFilter === tab
                  ? "bg-blue-600 text-white shadow-sm"
                  : isDisabled
                    ? "bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed"
                    : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50"
              }`}>
              {tab === "vrac" ? <Truck className="w-4 h-4" /> : <ListFilter className="w-4 h-4" />}
              {LOADING_LABELS[tab]}
            </button>
          );
        })}
      </div>

      {/* View mode sub-tabs */}
      <div className="flex gap-2 border-b border-gray-200 pb-2">
        <button onClick={() => setViewMode("liste")}
          className={`flex items-center gap-2 px-4 py-2 rounded-t-lg text-sm font-medium transition-colors ${
            viewMode === "liste"
              ? "bg-white text-blue-600 border border-b-white border-gray-200 -mb-[3px] shadow-sm"
              : "text-gray-500 hover:text-gray-700"
          }`}>
          <Table2 className="w-4 h-4" /> Liste des sorties
        </button>
        {canViewOperationalReport && (
          <button onClick={() => { setViewMode("rapport"); if (loadingFilter === "vrac") setLoadingFilter("tous"); }}
            className={`flex items-center gap-2 px-4 py-2 rounded-t-lg text-sm font-medium transition-colors ${
              viewMode === "rapport"
                ? "bg-white text-blue-600 border border-b-white border-gray-200 -mb-[3px] shadow-sm"
                : "text-gray-500 hover:text-gray-700"
            }`}>
            <BarChart3 className="w-4 h-4" /> Rapport journalier
          </button>
        )}
      </div>

      {/* Search (only in list view) */}
      {viewMode === "liste" && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          <div className="p-4 border-b border-gray-100">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input type="text"
                placeholder="Rechercher par matricule, client, qualité, bon de logon..."
                value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                {loadingFilter === "vrac" ? (
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Camion</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Conducteur</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Transporteur</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Commande</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qualité</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qté</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date sortie</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Camion</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Client</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qualité / Produit</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qté (T)</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Bon de Logon</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date sortie</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Heure</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredTrucks.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-gray-500">Aucun camion trouvé</td>
                  </tr>
                ) : (
                  filteredTrucks.map((truck) => {
                    const isVrac = isVracLoadingType(truck.loadingType);
                    const isPal = isPalettiseurLoadingType(truck.loadingType);
                    const [transporteur, nomConducteur] = truck.commentaires?.split(" | ") || [];
                    const sortie = sortieTime(truck);
                    const breakdown = isPal ? parseProductBreakdown(truck.productBreakdown) : [];

                    if (loadingFilter === "vrac") {
                      return (
                        <tr key={truck.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-4"><div className="flex items-center gap-2"><Truck className="w-4 h-4 text-gray-400" /><span className="font-medium text-gray-900 text-sm">{truck.matricule}</span></div></td>
                          <td className="px-4 py-4 text-sm text-gray-600">{nomConducteur || "-"}</td>
                          <td className="px-4 py-4 text-sm text-gray-600">{transporteur || "-"}</td>
                          <td className="px-4 py-4 text-sm text-gray-600">{truck.vracCommand || "-"}</td>
                          <td className="px-4 py-4">{truck.quality ? <span className={qualityBadgeClass(truck.quality)}>{truck.quality.replace("_", " ")}</span> : "-"}</td>
                          <td className="px-4 py-4 text-sm text-gray-600">{formatQuantity(truck.quantity, 0)}</td>
                          <td className="px-4 py-4 text-sm text-gray-600 whitespace-nowrap">{formatDate(sortie)}</td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={truck.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2">
                            <Truck className="w-4 h-4 text-gray-400" />
                            <span className="font-medium text-gray-900 text-sm">{truck.matricule}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-600">
                          <div className="flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            {getClientName(truck)}
                          </div>
                        </td>
                        <td className="px-4 py-4">{typeBadge(truck.loadingType)}</td>
                        <td className="px-4 py-4">
                          {isPal && breakdown.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {breakdown.map((x, i) => (
                                <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-sky-50 text-sky-800 ring-1 ring-sky-200/60">
                                  {x.qualite} <span className="text-sky-500 font-semibold">{x.quantite}T</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-sm text-gray-700">{truck.quality || truck.productType || "-"}</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-700 font-medium">{formatQuantity(truck.quantity, 0)}</td>
                        <td className="px-4 py-4 text-sm text-gray-600">{truck.bonDeLogon || "-"}</td>
                        <td className="px-4 py-4 text-sm text-gray-600 whitespace-nowrap">{formatDate(sortie)}</td>
                        <td className="px-4 py-4 text-sm text-gray-500 whitespace-nowrap">{formatTime(sortie)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rapport Journalier View */}
      {viewMode === "rapport" && (
        <div className="space-y-6">
          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-100 rounded-lg"><Truck className="w-5 h-5 text-blue-600" /></div>
                <div>
                  <p className="text-2xl font-bold text-gray-900">{dailyReport.totals.totalTrucks}</p>
                  <p className="text-xs text-gray-500">Total sorties</p>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-100 rounded-lg"><Package className="w-5 h-5 text-amber-600" /></div>
                <div>
                  <p className="text-2xl font-bold text-gray-900">{formatQuantity(dailyReport.totals.totalQuantity, 2)}</p>
                  <p className="text-xs text-gray-500">Quantité totale</p>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-green-100 rounded-lg"><BarChart3 className="w-5 h-5 text-green-600" /></div>
                <div>
                  <p className="text-2xl font-bold text-gray-900">{dailyReport.entries.length}</p>
                  <p className="text-xs text-gray-500">Qualités distinctes</p>
                </div>
              </div>
            </div>
          </div>

          {/* Report table */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="p-4 border-b border-gray-100">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-blue-600" />
        Rapport par qualité / produit
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qualité / Produit</th>
                    {dailyReport.expeditionGroups.map((group) => (
                      <th key={`${group.key}-header`} className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase whitespace-nowrap">
                        <div>{group.label}</div>
                        <div className="normal-case text-[10px] font-normal text-gray-400 truncate max-w-[120px]">{group.subtitle}</div>
                      </th>
                    ))}
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Sorties</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">SAC Total</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">PALETTISEUR Total</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Total Général</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Sacs estimés</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {dailyReport.entries.length === 0 ? (
                    <tr><td colSpan={6 + dailyReport.expeditionGroups.length} className="px-6 py-8 text-center text-gray-500">Aucune donnée pour ce filtre</td></tr>
                  ) : (
                    dailyReport.entries.map((e) => (
                      <tr key={e.quality} className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4">
                          <span className={qualityBadgeClass(e.quality)}>{e.quality.replace(/_/g, " ")}</span>
                        </td>
                        {dailyReport.expeditionGroups.map((group) => {
                          const userTotal = e.expeditionGroups.find((g) => g.key === group.key)?.totalQuantity || 0;
                          return (
                            <td key={`${e.quality}-${group.key}`} className="px-6 py-4 text-right text-sm font-semibold text-gray-900 whitespace-nowrap">
                              {userTotal > 0 ? formatQuantity(userTotal, 2) : "-"}
                            </td>
                          );
                        })}
                        <td className="px-6 py-4 text-right text-sm font-semibold text-gray-900">{e.count}</td>
                        <td className="px-6 py-4 text-right text-sm text-gray-600">{e.sac > 0 ? formatQuantity(e.sac, 2) : "-"}</td>
                        <td className="px-6 py-4 text-right text-sm text-gray-600">{e.palettiseur > 0 ? formatQuantity(e.palettiseur, 2) : "-"}</td>
                        <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">{formatQuantity(e.totalQuantity, 2)}</td>
                        <td className="px-6 py-4 text-right text-sm font-semibold text-gray-900">{formatEstimatedBags(e.estimatedBags)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-gray-50 border-t-2 border-gray-200">
                  <tr>
                    <td className="px-6 py-4 text-sm font-bold text-gray-900">Total</td>
                    {dailyReport.expeditionGroups.map((group) => (
                      <td key={`${group.key}-total`} className="px-6 py-4 text-right text-sm font-bold text-gray-900 whitespace-nowrap">
                        {formatQuantity(group.totalQuantity, 2)}
                      </td>
                    ))}
                    <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">{dailyReport.totals.totalTrucks}</td>
                    <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">
                      {formatQuantity(dailyReport.entries.reduce((s, e) => s + e.sac, 0), 2)}
                    </td>
                    <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">
                      {formatQuantity(dailyReport.entries.reduce((s, e) => s + e.palettiseur, 0), 2)}
                    </td>
                    <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">{formatQuantity(dailyReport.totals.totalQuantity, 2)}</td>
                    <td className="px-6 py-4 text-right text-sm font-bold text-gray-900">{formatEstimatedBags(dailyReport.totals.estimatedBags)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-md w-full mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Confirmer la suppression</h3>
            </div>
            <p className="text-gray-600 mb-6">
              Êtes-vous sûr de vouloir supprimer tout l'historique ? Cette action est
              <span className="font-semibold text-red-600"> irréversible </span>
              et supprimera définitivement tous les enregistrements.
            </p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setShowDeleteConfirm(false)} disabled={deleteLoading}
                className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors disabled:opacity-50">
                Annuler
              </button>
              <button onClick={handleDeleteAllHistory} disabled={deleteLoading}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center gap-2">
                {deleteLoading ? (
                  <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Suppression...</>
                ) : (
                  <><Trash2 className="w-4 h-4" /> Supprimer tout</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
