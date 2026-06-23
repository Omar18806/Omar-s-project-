"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Truck, Plus, AlertCircle, Check, ChevronsUpDown, Search, UserPlus } from "lucide-react";
import { TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE, isTruckRegistrationQuantityInRange } from "@/lib/domain/validation";

interface Client {
  id: string;
  name: string;
}

type FactoryEntryPendingTruck = {
  id: string;
  matricule: string;
  loadingType: string | null;
  quantity: number;
  gateOpenedAt: string | null;
  client: { name: string } | null;
};

type ConfirmationSummary = {
  matricule: string;
  loadingType: string;
  quantity: number;
  entries: Array<{ qualite: string; quantite: number }>;
};

export default function PortePage() {
  const { data: session } = useSession();
  const [clients, setClients] = useState<Client[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);
  const [confirmationSummary, setConfirmationSummary] = useState<ConfirmationSummary | null>(null);
  const [factoryEntryPending, setFactoryEntryPending] = useState<FactoryEntryPendingTruck[]>([]);
  const [factoryEntryLoading, setFactoryEntryLoading] = useState(false);
  const [factoryEntryTarget, setFactoryEntryTarget] = useState<FactoryEntryPendingTruck | null>(null);
  const [factoryEntryConfirming, setFactoryEntryConfirming] = useState(false);
  const clientBoxRef = useRef<HTMLDivElement>(null);
  const [clientOpen, setClientOpen] = useState(false);
  const [clientQuery, setClientQuery] = useState("");
  const [addingClient, setAddingClient] = useState(false);
  const [form, setForm] = useState({
    matricule: "",
    clientId: "",
    quantity1: "",
    appointmentTime: "",
    loadingType: "",
    quality1: "",
    quantity2: "",
    quality2: "",
    bonDeLogon: "",
  });

  useEffect(() => {
    fetchClients();
    fetchFactoryEntryPending();
  }, []);

  const fetchClients = async () => {
    const res = await fetch("/api/clients");
    const data = await res.json();
    setClients(Array.isArray(data) ? data : []);
  };

  const fetchFactoryEntryPending = async () => {
    setFactoryEntryLoading(true);
    try {
      const res = await fetch("/api/trucks/factory-entry-pending");
      const data = res.ok ? await res.json() : [];
      setFactoryEntryPending(Array.isArray(data) ? data : []);
    } catch {
      setFactoryEntryPending([]);
    } finally {
      setFactoryEntryLoading(false);
    }
  };

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (clientBoxRef.current && !clientBoxRef.current.contains(event.target as Node)) {
        setClientOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const selectedClient = clients.find((c) => c.id === form.clientId) || null;
  const filteredClients = clients.filter((c) => c.name.toLowerCase().includes(clientQuery.trim().toLowerCase()));
  const hasExactMatch = clients.some((c) => c.name.toLowerCase() === clientQuery.trim().toLowerCase());

  const pickClient = (client: Client) => {
    setForm((f) => ({ ...f, clientId: client.id }));
    setClientOpen(false);
    setClientQuery("");
  };

  const addClient = async () => {
    const name = clientQuery.trim();
    if (!name) return;
    setAddingClient(true);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(`Erreur lors de l'ajout du client: ${data?.error || "Unknown error"}`);
        return;
      }
      await fetchClients();
      if (data?.id) {
        setForm((f) => ({ ...f, clientId: data.id }));
      }
      setClientOpen(false);
      setClientQuery("");
    } finally {
      setAddingClient(false);
    }
  };

  const getLoadingTypeLabel = (value: string) => {
    if (value === "palittiseur") return "Palittiseur";
    if (value === "sac") return "Sac";
    return value || "N/A";
  };

  const buildRegistrationPayload = () => {
    const isPalettiseur = form.loadingType === "palittiseur";

    const q1 = form.quality1.trim();
    const qty1 = form.quantity1.trim();
    const q2 = form.quality2.trim();
    const qty2 = form.quantity2.trim();
    const bonDeLogon = form.bonDeLogon.trim();
    const pickedClient = clients.find((c) => c.id === form.clientId);

    if (!form.clientId || !pickedClient) {
      setMessage("Le client est obligatoire.");
      return null;
    }

    if (!bonDeLogon) {
      setMessage("Le bon de commande est obligatoire.");
      return null;
    }

    const entries: Array<{ qualite: string; quantite: number }> = [];
    if (!q1 || !qty1) {
      setMessage("Veuillez remplir Qualite 1 et Quantite 1.");
      return null;
    }
    const qty1Num = Number(qty1);
    if (!Number.isFinite(qty1Num) || qty1Num <= 0) {
      setMessage("Quantite 1 invalide.");
      return null;
    }
    if (!isPalettiseur && !isTruckRegistrationQuantityInRange(qty1Num)) {
      setMessage(`Quantite 1: ${TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE}.`);
      return null;
    }
    entries.push({ qualite: q1, quantite: qty1Num });

    if (isPalettiseur) {
      const hasAnySecond = !!q2 || !!qty2;
      const hasBothSecond = !!q2 && !!qty2;
      if (hasAnySecond && !hasBothSecond) {
        setMessage("Pour Qualite 2, veuillez remplir les deux champs (Qualite 2 et Quantite 2).");
        return null;
      }
      if (hasBothSecond) {
        const qty2Num = Number(qty2);
        if (!Number.isFinite(qty2Num) || qty2Num <= 0) {
          setMessage("Quantite 2 invalide.");
          return null;
        }
        entries.push({ qualite: q2, quantite: qty2Num });
      }
    }

    const totalQuantity = entries.reduce((sum, x) => sum + x.quantite, 0);
    if (!isTruckRegistrationQuantityInRange(totalQuantity)) {
      setMessage(`${isPalettiseur ? "Quantite totale" : "Quantite"}: ${TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE}.`);
      return null;
    }

    const appointmentDate = form.appointmentTime ? new Date(form.appointmentTime) : null;
    if (appointmentDate && Number.isNaN(appointmentDate.getTime())) {
      setMessage("Date de rendez-vous invalide.");
      return null;
    }

    const payload: Record<string, unknown> = {
      matricule: form.matricule.trim(),
      clientId: form.clientId,
      loadingType: form.loadingType,
      bonDeLogon,
      quantity: totalQuantity,
      quality: q1,
      productType: q1,
      productBreakdown: JSON.stringify(entries),
      appointmentTime: appointmentDate ? appointmentDate.toISOString() : null,
    };
    if (pickedClient?.name) {
      payload.clientName = pickedClient.name;
    }

    return {
      payload,
      summary: {
        matricule: form.matricule.trim(),
        loadingType: getLoadingTypeLabel(form.loadingType),
        quantity: totalQuantity,
        entries,
      },
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");

    const registration = buildRegistrationPayload();
    if (!registration) return;

    setPendingPayload(registration.payload);
    setConfirmationSummary(registration.summary);
    setShowConfirmModal(true);
  };

  const confirmSubmit = async () => {
    if (!pendingPayload) return;

    setLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/trucks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pendingPayload),
      });

      const responseText = await res.text();
      let data: any = {};
      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          data = { error: responseText };
        }
      }

      if (res.ok) {
        setMessage("Camion enregistre avec succes!");
        setShowConfirmModal(false);
        setPendingPayload(null);
        setConfirmationSummary(null);
        setForm({
          matricule: "",
          clientId: "",
          quantity1: "",
          appointmentTime: "",
          loadingType: "",
          quality1: "",
          quantity2: "",
          quality2: "",
          bonDeLogon: "",
        });
        setShowForm(false);
      } else {
        setMessage(`Erreur lors de l'enregistrement: ${data?.error || data?.details || `HTTP ${res.status}`}`);
        setShowConfirmModal(false);
      }
    } catch (error) {
      const details = error instanceof Error ? error.message : "Unknown error";
      console.error("Submit failed:", error);
      setMessage(`Erreur lors de l'enregistrement: ${details}`);
    } finally {
      setLoading(false);
    }
  };

  const cancelConfirmation = () => {
    setShowConfirmModal(false);
    setPendingPayload(null);
    setConfirmationSummary(null);
  };

  const confirmFactoryEntry = async () => {
    if (!factoryEntryTarget) return;
    setFactoryEntryConfirming(true);
    setMessage("");
    try {
      const res = await fetch(`/api/trucks/${factoryEntryTarget.id}/factory-entry`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(`Erreur confirmation entrée usine: ${data?.error || "Échec"}`);
        return;
      }

      setFactoryEntryPending((prev) => prev.filter((truck) => truck.id !== factoryEntryTarget.id));
      setFactoryEntryTarget(null);
      setMessage(`Entrée usine confirmée pour ${factoryEntryTarget.matricule}.`);
    } catch {
      setMessage("Erreur lors de la confirmation d'entrée usine.");
    } finally {
      setFactoryEntryConfirming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Porte - Entree des Camions</h1>
          <p className="text-gray-500">Enregistrement des camions a l'arrivee</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Nouveau Camion
        </button>
      </div>

      {message && (
        <div className={`p-4 rounded-lg ${message.includes("succes") || message.includes("confirmée") ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
          {message}
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Truck className="w-5 h-5 text-blue-600" />
              Entrées usine à confirmer
            </h2>
            <p className="text-sm text-gray-500 mt-1">Observation uniquement: confirmez quand le camion est réellement entré dans l'usine.</p>
          </div>
          <button
            type="button"
            onClick={fetchFactoryEntryPending}
            disabled={factoryEntryLoading}
            className="px-3 py-2 text-sm font-medium border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            {factoryEntryLoading ? "Chargement..." : "Actualiser"}
          </button>
        </div>

        {factoryEntryPending.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-200 p-4 text-sm text-gray-500">
            Aucun camion en attente de confirmation d'entrée usine.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Camion</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Client</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Quantité</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Accès autorisé</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {factoryEntryPending.map((truck) => (
                  <tr key={truck.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-semibold text-gray-900">{truck.matricule}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{truck.client?.name || "-"}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{getLoadingTypeLabel(truck.loadingType || "")}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{truck.quantity} T</td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {truck.gateOpenedAt ? new Date(truck.gateOpenedAt).toLocaleString("fr-FR") : "-"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setFactoryEntryTarget(truck)}
                        className="px-3 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                      >
                        Confirmer entrée usine
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <Truck className="w-5 h-5" />
            Enregistrer un camion
          </h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Matricule</label>
              <input
                type="text"
                required
                value={form.matricule}
                onChange={(e) => setForm({ ...form, matricule: e.target.value })}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                placeholder="Ex: 12345-A-67"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Type de chargement</label>
              <select
                required
                value={form.loadingType}
                onChange={(e) => setForm({ ...form, loadingType: e.target.value })}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="">Selectionner un type</option>
                <option value="palittiseur">Palittiseur</option>
                <option value="sac">Sac</option>
              </select>
            </div>
            {(form.loadingType === "sac" || form.loadingType === "palittiseur") && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Client</label>
                <div className="relative" ref={clientBoxRef}>
                  <button
                    type="button"
                    onClick={() => setClientOpen((v) => !v)}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white flex items-center justify-between"
                  >
                    <span className={`truncate ${selectedClient ? "text-gray-900" : "text-gray-400"}`}>
                      {selectedClient ? selectedClient.name : "Selectionner un client"}
                    </span>
                    <ChevronsUpDown className="w-4 h-4 text-gray-400" />
                  </button>

                  {clientOpen && (
                    <div className="absolute z-50 mt-2 w-full bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
                      <div className="p-2 border-b border-gray-100">
                        <div className="relative">
                          <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                          <input
                            value={clientQuery}
                            onChange={(e) => setClientQuery(e.target.value)}
                            placeholder="Rechercher un client..."
                            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-md outline-none focus:ring-2 focus:ring-blue-500"
                            autoFocus
                          />
                        </div>
                      </div>

                      <div className="max-h-64 overflow-auto">
                        {clientQuery.trim() !== "" && !hasExactMatch && (
                          <button
                            type="button"
                            onClick={addClient}
                            disabled={addingClient}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 disabled:opacity-50"
                          >
                            <UserPlus className="w-4 h-4 text-blue-600" />
                            <span className="font-medium text-blue-700">➕ Add new client</span>
                            <span className="text-gray-500 truncate">({clientQuery.trim()})</span>
                          </button>
                        )}

                        {filteredClients.length === 0 ? (
                          <div className="px-3 py-4 text-sm text-gray-500">Aucun client</div>
                        ) : (
                          filteredClients.map((c) => {
                            const active = c.id === form.clientId;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => pickClient(c)}
                                className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center justify-between"
                              >
                                <span className="truncate">{c.name}</span>
                                {active && <Check className="w-4 h-4 text-blue-600" />}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {/* keep native required validation */}
                  <input type="hidden" required value={form.clientId} onChange={() => {}} />
                </div>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Bon de commande</label>
                  <input
                    type="text"
                    value={form.bonDeLogon}
                    onChange={(e) => setForm({ ...form, bonDeLogon: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="Ex: 3030989572"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {form.loadingType === "palittiseur" ? "Qualite 1" : "Qualite"}
                  </label>
                  <select
                    required
                    value={form.quality1}
                    onChange={(e) => setForm({ ...form, quality1: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="">Selectionner une qualite</option>
                    <option value="Swari">Swari</option>
                    <option value="Perfecto">Perfecto</option>
                    <option value="Blindée">Blindée</option>
                    <option value="Prefa">Prefa</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {form.loadingType === "palittiseur" ? "Quantite 1 (Tonnes)" : "Quantite (Tonnes)"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.quantity1}
                    onChange={(e) => setForm({ ...form, quantity1: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="Ex: 30"
                  />
                </div>

            {form.loadingType === "palittiseur" && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Qualite 2 (optionnel)</label>
                  <select
                    value={form.quality2}
                    onChange={(e) => setForm({ ...form, quality2: e.target.value })}
                    required={!!form.quantity2}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="">Selectionner une qualite</option>
                    <option value="Swari">Swari</option>
                    <option value="Perfecto">Perfecto</option>
                    <option value="Blindée">Blindée</option>
                    <option value="Prefa">Prefa</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Quantite 2 (Tonnes) (optionnel)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.quantity2}
                    onChange={(e) => setForm({ ...form, quantity2: e.target.value })}
                    required={!!form.quality2}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="Ex: 5"
                  />
                </div>
              </>
            )}

            <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
              <p className="font-medium">Heure d'arrivee automatique</p>
              <p>Elle sera enregistrée par le serveur au moment de l'enregistrement.</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Rendez-vous (optionnel)</label>
              <input
                type="datetime-local"
                value={form.appointmentTime}
                onChange={(e) => setForm({ ...form, appointmentTime: e.target.value })}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <div className="flex items-end md:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {loading ? "Enregistrement..." : "Enregistrer le camion"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showConfirmModal && confirmationSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-gray-900">⚠️ Vérification des informations</h3>
              <p className="text-sm text-gray-600">
                Êtes-vous sûr de vouloir enregistrer ce camion ? Veuillez vérifier les données.
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-gray-500">Matricule</span>
                <span className="font-semibold text-gray-900">{confirmationSummary.matricule}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-gray-500">Type de chargement</span>
                <span className="font-semibold text-gray-900">{confirmationSummary.loadingType}</span>
              </div>
              <div className="border-t border-gray-200 pt-3 space-y-2">
                {confirmationSummary.entries.map((entry, index) => (
                  <div key={`${entry.qualite}-${index}`} className="flex items-center justify-between gap-4">
                    <span className="font-medium text-gray-700">• {entry.qualite}</span>
                    <span className="font-semibold text-gray-900">{entry.quantite.toFixed(2)} T</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-gray-200 pt-3">
                <span className="font-semibold text-gray-700">Total</span>
                <span className="font-bold text-gray-900">{confirmationSummary.quantity.toFixed(2)} T</span>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={cancelConfirmation}
                disabled={loading}
                className="rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Modifier / Annuler
              </button>
              <button
                type="button"
                onClick={confirmSubmit}
                disabled={loading}
                className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? "Enregistrement..." : "Oui, Confirmer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {factoryEntryTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-gray-900">Confirmer l'entrée usine</h3>
              <p className="text-sm text-gray-600">Le camion est-il réellement entré dans l'usine ?</p>
            </div>

            <div className="mt-5 rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-gray-500">Matricule</span>
                <span className="font-semibold text-gray-900">{factoryEntryTarget.matricule}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-gray-500">Client</span>
                <span className="font-semibold text-gray-900">{factoryEntryTarget.client?.name || "-"}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-gray-500">Accès autorisé</span>
                <span className="font-semibold text-gray-900">
                  {factoryEntryTarget.gateOpenedAt ? new Date(factoryEntryTarget.gateOpenedAt).toLocaleString("fr-FR") : "-"}
                </span>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setFactoryEntryTarget(null)}
                disabled={factoryEntryConfirming}
                className="rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmFactoryEntry}
                disabled={factoryEntryConfirming}
                className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {factoryEntryConfirming ? "Confirmation..." : "Oui, confirmer l'entrée"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-blue-50 border border-blue-100 rounded-xl p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5" />
          <div>
            <h3 className="font-medium text-blue-900">Instructions - Agent Porte</h3>
            <ul className="mt-2 text-sm text-blue-700 space-y-1">
              <li>1. Verifier l'identite du chauffeur et du camion</li>
              <li>2. Saisir le matricule du camion</li>
              <li>3. Selectionner le client et le type de produit</li>
              <li>4. Indiquer la quantite prevue</li>
              <li>5. Le camion sera cree avec le statut &quot;En attente&quot;</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
