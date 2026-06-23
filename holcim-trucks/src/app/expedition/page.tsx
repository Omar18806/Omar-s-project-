"use client";

import { useEffect, useState } from "react";
import { Package, Play, Square, AlertCircle, ShieldCheck, Unlock, Ban } from "lucide-react";
import { parseProductBreakdown } from "@/lib/productBreakdown";
import { formatTime as formatTimeValue } from "@/lib/domain/formatters";
import { isVracLoadingType } from "@/lib/domain/loadingType";
import { TRUCK_STATUS_ORDER, compareTruckStatus, getTruckStatusColorClass, normalizeTruckStatus } from "@/lib/domain/truckStatus";

interface TruckData {
  id: string;
  matricule: string;
  client: { name?: string } | null;
  productType: string;
  quantity: number;
  status: string;
  weight?: number;
  remarks?: string;
  loadingStart?: string;
  loadingEnd?: string;
  loadingType?: string;
  quality?: string;
  productBreakdown?: string;
  gateOpenedAt?: string;
  paymentBlocked?: boolean;
  transporteur?: string;
}

export default function ExpeditionPage() {
  const [trucks, setTrucks] = useState<TruckData[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeLoadingType, setActiveLoadingType] = useState<"sac" | "palettiseur">("sac");
  const [confirmTruck, setConfirmTruck] = useState<TruckData | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    fetchTrucks();
    const interval = setInterval(fetchTrucks, 5000);
    return () => clearInterval(interval);
  }, [activeLoadingType]);

  const fetchTrucks = async () => {
    try {
      console.log("=== FETCH TRUCKS START ===");
      const loadingTypeParam = activeLoadingType === "sac" ? "sac" : "palettiseur,palittiseur";
      console.log("Loading type param:", loadingTypeParam);
      
      const res = await fetch(`/api/trucks?loadingType=${encodeURIComponent(loadingTypeParam)}`);
      console.log("Response status:", res.status);
      
      if (!res.ok) {
        console.error("API response not ok:", res.status);
        setTrucks([]);
        return;
      }
      
      const contentType = res.headers.get("content-type");
      console.log("Content type:", contentType);
      
      if (!contentType || !contentType.includes("application/json")) {
        console.error("Invalid content type:", contentType);
        setTrucks([]);
        return;
      }
      
      const text = await res.text();
      console.log("Raw response text:", text);
      
      if (!text || text.trim() === "") {
        console.log("Empty response - setting trucks to empty array");
        setTrucks([]);
        return;
      }
      
      let data;
      try {
        data = JSON.parse(text);
        console.log("Parsed data:", data);
      } catch (parseError) {
        console.error("JSON parse error:", parseError);
        console.error("Response text was:", text);
        setTrucks([]);
        return;
      }
      
      const list = Array.isArray(data) ? data : [];
      console.log("Trucks list length:", list.length);
      
      const allowedStatuses = TRUCK_STATUS_ORDER.filter((s) => s !== "CHARGE" && s !== "TERMINE");
      const sorted = list
        .filter((t: TruckData) => allowedStatuses.includes(normalizeTruckStatus(t.status) as any))
        .sort((a: TruckData, b: TruckData) => compareTruckStatus(a.status, b.status));
      
      console.log("Filtered and sorted trucks:", sorted.length);
      setTrucks(sorted);
    } catch (error) {
      console.error("Error in fetchTrucks:", error);
      setTrucks([]);
    } finally {
      setLoading(false);
    }
  };

  const handleStartLoading = async (truckId: string) => {
    await fetch(`/api/trucks/${truckId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "EN_CHARGEMENT" }),
    });
    fetchTrucks();
  };

  const handleEndLoading = async (truckId: string) => {
    await fetch(`/api/trucks/${truckId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CHARGE" }),
    });
    fetchTrucks();
  };

  const handleOpenGate = async (truckId: string) => {
    console.log("=== HANDLE OPEN GATE START ===");
    console.log("Truck ID:", truckId);
    setActionLoading(true);
    
    try {
      console.log("Making request to:", `/api/trucks/${truckId}/open-gate`);
      const res = await fetch(`/api/trucks/${truckId}/open-gate`, { method: "POST" });
      
      console.log("Response status:", res.status);
      console.log("Response ok:", res.ok);
      
      if (res.ok) {
        console.log("Gate opened successfully");
        setConfirmTruck(null);
        fetchTrucks();
      } else {
        const errorText = await res.text();
        console.error("Gate open failed:", errorText);
        alert(`Erreur: ${errorText}`);
      }
    } catch (error) {
      console.error("Error opening gate:", error);
      alert("Erreur lors de l'ouverture de la porte");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Expedition - Chargement</h1>
        <p className="text-gray-500">Gestion du chargement des camions</p>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => setActiveLoadingType("sac")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            activeLoadingType === "sac"
              ? "bg-orange-100 text-orange-800"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Workflow Sac
        </button>
        <button
          onClick={() => setActiveLoadingType("palettiseur")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            activeLoadingType === "palettiseur"
              ? "bg-sky-100 text-sky-800"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Workflow Palettiseur
        </button>
      </div>

      {confirmTruck && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Confirmer l&apos;ouverture de la porte</h3>
            <p className="text-gray-600 mb-4">
              Voulez-vous autoriser l&apos;acces du camion <strong>{confirmTruck.matricule}</strong> ?
            </p>
            <div className="p-3 bg-amber-50 border border-amber-100 rounded-lg mb-4 text-sm text-amber-800">
              <p>Client: {confirmTruck.client?.name ?? "N/A"}</p>
              <p>Produit: {confirmTruck.productType || confirmTruck.quality}</p>
              <p>Quantite: {confirmTruck.quantity} T</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => {
                  console.log("CANCEL BUTTON CLICKED");
                  setConfirmTruck(null);
                }}
                className="flex-1 px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={() => {
                  console.log("OPEN GATE BUTTON CLICKED! Truck ID:", confirmTruck?.id);
                  handleOpenGate(confirmTruck.id);
                }}
                disabled={actionLoading}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {actionLoading ? "Ouverture..." : "Ouvrir la porte"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {trucks.length === 0 ? (
          <div className="col-span-full bg-white rounded-xl p-8 text-center border border-gray-100">
            <AlertCircle className="w-12 h-12 mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">Aucun camion disponible</p>
          </div>
        ) : (
          trucks.map((truck) => (
            <div key={truck.id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-semibold text-gray-900">{truck.matricule}</h3>
                  <p className="text-sm text-gray-500">
                    {isVracLoadingType(truck.loadingType) ? truck.transporteur || "VRAC" : truck.client?.name ?? "Client inconnu"}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-medium ${
                    getTruckStatusColorClass(truck.status)
                  }`}
                >
                  {normalizeTruckStatus(truck.status) === "EN_ATTENTE"
                    ? "En attente"
                    : normalizeTruckStatus(truck.status) === "ACCES_AUTORISE"
                    ? "Acces autorise"
                    : normalizeTruckStatus(truck.status) === "VALIDE_LOGISTIQUE"
                    ? "Pret"
                    : normalizeTruckStatus(truck.status) === "EN_CHARGEMENT"
                    ? "En cours"
                    : normalizeTruckStatus(truck.status) === "CHARGE"
                    ? "Charge"
                    : "Termine"}
                </span>
              </div>

              {truck.paymentBlocked && (
                <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-lg flex items-center gap-2 text-sm text-red-700 font-medium">
                  <Ban className="w-4 h-4" />
                  Camion bloque: probleme de paiement
                </div>
              )}

              <div className="space-y-2 text-sm mb-4">
                <div className="flex justify-between">
                  <span className="text-gray-500">Type de chargement</span>
                  <span className="font-medium capitalize">{truck.loadingType || "-"}</span>
                </div>
                {activeLoadingType === "sac" ? (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Qualite</span>
                    <span className="font-medium">{truck.quality || "-"}</span>
                  </div>
                ) : (
                  (() => {
                    const breakdown = parseProductBreakdown(truck.productBreakdown);
                    return (
                      <>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Qualite 1</span>
                          <span className="font-medium">{breakdown[0] ? `${breakdown[0].qualite} ${breakdown[0].quantite}T` : truck.quality || "-"}</span>
                        </div>
                        {breakdown[1] && (
                          <div className="flex justify-between">
                            <span className="text-gray-500">Qualite 2</span>
                            <span className="font-medium">{`${breakdown[1].qualite} ${breakdown[1].quantite}T`}</span>
                          </div>
                        )}
                      </>
                    );
                  })()
                )}
                <div className="flex justify-between">
                  <span className="text-gray-500">Quantite</span>
                  <span className="font-medium">{truck.quantity} T</span>
                </div>
                {truck.weight && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Poids</span>
                    <span className="font-medium">{truck.weight} T</span>
                  </div>
                )}
                {truck.loadingStart && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Debut</span>
                    <span className="font-medium">{formatTimeValue(truck.loadingStart, "fr-FR", "-")}</span>
                  </div>
                )}
                {truck.loadingEnd && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Fin</span>
                    <span className="font-medium">{formatTimeValue(truck.loadingEnd, "fr-FR", "-")}</span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {truck.status === "EN_ATTENTE" && (
                  isVracLoadingType(truck.loadingType) ? (
                    <div className="w-full py-2 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center gap-2 text-sm font-medium">
                      <Package className="w-4 h-4" />
                      VRAC - En attente de logistics
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        console.log("BUTTON CLICKED! Truck:", truck);
                        setConfirmTruck(truck);
                      }}
                      className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      Autoriser l&apos;acces
                    </button>
                  )
                )}
                {truck.status === "ACCES_AUTORISE" && (
                  <div className="w-full py-2 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center gap-2 text-sm font-medium">
                    <Unlock className="w-4 h-4" />
                    En attente de validation logistique
                  </div>
                )}
                {(truck.status === "VALIDE_LOGISTIQUE" || (truck.status === "EN_ATTENTE" && isVracLoadingType(truck.loadingType))) && (
                  truck.paymentBlocked ? (
                    <div className="w-full py-2 rounded-lg bg-red-50 text-red-700 flex items-center justify-center gap-2 text-sm font-medium">
                      <Ban className="w-4 h-4" />
                      Chargement impossible: paiement bloque
                    </div>
                  ) : (
                    <button
                      onClick={() => handleStartLoading(truck.id)}
                      className="w-full bg-orange-600 text-white py-2 rounded-lg hover:bg-orange-700 transition-colors flex items-center justify-center gap-2"
                    >
                      <Play className="w-4 h-4" />
                      Demarrer le chargement
                    </button>
                  )
                )}
                {truck.status === "EN_CHARGEMENT" && (
                  truck.paymentBlocked ? (
                    <div className="w-full py-2 rounded-lg bg-red-50 text-red-700 flex items-center justify-center gap-2 text-sm font-medium">
                      <Ban className="w-4 h-4" />
                      Operation suspendue: paiement bloque
                    </div>
                  ) : (
                    <button
                      onClick={() => handleEndLoading(truck.id)}
                      className="w-full bg-green-600 text-white py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center gap-2"
                    >
                      <Square className="w-4 h-4" />
                      Terminer le chargement
                    </button>
                  )
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
