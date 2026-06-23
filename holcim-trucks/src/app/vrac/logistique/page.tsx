"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Truck, Clock, User, Building2, CheckCircle, ArrowLeft, RefreshCw, Package, MessageSquare } from "lucide-react";
import Link from "next/link";

interface TruckData {
  id: string;
  matricule: string;
  arrivalTime: string;
  commentaires?: string;
  status: string;
  quality?: string;
  codeVAS?: string;
  authorizationTime?: string;
}

const QUALITY_OPTIONS = [
  { value: "CLC_45", label: "CLC 45" },
  { value: "CPJ_55", label: "CPJ 55" },
  { value: "CPJ_55_PLUS", label: "CPJ 55+" },
  { value: "CPJ_45", label: "CPJ 45" },
];

export default function LogistiqueVrac() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [trucks, setTrucks] = useState<TruckData[]>([]);
  const [selectedTruck, setSelectedTruck] = useState<TruckData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [formData, setFormData] = useState({
    codeVAS: "",
    quality: "",
    commentaire: "",
  });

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
      const response = await fetch("/api/vrac/trucks?status=EN_ATTENTE");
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

  const handleTruckSelect = (truck: TruckData) => {
    setSelectedTruck(truck);
    const cleanedCode = truck?.codeVAS === "AUTO" ? "" : truck?.codeVAS || "";
    setFormData({
      codeVAS: cleanedCode,
      quality: truck?.quality || "",
      commentaire: "",
    });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "codeVAS") {
        const vas = value.trim();
        if (vas === "55") next.quality = "CPJ_55";
        else if (vas === "55+") next.quality = "CPJ_55_PLUS";
      }
      return next;
    });
  };

  const handleAuthorize = async () => {
    console.log("=== HANDLE AUTHORIZE START ===");
    console.log("handleAuthorize called at:", new Date().toISOString());
    console.log("selectedTruck:", selectedTruck); // Log the entire selectedTruck object
    console.log("selectedTruck.id:", selectedTruck?.id); // Log the ID specifically
    
    if (!selectedTruck) {
      console.log("No selected truck, returning");
      return;
    }

    try {
      const apiUrl = `/api/vrac/trucks/${selectedTruck.id}/authorize`;
      console.log("Making request to:", apiUrl);
      console.log("Request data:", formData);
      console.log("Request headers:", {
        "Content-Type": "application/json",
      });
      
      const response = await fetch(apiUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      });

      console.log("Response received:");
      console.log("Response status:", response.status);
      console.log("Response.statusText:", response.statusText);
      console.log("Response.headers:", Object.fromEntries(response.headers.entries()));

      if (response.ok) {
        setSelectedTruck(null);
        setFormData({ codeVAS: "", quality: "", commentaire: "" });
        fetchTrucks();
        alert("Camion autorisé avec succès!");
      } else {
        let errorData;
        try {
          const responseText = await response.text();
          console.log("Raw error response:", responseText);
          errorData = JSON.parse(responseText);
        } catch (parseError) {
          console.error("Failed to parse error response:", parseError);
          errorData = { error: "Response was not valid JSON", rawResponse: await response.clone().text() };
        }
        
        const errorMessage = errorData.error || errorData.details || "Erreur lors de l'autorisation du camion";
        console.error("API Error:", { status: response.status, errorData, errorMessage });
        alert(`Erreur (${response.status}): ${errorMessage}`);
      }
    } catch (error) {
      console.error("Error authorizing truck:", error);
      alert("Erreur lors de l'autorisation du camion");
    }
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
          <h1 className="text-3xl font-bold text-gray-900">Logistique - Validation & Autorisation</h1>
          <p className="text-gray-500 mt-2">
            Validez, autorisez et attribuez les commandes aux camions en attente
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
        {/* Liste des camions en attente */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6 flex items-center">
            <Truck className="w-5 h-5 mr-2" />
            Camions en Attente ({trucks.length})
          </h2>
          
          {trucks.length === 0 ? (
            <p className="text-gray-500 text-center py-8">Aucun camion en attente</p>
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
                  onClick={() => handleTruckSelect(truck)}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center mb-2">
                        <Truck className="w-4 h-4 text-gray-600 mr-2" />
                        <span className="font-medium text-gray-900">{truck.matricule}</span>
                        <span className="ml-2 px-2 py-1 text-xs bg-yellow-100 text-yellow-800 rounded-full">
                          EN ATTENTE
                        </span>
                      </div>
                      <div className="text-sm text-gray-600 space-y-1">
                        <p><Clock className="w-3 h-3 inline mr-1" />{new Date(truck.arrivalTime).toLocaleString("fr-TN")}</p>
                        {truck.commentaires && (
                          <p><MessageSquare className="w-3 h-3 inline mr-1" />{truck.commentaires}</p>
                        )}
                      </div>
                    </div>
                    <CheckCircle className="w-5 h-5 text-gray-400" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Formulaire de validation */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6 flex items-center">
            <Package className="w-5 h-5 mr-2" />
            Validation & Autorisation
          </h2>
          
          {!selectedTruck ? (
            <div className="text-center py-12">
              <Truck className="w-12 h-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">Sélectionnez un camion pour le valider</p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="font-medium text-gray-900 mb-2">Camion sélectionné</h3>
                <div className="text-sm text-gray-600 space-y-1">
                  <p><strong>Matricule:</strong> {selectedTruck.matricule}</p>
                  <p><strong>Arrivée:</strong> {new Date(selectedTruck.arrivalTime).toLocaleString("fr-TN")}</p>
                </div>
              </div>

              <form onSubmit={(e) => { e.preventDefault(); handleAuthorize(); }}>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Code VAS *
                    </label>
                    <input
                      type="text"
                      name="codeVAS"
                      value={formData.codeVAS}
                      onChange={handleInputChange}
                      required
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                    <p className="mt-1 text-xs text-gray-500">Qualité automatique: 55 → CPJ 55, 55+ → CPJ 55+</p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Qualité *
                    </label>
                    <select
                      name="quality"
                      value={formData.quality}
                      onChange={handleInputChange}
                      required
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">Sélectionner une qualité</option>
                      {QUALITY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Commentaires
                    </label>
                    <textarea
                      name="commentaire"
                      value={formData.commentaire}
                      onChange={handleInputChange}
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      placeholder="Commentaire logistique (optionnel)"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!formData.codeVAS.trim() || !formData.quality}
                  className="w-full mt-6 bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Autoriser l'Entrée
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
