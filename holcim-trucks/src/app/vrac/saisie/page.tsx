"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Truck, Clock, Plus, ArrowLeft, MessageSquare } from "lucide-react";
import Link from "next/link";

interface TruckFormData {
  matricule: string;
  transporteur: string;
  nomConducteur: string;
  arrivalTime: string;
  status: string;
  clientId?: string;
}

const PREDEFINED_CLIENTS = [
  "Arrimal",
  "Amnoun/Multi fourni",
  "Angad Fer",
  "Attar Mohamed",
  "Berkacim/Trans ori extra",
  "Beddoudou",
  "Chahlal",
  "Cimaklim",
  "Chiguer",
  "Daoudi Benyouness",
  "Foghal",
  "Guarimetal/Conafer",
  "Interactive",
  "Berramdan/ISLY",
  "Jawislaif",
  "Kasmy/Oued Amar",
  "Lawta",
  "Moumnassi",
  "Sociferma",
  "LMD ciment",
  "MHG",
  "Sotrasy / Moroj orient",
  "Materiaux Plus",
  "Mace Groupe",
  "Midi Decoration",
  "Mansor Ahmed",
  "Mercamatrad",
  "Naima Ciment",
  "Oriental Omnium",
  "Old Hdoud",
  "Rafie/Noha",
  "Somafero",
  "Slimania/Tlagh",
  "Somacozeg",
  "Sidi Makhoukh",
  "Silyas",
  "Titki Ait Hammou",
  "Wasraf/SOLIFER",
  "RAFID METAL",
  "EL MOUSSAOUI",
  "FOURAT",
  "MBARKI METAL",
  "ZARHOUN FER"
];

export default function SaisieVrac() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState<TruckFormData>({
    matricule: "",
    transporteur: "",
    nomConducteur: "",
    arrivalTime: "",
    status: "EN_ATTENTE",
    clientId: "",
  });
    const [recentTrucks, setRecentTrucks] = useState<any[]>([]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
    if (status === "authenticated") {
      const userRole = (session.user as any)?.role;
      if (!["AGENT_PORTE", "ADMIN"].includes(userRole)) {
        router.push("/vrac");
      }
      setLoading(false);
      fetchRecentTrucks();
    }
  }, [status, router, session]);

  const fetchRecentTrucks = async () => {
    try {
      const response = await fetch("/api/vrac/trucks/recent");
      if (!response.ok) {
        console.error("Response not ok:", response.status, response.statusText);
        setRecentTrucks([]);
        return;
      }
      
      const contentType = response.headers.get("content-type");
      if (!contentType || !contentType.includes("application/json")) {
        console.error("Invalid content type:", contentType);
        setRecentTrucks([]);
        return;
      }
      
      const text = await response.text();
      if (!text || text.trim() === "") {
        setRecentTrucks([]);
        return;
      }
      
      try {
        const data = JSON.parse(text);
        setRecentTrucks(Array.isArray(data) ? data : []);
      } catch (parseError) {
        console.error("JSON parse error:", parseError, "Response text:", text);
        setRecentTrucks([]);
      }
    } catch (error) {
      console.error("Error fetching recent trucks:", error);
      setRecentTrucks([]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      const response = await fetch("/api/vrac/trucks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formData,
          loadingType: "vrac",
          codeVAS: "AUTO",
        }),
      });

      if (response.ok) {
        setFormData({
          matricule: "",
          transporteur: "",
          nomConducteur: "",
          arrivalTime: "",
          status: "EN_ATTENTE",
        });
        fetchRecentTrucks();
        alert("Camion enregistré avec succès!");
      } else {
        alert("Erreur lors de l'enregistrement du camion");
      }
    } catch (error) {
      console.error("Error submitting truck:", error);
      alert("Erreur lors de l'enregistrement du camion");
    } finally {
      setSubmitting(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value,
    }));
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
          <h1 className="text-3xl font-bold text-gray-900">Saisie - Enregistrement d'Arrivée</h1>
          <p className="text-gray-500 mt-2">
            Enregistrez l'arrivée des camions VRAC
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Formulaire d'enregistrement */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6 flex items-center">
            <Plus className="w-5 h-5 mr-2" />
            Nouvelle Arrivée
          </h2>
          
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Truck className="w-4 h-4 inline mr-2" />
                Matricule *
              </label>
              <input
                type="text"
                name="matricule"
                value={formData.matricule}
                onChange={handleInputChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Ex: 1234-TUN-45"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Transporteur *
              </label>
              <input
                type="text"
                name="transporteur"
                value={formData.transporteur}
                onChange={handleInputChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Nom du transporteur"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Nom conducteur *
              </label>
              <input
                type="text"
                name="nomConducteur"
                value={formData.nomConducteur}
                onChange={handleInputChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Nom du conducteur"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Clock className="w-4 h-4 inline mr-2" />
                Heure d&apos;arrivée *
              </label>
              <input
                type="datetime-local"
                name="arrivalTime"
                value={formData.arrivalTime}
                onChange={handleInputChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                <Clock className="w-4 h-4 inline mr-2" />
                Statut *
              </label>
              <select
                name="status"
                value={formData.status}
                onChange={handleInputChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="EN_ATTENTE">En attente</option>
                <option value="EN_CHARGEMENT">En chargement</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-blue-600 text-white py-3 px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? "Enregistrement en cours..." : "Enregistrer l'Arrivée"}
            </button>
          </form>
        </div>

        {/* Arrivées récentes */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6 flex items-center">
            <Clock className="w-5 h-5 mr-2" />
            Arrivées Récentes
          </h2>
          
          {recentTrucks.length === 0 ? (
            <p className="text-gray-500 text-center py-8">Aucune arrivée récente</p>
          ) : (
            <div className="space-y-4">
              {recentTrucks.map((truck) => (
                <div key={truck.id} className="border border-gray-200 rounded-lg p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center mb-2">
                        <Truck className="w-4 h-4 text-gray-600 mr-2" />
                        <span className="font-medium text-gray-900">{truck.matricule}</span>
                        <span className={`ml-2 px-2 py-1 text-xs rounded-full ${
                          truck.status === "EN_ATTENTE" 
                            ? "bg-yellow-100 text-yellow-800" 
                            : truck.status === "EN_CHARGEMENT"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-green-100 text-green-800"
                        }`}>
                          {truck.status.replace("_", " ")}
                        </span>
                      </div>
                      <div className="text-sm text-gray-600 space-y-1">
                        <p><Clock className="w-3 h-3 inline mr-1" />{new Date(truck.arrivalTime).toLocaleString("fr-TN")}</p>
                        {truck.commentaires && (
                          <p><MessageSquare className="w-3 h-3 inline mr-1" />{truck.commentaires}</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
