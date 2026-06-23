"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
  Truck,
  Clock,
  CheckCircle,
  Loader2,
  PackageCheck,
  AlertCircle,
  Search,
  Filter,
  Ban,
  Package,
  ShoppingBag,
} from "lucide-react";
import { parseProductBreakdown } from "@/lib/productBreakdown";
import { formatDateTime, formatQuantity } from "@/lib/domain/formatters";
import { getLoadingTypeBadgeClass, getLoadingTypeLabel, isPalettiseurLoadingType, isVracLoadingType, normalizeLoadingType } from "@/lib/domain/loadingType";
import { TRUCK_STATUSES, getTruckStatusColorClass, getTruckStatusLabel, isFinishedTruckStatus, normalizeTruckStatus } from "@/lib/domain/truckStatus";

interface TruckData {
  id: string;
  matricule: string;
  client?: { name: string };
  productType?: string;
  quantity: number;
  status: string;
  arrivalTime: string;
  appointmentTime?: string;
  weight?: number;
  loadingStart?: string;
  loadingEnd?: string;
  loadingType?: string;
  quality?: string;
  productBreakdown?: string;
  gateOpenedAt?: string;
  paymentBlocked?: boolean;
  // VRAC fields
  nomConducteur?: string;
  transporteur?: string;
  commentaires?: string;
  vracCommand?: string;
  codeVAS?: string;
}

const statusIconMap: Record<string, any> = {
  EN_ATTENTE: Clock,
  ACCES_AUTORISE: CheckCircle,
  EN_LOGISTIQUE: Loader2,
  VALIDE_LOGISTIQUE: CheckCircle,
  EN_CHARGEMENT: PackageCheck,
  CHARGE: PackageCheck,
  TERMINE: CheckCircle,
};

const loadingTypeIconMap: Record<string, any> = {
  vrac: Package,
  palettiseur: Package,
  sac: ShoppingBag,
  other: PackageCheck,
};

const getStatusConfig = (status?: string) => {
  const normalized = normalizeTruckStatus(status);
  return {
    label: getTruckStatusLabel(normalized),
    color: getTruckStatusColorClass(normalized),
    icon: statusIconMap[normalized] || Clock,
  };
};

const getLoadingTypeBadge = (loadingType?: string) => {
  const normalized = normalizeLoadingType(loadingType);
  return {
    label: getLoadingTypeLabel(loadingType),
    color: getLoadingTypeBadgeClass(loadingType),
    icon: loadingTypeIconMap[normalized] || PackageCheck,
  };
};

