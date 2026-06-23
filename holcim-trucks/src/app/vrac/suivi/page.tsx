"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Truck, Clock, User, Building2, Package, ArrowLeft, RefreshCw, CheckCircle, Timer, TrendingUp, Trash2, AlertTriangle } from "lucide-react";
import Link from "next/link";

interface TruckData {
  id: string;
  matricule: string;
  nomConducteur: string;
  transporteur: string;
  arrivalTime: string;
  commentaires?: string;
  status: string;
  vracCommand?: string;
  quality?: string;
  codeVAS?: string;
  authorizationTime?: string;
  entryTime?: string;
  loadingStartTime?: string;
  loadingEndTime?: string;
  exitTime?: string;
}

interface Stats {
  totalTrucks: number;
  enAttente: number;
  enChargement: number;
  termines: number;
  avgWaitingTime: number;
  avgLoadingTime: number;
}

const QUALITY_COLORS = {
  CLC_45: "bg-gray-100 text-gray-800",
  CPJ_55: "bg-blue-100 text-blue-800",
  CPJ_55_PLUS: "bg-green-100 text-green-800",
  CPJ_45: "bg-yellow-100 text-yellow-800",
};

export default function SuiviVrac() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [trucks, setTrucks] = useState<TruckData[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [deleteTarget, setDeleteTarget] = useState<TruckData | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
    if (status === "authenticated") {
      const userRole = (session.user as any)?.role;
      if (!["AGENT_EXPEDITION", "ADMIN", "AGENT_LOGISTIQUE"].includes(userRole)) {
        router.push("/vrac");
      }
      setLoading(false);
      fetchData();
    }
  }, [status, router, session]);

  const fetchData = async () => {
    await Promise.all([fetchTrucks(), fetchStats()]);
  };

  const fetchTrucks = async () => {
    try {
      const response = await fetch("/api/vrac/trucks");
      if (response.ok) {
        const data = await response.json();
        setTrucks(data);
      }
    } catch (error) {
      console.error("Error fetching trucks:", error);
    }
  };

  const fetchStats = async () => {
    try {
      const response = await fetch("/api/vrac/trucks/stats");
      if (response.ok) {
        const data = await response.json();
        setStats(data);
      }
    } catch (error) {
      console.error("Error fetching stats:", error);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const handleDeleteTracking = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/trucks/${deleteTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setTrucks((prev) => prev.filter((t) => t.id !== deleteTarget.id));
        setDeleteTarget(null);
      } else {
        const err = await res.json().catch(() => ({ error: "Erreur" }));
        alert(`Erreur: ${err.error}`);
      }
    } catch {
      alert("Erreur lors de la suppression");
    } finally {
      setDeleteLoading(false);
    }
  };

  const isAdmin = (session?.user as any)?.role === "ADMIN";

  const calculateWaitingTime = (truck: TruckData): number => {
    if (!truck.authorizationTime) return 0;
    const arrival = new Date(truck.arrivalTime).getTime();
    const authorization = new Date(truck.authorizationTime).getTime();
    return Math.round((authorization - arrival) / (1000 * 60)); // minutes
  };

  const calculateLoadingTime = (truck: TruckData): number => {
    if (!truck.loadingStartTime || !truck.exitTime) return 0;
    const start = new Date(truck.loadingStartTime).getTime();
    const end = new Date(truck.exitTime).getTime();
    return Math.round((end - start) / (1000 * 60)); // minutes
  };

  const filteredTrucks = trucks.filter(truck => {
    if (filter === "all") return true;
    return truck.status === filter;
  });

  if (loading || !session) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/vrac" className="inline-flex items-center text-blue-600 hover:text-blue-800 mb-4">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Retour au dashboard
          </Link>
          <h1 className="text-3xl font-bold text-gray-900">Suivi - Tracking & Monitoring</h1>
          <p className="text-gray-500 mt-2">
            Suivez en temps réel l'état des camions et les statistiques
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      {/* Statistiques */}
      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Total</p>
                <p className="text-2xl font-bold text-gray-900">{stats.totalTrucks}</p>
              </div>
              <Truck className="w-8 h-8 text-blue-600" />
            </div>
          </div>
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">En attente</p>
                <p className="text-2xl font-bold text-yellow-600">{stats.enAttente}</p>
              </div>
              <Clock className="w-8 h-8 text-yellow-600" />
            </div>
          </div>
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">En chargement</p>
                <p className="text-2xl font-bold text-blue-600">{stats.enChargement}</p>
              </div>
              <Package className="w-8 h-8 text-blue-600" />
            </div>
          </div>
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Terminés</p>
                <p className="text-2xl font-bold text-green-600">{stats.termines}</p>
              </div>
              <CheckCircle className="w-8 h-8 text-green-600" />
            </div>
          </div>
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Attente moy</p>
                <p className="text-2xl font-bold text-gray-900">{stats.avgWaitingTime}m</p>
              </div>
              <Timer className="w-8 h-8 text-gray-600" />
            </div>
          </div>
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">Chargement moy</p>
                <p className="text-2xl font-bold text-gray-900">{stats.avgLoadingTime}m</p>
              </div>
              <TrendingUp className="w-8 h-8 text-gray-600" />
            </div>
          </div>
        </div>
      )}

      {/* Filtres */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
        <div className="flex items-center space-x-4">
          <span className="text-sm font-medium text-gray-700">Filtrer par statut:</span>
          <div className="flex space-x-2">
            {[
              { value: "all", label: "Tous" },
              { value: "EN_ATTENTE", label: "En attente" },
              { value: "EN_CHARGEMENT", label: "En chargement" },
              { value: "TERMINE", label: "Terminés" },
            ].map((option) => (
              <button
                key={option.value}
                onClick={() => setFilter(option.value)}
                className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                  filter === option.value
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Liste des camions */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h2 className="text-xl font-semibold text-gray-900 mb-6">
          Liste des Camions ({filteredTrucks.length})
        </h2>
        
        {filteredTrucks.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Aucun camion trouvé</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Matricule</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Conducteur</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Transporteur</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Statut</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Commande</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Qualité</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Arrivée</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Temps attente</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-700">Temps chargement</th>
                  {isAdmin && <th className="text-right py-3 px-4 font-medium text-gray-700 w-16">Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredTrucks.map((truck) => (
                  <tr key={truck.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-3 px-4 font-medium">{truck.matricule}</td>
                    <td className="py-3 px-4">{truck.nomConducteur}</td>
                    <td className="py-3 px-4">{truck.transporteur}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 text-xs rounded-full ${
                        truck.status === "EN_ATTENTE" 
                          ? "bg-yellow-100 text-yellow-800" 
                          : truck.status === "EN_CHARGEMENT"
                          ? "bg-blue-100 text-blue-800"
                          : "bg-green-100 text-green-800"
                      }`}>
                        {truck.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4">{truck.vracCommand || "-"}</td>
                    <td className="py-3 px-4">
                      {truck.quality && (
                        <span className={`px-2 py-1 text-xs rounded-full ${QUALITY_COLORS[truck.quality as keyof typeof QUALITY_COLORS]}`}>
                          {truck.quality.replace("_", " ")}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">{new Date(truck.arrivalTime).toLocaleString("fr-TN")}</td>
                    <td className="py-3 px-4">
                      {truck.authorizationTime ? `${calculateWaitingTime(truck)} min` : "-"}
                    </td>
                    <td className="py-3 px-4">
                      {truck.exitTime ? `${calculateLoadingTime(truck)} min` : "-"}
                    </td>
                    {isAdmin && truck.status === "TERMINE" && (
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => setDeleteTarget(truck)}
                          className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                          title="Supprimer ce suivi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                    {isAdmin && truck.status !== "TERMINE" && (
                      <td className="py-3 px-4"></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-md w-full mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900">Confirmer la suppression</h3>
            </div>
            <p className="text-gray-600 mb-2">
              Êtes-vous sûr de vouloir supprimer le suivi de temps du camion&nbsp;:
            </p>
            <p className="font-semibold text-gray-900 mb-4">{deleteTarget.matricule}</p>
            <p className="text-sm text-gray-500 mb-6">
              Cette action est <span className="font-semibold text-red-600">irréversible</span>.
              Le camion et son historique de suivi seront définitivement supprimés.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleteLoading}
                className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                onClick={handleDeleteTracking}
                disabled={deleteLoading}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {deleteLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Suppression...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    Supprimer
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
