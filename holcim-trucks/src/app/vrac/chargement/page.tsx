"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Truck, Clock, User, Building2, CheckCircle, ArrowLeft, RefreshCw, Package, LogOut } from "lucide-react";
import Link from "next/link";

interface TruckData {
  id: string;
  matricule: string;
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

export default function ChargementVrac() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [trucks, setTrucks] = useState<TruckData[]>([]);
  const [selectedTruck, setSelectedTruck] = useState<TruckData | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
    if (status === "authenticated") {
      const userRole = (session.user as any)?.role;
      if (!["AGENT_LOGISTIQUE", "ADMIN"].includes(userRole)) {
        router.push("/vrac");
      }
      setLoading(false);
      fetchTrucks();
    }
  }, [status, router, session]);

  const fetchTrucks = async () => {
    try {
      const response = await fetch("/api/vrac/trucks?status=EN_CHARGEMENT");
      if (response.ok) {
        const data = await response.json();
        setTrucks(data);
      }
    } catch (error) {
      console.error("Error fetching trucks:", error);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchTrucks();
    setRefreshing(false);
  };

  const handleCompleteLoading = async (truckId: string) => {
    try {
      const response = await fetch(`/api/vrac/trucks/${truckId}/complete`, {
        method: "PUT",
      });

      if (response.ok) {
        setSelectedTruck(null);
        fetchTrucks();
        alert("Chargement terminé avec succès!");
      } else {
        alert("Erreur lors de la finalisation du chargement");
      }
    } catch (error) {
      console.error("Error completing loading:", error);
      alert("Erreur lors de la finalisation du chargement");
    }
  };

  const calculateLoadingTime = (truck: TruckData): number => {
    if (!truck.loadingStartTime) return 0;
    const start = new Date(truck.loadingStartTime).getTime();
    const end = truck.exitTime ? new Date(truck.exitTime).getTime() : Date.now();
    return Math.round((end - start) / (1000 * 60)); // minutes
  };

  const calculateWaitingTime = (truck: TruckData): number => {
    if (!truck.authorizationTime) return 0;
    const arrival = new Date(truck.arrivalTime).getTime();
    const authorization = new Date(truck.authorizationTime).getTime();
    return Math.round((authorization - arrival) / (1000 * 60)); // minutes
  };

  const QUALITY_COLORS = {
    CLC_45: "bg-gray-100 text-gray-800",
    CPJ_55: "bg-blue-100 text-blue-800",
    CPJ_55_PLUS: "bg-green-100 text-green-800",
    CPJ_45: "bg-yellow-100 text-yellow-800",
  };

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
          <h1 className="text-3xl font-bold text-gray-900">Fin de Chargement</h1>
          <p className="text-gray-500 mt-2">
            Confirmez la fin du chargement et la sortie des camions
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Liste des camions en chargement */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6 flex items-center">
            <Package className="w-5 h-5 mr-2" />
            Camions en Chargement ({trucks.length})
          </h2>
          
          {trucks.length === 0 ? (
            <p className="text-gray-500 text-center py-8">Aucun camion en chargement</p>
          ) : (
            <div className="space-y-4">
              {trucks.map((truck) => (
                <div
                  key={truck.id}
                  className={`border rounded-lg p-4 cursor-pointer transition-all ${
                    selectedTruck?.id === truck.id
                      ? "border-blue-500 bg-blue-50"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                  onClick={() => setSelectedTruck(truck)}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center mb-2">
                        <Truck className="w-4 h-4 text-gray-600 mr-2" />
                        <span className="font-medium text-gray-900">{truck.matricule}</span>
                        <span className="ml-2 px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                          EN CHARGEMENT
                        </span>
                      </div>
                      <div className="text-sm text-gray-600 space-y-1">
                        <p><Package className="w-3 h-3 inline mr-1" />{truck.vracCommand || "-"}</p>
                        {truck.quality && (
                          <p>
                            Qualité: 
                            <span className={`ml-1 px-2 py-1 text-xs rounded-full ${QUALITY_COLORS[truck.quality as keyof typeof QUALITY_COLORS]}`}>
                              {truck.quality.replace("_", " ")}
                            </span>
                          </p>
                        )}
                        <p><Clock className="w-3 h-3 inline mr-1" />Début: {new Date(truck.loadingStartTime!).toLocaleString("fr-TN")}</p>
                        <p><Clock className="w-3 h-3 inline mr-1" />Temps chargement: {calculateLoadingTime(truck)} min</p>
                      </div>
                    </div>
                    <CheckCircle className="w-5 h-5 text-blue-600" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Détails et finalisation */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6 flex items-center">
            <LogOut className="w-5 h-5 mr-2" />
            Finalisation du Chargement
          </h2>
          
          {!selectedTruck ? (
            <div className="text-center py-12">
              <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">Sélectionnez un camion pour finaliser son chargement</p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="font-medium text-gray-900 mb-4">Détails du camion</h3>
                <div className="text-sm text-gray-600 space-y-2">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className="font-medium">Matricule:</span> {selectedTruck.matricule}
                    </div>
                                                            <div>
                      <span className="font-medium">Commande:</span> {selectedTruck.vracCommand || "-"}
                    </div>
                    <div>
                      <span className="font-medium">Qualité:</span> 
                      {selectedTruck.quality && (
                        <span className={`ml-1 px-2 py-1 text-xs rounded-full ${QUALITY_COLORS[selectedTruck.quality as keyof typeof QUALITY_COLORS]}`}>
                          {selectedTruck.quality.replace("_", " ")}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="font-medium">Code VAS:</span> {selectedTruck.codeVAS || "-"}
                    </div>
                  </div>
                  
                  <div className="border-t pt-3 mt-3">
                    <h4 className="font-medium mb-2">Timeline</h4>
                    <div className="space-y-1">
                      <p><strong>Arrivée:</strong> {new Date(selectedTruck.arrivalTime).toLocaleString("fr-TN")}</p>
                      {selectedTruck.authorizationTime && (
                        <p><strong>Autorisation:</strong> {new Date(selectedTruck.authorizationTime).toLocaleString("fr-TN")}</p>
                      )}
                      {selectedTruck.entryTime && (
                        <p><strong>Entrée:</strong> {new Date(selectedTruck.entryTime).toLocaleString("fr-TN")}</p>
                      )}
                      {selectedTruck.loadingStartTime && (
                        <p><strong>Début chargement:</strong> {new Date(selectedTruck.loadingStartTime).toLocaleString("fr-TN")}</p>
                      )}
                    </div>
                  </div>
                  
                  <div className="border-t pt-3 mt-3">
                    <h4 className="font-medium mb-2">Temps calculés</h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="font-medium">Temps d'attente:</span> {calculateWaitingTime(selectedTruck)} min
                      </div>
                      <div>
                        <span className="font-medium">Temps chargement:</span> {calculateLoadingTime(selectedTruck)} min
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <h3 className="font-medium text-green-900 mb-2">Confirmation requise</h3>
                <p className="text-sm text-green-700 mb-4">
                  Confirmez que le chargement du camion {selectedTruck.matricule} est terminé et que le camion peut sortir.
                </p>
                <button
                  onClick={() => handleCompleteLoading(selectedTruck.id)}
                  className="w-full bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center"
                >
                  <CheckCircle className="w-5 h-5 mr-2" />
                  Confirmer la Fin du Chargement
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