export default function DashboardPage() {
  const { data: session } = useSession();
  const [trucks, setTrucks] = useState<TruckData[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetchTrucks();
    const interval = setInterval(fetchTrucks, 5000);
    return () => clearInterval(interval);
  }, []);

  const fetchTrucks = async () => {
    try {
      const res = await fetch("/api/trucks");
      const data = await res.json();
      setTrucks(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  };

  const stats = {
    enAttente: trucks.filter((t) => normalizeTruckStatus(t.status) === "EN_ATTENTE").length,
    accesAutorise: trucks.filter((t) => normalizeTruckStatus(t.status) === "ACCES_AUTORISE").length,
    enLogistique: trucks.filter((t) => ["EN_LOGISTIQUE", "VALIDE_LOGISTIQUE"].includes(normalizeTruckStatus(t.status))).length,
    enChargement: trucks.filter((t) => normalizeTruckStatus(t.status) === "EN_CHARGEMENT").length,
    termine: trucks.filter((t) => isFinishedTruckStatus(t.status)).length,
    total: trucks.length,
  };

  const filteredTrucks = trucks.filter((t) => {
    const matchesStatus = filterStatus ? t.status === filterStatus : true;
    const matchesSearch =
      searchQuery === "" ||
      t.matricule.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.client && t.client.name ? t.client.name.toLowerCase().includes(searchQuery.toLowerCase()) : false) ||
      (t.transporteur ? t.transporteur.toLowerCase().includes(searchQuery.toLowerCase()) : false) ||
      (t.nomConducteur ? t.nomConducteur.toLowerCase().includes(searchQuery.toLowerCase()) : false);
    return matchesStatus && matchesSearch;
  });

  const isVrac = (t: TruckData) => isVracLoadingType(t.loadingType);
  const vracTrucks = filteredTrucks
    .filter(isVrac)
    .filter((t) => normalizeTruckStatus(t.status) === "EN_ATTENTE" || normalizeTruckStatus(t.status) === "EN_CHARGEMENT");
  const normalTrucks = filteredTrucks.filter((t) => !isVrac(t));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Tableau de Bord</h1>
          <p className="text-gray-500">Bienvenue, {session?.user?.name}</p>
        </div>
        <Link
          href="/vrac"
          className="shrink-0 inline-flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors"
        >
          <Truck className="w-4 h-4" />
          Acceder VRAC
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-100 rounded-lg">
              <Clock className="w-6 h-6 text-amber-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.enAttente}</p>
              <p className="text-sm text-gray-500">En attente</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-teal-100 rounded-lg">
              <CheckCircle className="w-6 h-6 text-teal-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.accesAutorise}</p>
              <p className="text-sm text-gray-500">Acces autorise</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-100 rounded-lg">
              <Loader2 className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.enLogistique}</p>
              <p className="text-sm text-gray-500">En logistique</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-orange-100 rounded-lg">
              <PackageCheck className="w-6 h-6 text-orange-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.enChargement}</p>
              <p className="text-sm text-gray-500">En chargement</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-100 rounded-lg">
              <CheckCircle className="w-6 h-6 text-emerald-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.termine}</p>
              <p className="text-sm text-gray-500">Termines</p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-6 border-b border-gray-100">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Truck className="w-5 h-5" />
              Suivi des Camions ({normalTrucks.length})
            </h2>
            <div className="flex gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="relative">
                <Filter className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                >
                  <option value="">Tous les statuts</option>
                  {TRUCK_STATUSES.map((key) => (
                    <option key={key} value={key}>
                      {getTruckStatusLabel(key)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Matricule</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Client</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Rendez-vous</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Arrivee</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type Chargement</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qualite</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Quantite</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Paiement</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {normalTrucks.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-8 text-center text-gray-500">
                    <AlertCircle className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                    Aucun camion trouve
                  </td>
                </tr>
              ) : (
                normalTrucks.map((truck) => {
                  const config = getStatusConfig(truck.status);
                  const Icon = config.icon;
                  const loadingBadge = getLoadingTypeBadge(truck.loadingType);
                  const BadgeIcon = loadingBadge.icon;
                  const isVrac = isVracLoadingType(truck.loadingType);
                  const isPalettiseur = isPalettiseurLoadingType(truck.loadingType);
                  const breakdown = isPalettiseur ? parseProductBreakdown(truck.productBreakdown) : [];
                  return (
                    <tr key={truck.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 font-medium text-gray-900">{truck.matricule}</td>
                      <td className="px-6 py-4 text-gray-600">
                        {truck.client ? truck.client.name : (truck.transporteur || 'N/A')}
                      </td>
                      <td className="px-6 py-4 text-gray-500 text-sm">
                          {truck.appointmentTime ? formatDateTime(truck.appointmentTime, "fr-FR", "-") : "-"}
                        </td>
                        <td className="px-6 py-4 text-gray-500 text-sm">
                          {formatDateTime(truck.arrivalTime, "fr-FR", "-")}
                        </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${loadingBadge.color}`}>
                          <BadgeIcon className="w-3.5 h-3.5" />
                          {loadingBadge.label}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-gray-600">
                        {isPalettiseur ? (
                          breakdown.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {breakdown.map((x, idx) => (
                                <span
                                  key={`${x.qualite}-${idx}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-sky-50 text-sky-800 ring-1 ring-sky-200/60"
                                >
                                  {x.qualite}
                                  <span className="text-sky-500 font-semibold">{x.quantite}T</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )
                        ) : (
                          <span>{truck.quality || "-"}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-gray-600">{formatQuantity(truck.quantity, 0)}</td>
                      <td className="px-6 py-4">
                        {truck.paymentBlocked ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">
                            <Ban className="w-3.5 h-3.5" />
                            Bloque
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-700">
                            <CheckCircle className="w-3.5 h-3.5" />
                            OK
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${config.color}`}>
                          <Icon className="w-3.5 h-3.5" />
                          {config.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
