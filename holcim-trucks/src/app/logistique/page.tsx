"use client";

import { useEffect, useState } from "react";
import { ClipboardCheck, CheckCircle, AlertCircle, Scale, MessageSquare, Save, Package, Boxes, Ban, Unlock, ShieldCheck } from "lucide-react";
import { formatProductBreakdown } from "@/lib/productBreakdown";
import { formatQuantity, formatTime as formatTimeValue } from "@/lib/domain/formatters";
import { getLoadingTypeLabel, isPalettiseurLoadingType, isVracLoadingType } from "@/lib/domain/loadingType";
import { getTruckStatusColorClass, getTruckStatusLabel, normalizeTruckStatus } from "@/lib/domain/truckStatus";
import { hasText } from "@/lib/domain/validation";

interface TruckData {
  id: string;
  matricule: string;
  client: { name: string; address?: string; city?: string };
  productType: string;
  quantity: number;
  status: string;
  arrivalTime: string;
  weight?: number;
  remarks?: string;
  loadingType?: string;
  quality?: string;
  productBreakdown?: string;
  gateOpenedAt?: string;
  paymentBlocked?: boolean;
  bonDeLogon?: string;
  transporteur?: string;
}

export default function LogistiquePage() {
  const [trucks, setTrucks] = useState<TruckData[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTruck, setSelectedTruck] = useState<TruckData | null>(null);
  const [remarks, setRemarks] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmUnblock, setConfirmUnblock] = useState<TruckData | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [activeLoadingType, setActiveLoadingType] = useState<"sac" | "palettiseur">("sac");

  // Editable order fields
  const [editProductType, setEditProductType] = useState("");
  const [editQuantity, setEditQuantity] = useState("");
  const [editLoadingType, setEditLoadingType] = useState("");
  const [editQuality, setEditQuality] = useState("");
  const [editProductBreakdown, setEditProductBreakdown] = useState("");
  const [editPaymentBlocked, setEditPaymentBlocked] = useState(false);
  const [editBonDeLogon, setEditBonDeLogon] = useState("");
  const [editVracStatus, setEditVracStatus] = useState("EN_CHARGEMENT");

  // Palettiseur breakdown edit fields (mapped from JSON details)
  const [editQualite1, setEditQualite1] = useState("");
  const [editQuantite1, setEditQuantite1] = useState("");
  const [editQualite2, setEditQualite2] = useState("");
  const [editQuantite2, setEditQuantite2] = useState("");

  // Vrac registration form
  const [showVracForm, setShowVracForm] = useState(false);
  const [vracForm, setVracForm] = useState({
    matricule: "",
    transporteur: "",
    nomConducteur: "",
    codeVAS: "",
    status: "EN_ATTENTE" as "EN_ATTENTE" | "EN_CHARGEMENT",
    quality: "",
    commentaire: "",
    arrivalTime: "",
  });

  useEffect(() => {
    fetchTrucks();
  }, [activeLoadingType]);

  const fetchTrucks = async () => {
    try {
      const loadingTypeParam = activeLoadingType === "sac" ? "sac" : "palettiseur,palittiseur";
      const res = await fetch(`/api/trucks?loadingType=${encodeURIComponent(loadingTypeParam)}`);
      const text = await res.text();
      const data = text ? JSON.parse(text) : [];
      const list = Array.isArray(data) ? data : [];
      setTrucks(
        list
          .filter((t: TruckData) => {
            const status = normalizeTruckStatus(t.status);
            return status === "EN_ATTENTE" || status === "ACCES_AUTORISE" || status === "VALIDE_LOGISTIQUE" || status === "CHARGE";
          })
      );
    } catch {
      setTrucks([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveChanges = async (truckId: string) => {
    setActionLoading(true);

    const isPalettiseur = isPalettiseurLoadingType(editLoadingType);
    let productTypeToSave = editProductType;
    let qualityToSave = editQuality;
    let quantityToSave: number | null = editQuantity ? parseFloat(editQuantity) : null;
    let breakdownToSave: string | null = editProductBreakdown || null;

    if (isPalettiseur) {
      const q1 = editQualite1.trim();
      const qty1 = editQuantite1.trim();
      const q2 = editQualite2.trim();
      const qty2 = editQuantite2.trim();

      const entries: Array<{ qualite: string; quantite: number }> = [];

      if (q1 && qty1) {
        const n1 = Number(qty1);
        if (Number.isFinite(n1) && n1 > 0) entries.push({ qualite: q1, quantite: n1 });
      }

      const hasAnySecond = !!q2 || !!qty2;
      const hasBothSecond = !!q2 && !!qty2;
      if (hasBothSecond) {
        const n2 = Number(qty2);
        if (Number.isFinite(n2) && n2 > 0) entries.push({ qualite: q2, quantite: n2 });
      } else if (hasAnySecond) {
        // keep the save safe; UI should prevent partial pairs, but don't write broken entries
        entries.length = entries.length; // no-op
      }

      // If JSON is valid, prefer it. Otherwise keep existing.
      if (entries.length > 0) {
        breakdownToSave = JSON.stringify(entries);
        productTypeToSave = entries[0].qualite;
        qualityToSave = entries[0].qualite;
        quantityToSave = entries.reduce((sum, x) => sum + x.quantite, 0);
      } else {
        breakdownToSave = null;
      }
    }

    const res = await fetch(`/api/trucks/${truckId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productType: productTypeToSave,
        quantity: quantityToSave,
        loadingType: editLoadingType || null,
        quality: qualityToSave || null,
        productBreakdown: breakdownToSave,
        paymentBlocked: editPaymentBlocked,
        bonDeLogon: editBonDeLogon || null,
      }),
    });

    if (res.ok) {
      fetchTrucks();
    }
    setActionLoading(false);
  };

  const handleUnblock = async (truckId: string) => {
    setActionLoading(true);
    const res = await fetch(`/api/trucks/${truckId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentBlocked: false }),
    });

    if (res.ok) {
      setConfirmUnblock(null);
      setNotification("Camion debloque avec succes. L'expedition peut maintenant proceder au chargement.");
      setTimeout(() => setNotification(null), 4000);
      fetchTrucks();
    }
    setActionLoading(false);
  };

  const handleFinalize = async (truckId: string) => {
    setActionLoading(true);
    const res = await fetch(`/api/trucks/${truckId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "TERMINE" }),
    });

    if (res.ok) {
      if (selectedTruck?.id === truckId) setSelectedTruck(null);
      setNotification("Camion finalise par la logistique.");
      setTimeout(() => setNotification(null), 4000);
      fetchTrucks();
    } else {
      const err = await res.json().catch(() => ({ error: "Erreur" }));
      setNotification(`Erreur lors de la finalisation: ${err.error || "Erreur"}`);
    }
    setActionLoading(false);
  };

  const handleValidate = async (truckId: string) => {
    setActionLoading(true);

    // First save any modifications
    const isPalettiseur = isPalettiseurLoadingType(editLoadingType);
    let productTypeToSave = editProductType;
    let qualityToSave = editQuality;
    let quantityToSave: number | null = editQuantity ? parseFloat(editQuantity) : null;
    let breakdownToSave: string | null = editProductBreakdown || null;

    if (isPalettiseur) {
      const q1 = editQualite1.trim();
      const qty1 = editQuantite1.trim();
      const q2 = editQualite2.trim();
      const qty2 = editQuantite2.trim();

      const entries: Array<{ qualite: string; quantite: number }> = [];

      if (q1 && qty1) {
        const n1 = Number(qty1);
        if (Number.isFinite(n1) && n1 > 0) entries.push({ qualite: q1, quantite: n1 });
      }

      const hasAnySecond = !!q2 || !!qty2;
      const hasBothSecond = !!q2 && !!qty2;
      if (hasBothSecond) {
        const n2 = Number(qty2);
        if (Number.isFinite(n2) && n2 > 0) entries.push({ qualite: q2, quantite: n2 });
      } else if (hasAnySecond) {
        // keep the save safe; UI should prevent partial pairs, but don't write broken entries
        entries.length = entries.length; // no-op
      }

      // If JSON is valid, prefer it. Otherwise keep existing.
      if (entries.length > 0) {
        breakdownToSave = JSON.stringify(entries);
        productTypeToSave = entries[0].qualite;
        qualityToSave = entries[0].qualite;
        quantityToSave = entries.reduce((sum, x) => sum + x.quantite, 0);
      } else {
        breakdownToSave = null;
      }
    }

    // For VRAC trucks, check if status should be EN_CHARGEMENT
    const isVrac = isVracLoadingType(selectedTruck?.loadingType);
    const targetStatus = isVrac ? editVracStatus : "VALIDE_LOGISTIQUE";

    // Now validate the truck with all changes
    const res = await fetch(`/api/trucks/${truckId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: targetStatus,
        remarks: remarks || null,
        productType: productTypeToSave,
        quantity: quantityToSave,
        loadingType: editLoadingType || null,
        quality: qualityToSave || null,
        productBreakdown: breakdownToSave,
        paymentBlocked: editPaymentBlocked,
        bonDeLogon: editBonDeLogon || null,
      }),
    });

    if (res.ok) {
      setSelectedTruck(null);
      setRemarks("");
      setEditProductType("");
      setEditQuantity("");
      setEditLoadingType("");
      setEditQuality("");
      setEditProductBreakdown("");
      setEditPaymentBlocked(false);
      setEditBonDeLogon("");
      setEditVracStatus("EN_CHARGEMENT");
      fetchTrucks();
    }
    setActionLoading(false);
  };

  const handleVracSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);

    const transporteur = vracForm.transporteur.trim();
    const nomConducteur = vracForm.nomConducteur.trim();
    const codeVAS = vracForm.codeVAS.trim();
    const status = vracForm.status;
    const qualite = vracForm.quality.trim();
    const commentaire = vracForm.commentaire.trim();

    if (!hasText(vracForm.matricule)) {
      setNotification("Veuillez remplir le matricule.");
      setActionLoading(false);
      return;
    }
    if (!vracForm.arrivalTime) {
      setNotification("Veuillez remplir la date et heure d'arrivee.");
      setActionLoading(false);
      return;
    }
    if (!transporteur || !nomConducteur || !codeVAS || !status) {
      setNotification("Veuillez remplir Transporteur, Nom conducteur, Code VAS et Statut.");
      setActionLoading(false);
      return;
    }

    const payload = {
      matricule: vracForm.matricule.trim(),
      loadingType: "vrac",
      arrivalTime: new Date(vracForm.arrivalTime).toISOString(),
      status,
      transporteur,
      nomConducteur,
      codeVAS,
      quality: qualite || null,
      commentaire: commentaire || null,
    };

    const res = await fetch("/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (res.ok) {
      setNotification("Camion VRAC enregistre avec succes!");
      setVracForm({
        matricule: "",
        transporteur: "",
        nomConducteur: "",
        codeVAS: "",
        status: "EN_ATTENTE",
        quality: "",
        commentaire: "",
        arrivalTime: "",
      });
      setShowVracForm(false);
      fetchTrucks();
    } else {
      setNotification(`Erreur lors de l'enregistrement: ${data.error || data.details || "Unknown error"}`);
    }
    setActionLoading(false);
  };

  const renderTruckList = () => {
    if (trucks.length === 0) {
      return (
        <div className="bg-white rounded-xl p-8 text-center border border-gray-100">
          <CheckCircle className="w-12 h-12 mx-auto text-green-500 mb-3" />
          <p className="text-gray-500">Aucun camion en attente de validation ou finalisation</p>
        </div>
      );
    }

    return trucks.map((truck) => {
      const status = normalizeTruckStatus(truck.status);
      const canEdit = status === "ACCES_AUTORISE" || status === "VALIDE_LOGISTIQUE";
      const canFinalize = status === "CHARGE";
      const isValidated = status === "VALIDE_LOGISTIQUE";

      return (
        <div
          key={truck.id}
          onClick={() => {
            if (!canEdit) return;
            setSelectedTruck(truck);
            setRemarks(truck.remarks || "");
            setEditProductType(truck.productType || truck.quality || "");
            setEditQuantity(truck.quantity?.toString() || "");
            setEditLoadingType(truck.loadingType || "");
            setEditQuality(truck.quality || "");
            setEditProductBreakdown(truck.productBreakdown || "");
            if (isPalettiseurLoadingType(truck.loadingType) && truck.productBreakdown) {
              try {
                const parsed = JSON.parse(truck.productBreakdown);
                if (Array.isArray(parsed)) {
                  const item1 = parsed[0];
                  const item2 = parsed[1];
                  setEditQualite1(String(item1?.qualite ?? "").trim());
                  setEditQuantite1(item1?.quantite !== undefined && item1?.quantite !== null ? String(item1.quantite) : "");
                  setEditQualite2(String(item2?.qualite ?? "").trim());
                  setEditQuantite2(item2?.quantite !== undefined && item2?.quantite !== null ? String(item2.quantite) : "");
                } else {
                  setEditQualite1(truck.quality || "");
                  setEditQuantite1(truck.quantity?.toString() || "");
                  setEditQualite2("");
                  setEditQuantite2("");
                }
              } catch {
                setEditQualite1(truck.quality || "");
                setEditQuantite1(truck.quantity?.toString() || "");
                setEditQualite2("");
                setEditQuantite2("");
              }
            } else {
              setEditQualite1(truck.quality || "");
              setEditQuantite1(truck.quantity?.toString() || "");
              setEditQualite2("");
              setEditQuantite2("");
            }
            setEditPaymentBlocked(truck.paymentBlocked || false);
            setEditBonDeLogon(truck.bonDeLogon || "");
            setEditVracStatus(isVracLoadingType(truck.loadingType) ? truck.status : "EN_CHARGEMENT");
          }}
          className={`bg-white rounded-xl p-5 border-2 transition-all ${
            selectedTruck?.id === truck.id
              ? "border-blue-500 shadow-md"
              : canEdit
              ? "border-gray-100 hover:border-gray-200 cursor-pointer"
              : canFinalize
              ? "border-emerald-100"
              : "border-gray-100 opacity-60 cursor-not-allowed"
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-gray-900">{truck.matricule}</h3>
              <p className="text-sm text-gray-500">
                {isVracLoadingType(truck.loadingType) ? truck.transporteur || "VRAC" : truck.client?.name || "Client inconnu"}
              </p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-medium ${getTruckStatusColorClass(truck.status)}`}>
              {normalizeTruckStatus(truck.status) === "EN_ATTENTE" ? "En attente porte" : getTruckStatusLabel(truck.status)}
            </span>
          </div>
          {!canEdit && !canFinalize && (
            <p className="mt-2 text-xs text-amber-600">En attente de l&apos;autorisation expedition</p>
          )}
          {isValidated && (
            <p className="mt-2 text-xs text-indigo-600 font-medium">Cliquez pour modifier ou debloquer</p>
          )}
          {canFinalize && (
            <div className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50 p-3">
              <p className="text-xs font-medium text-emerald-700">Retour logistique: camion charge, pret a finaliser</p>
              {truck.paymentBlocked ? (
                <p className="mt-2 text-xs text-red-600 font-medium flex items-center gap-1">
                  <Ban className="w-3 h-3" />
                  Finalisation bloquee: probleme de paiement
                </p>
              ) : (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleFinalize(truck.id);
                  }}
                  disabled={actionLoading}
                  className="mt-2 w-full bg-emerald-600 text-white py-1.5 px-3 rounded-lg text-xs font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
                >
                  <CheckCircle className="w-3 h-3" />
                  {actionLoading ? "Finalisation..." : "Finaliser camion"}
                </button>
              )}
            </div>
          )}
          {truck.paymentBlocked && (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-red-600 font-medium flex items-center gap-1">
                <Ban className="w-3 h-3" />
                Bloque: probleme de paiement
              </p>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmUnblock(truck);
                }}
                disabled={actionLoading}
                className="w-full bg-green-600 text-white py-1.5 px-3 rounded-lg text-xs font-medium hover:bg-green-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
              >
                <Unlock className="w-3 h-3" />
                Debloquer ce camion
              </button>
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            <div>
              <p className="text-gray-400">Type</p>
              <p className="font-medium capitalize">{getLoadingTypeLabel(truck.loadingType)}</p>
            </div>
            <div>
              <p className="text-gray-400">Produit</p>
              <p className="font-medium">{truck.productType || truck.quality}</p>
              {formatProductBreakdown(truck.productBreakdown) && (
                <p className="text-xs text-gray-500">{formatProductBreakdown(truck.productBreakdown)}</p>
              )}
            </div>
            <div>
              <p className="text-gray-400">Quantite</p>
              <p className="font-medium">{formatQuantity(truck.quantity, 0)}</p>
            </div>
            <div>
              <p className="text-gray-400">Arrivee</p>
              <p className="font-medium">{formatTimeValue(truck.arrivalTime, "fr-FR", "-")}</p>
            </div>
          </div>
        </div>
      );
    });
  };

  const renderSelectedTruck = () => {
    if (!selectedTruck) {
      return (
        <div>
          <div className="bg-gray-50 rounded-xl p-8 text-center border border-gray-100">
            <AlertCircle className="w-12 h-12 mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">Selectionnez un camion pour modifier ou valider</p>
          </div>
        </div>
      );
    }

    return (
      <div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 sticky top-6 space-y-6">
          <h2 className="text-lg font-semibold">{selectedTruck.status === "VALIDE_LOGISTIQUE" ? "Modifier le camion" : "Valider le camion"}</h2>

          <div className="space-y-3">
            <div className="p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-500">Matricule</p>
              <p className="font-semibold text-lg">{selectedTruck.matricule}</p>
            </div>
            <div className="p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-500">{isVracLoadingType(selectedTruck.loadingType) ? "Transporteur" : "Client"}</p>
              <p className="font-medium">
                {isVracLoadingType(selectedTruck.loadingType) ? selectedTruck.transporteur || "VRAC" : selectedTruck.client?.name || "Client inconnu"}
              </p>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <Package className="w-4 h-4" />
              {isVracLoadingType(selectedTruck.loadingType) ? "Configurer le camion VRAC" : "Modifier la commande"}
            </h3>
            <div className="space-y-3">
              {isVracLoadingType(selectedTruck.loadingType) && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Statut du camion VRAC</label>
                  <select
                    value={editVracStatus}
                    onChange={(e) => setEditVracStatus(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="EN_ATTENTE">En attente</option>
                    <option value="EN_CHARGEMENT">En chargement</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    {editVracStatus === "EN_ATTENTE" 
                      ? "Le camion sera en file d'attente"
                      : "Le camion ira directement en chargement"}
                  </p>
                </div>
              )}
              {!isVracLoadingType(selectedTruck.loadingType) && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Type de chargement</label>
                    <select
                      value={editLoadingType}
                      onChange={(e) => setEditLoadingType(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option value="">Selectionner...</option>
                      <option value="sac">Sac</option>
                      <option value="palittiseur">Palittiseur</option>
                    </select>
                  </div>
              {!isPalettiseurLoadingType(editLoadingType) && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Qualite</label>
                  <select
                    value={editQuality}
                    onChange={(e) => setEditQuality(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="">Selectionner une qualite</option>
                    <option value="Swari">Swari</option>
                    <option value="Perfecto">Perfecto</option>
                    <option value="Blindée">Blindée</option>
                    <option value="Prefa">Prefa</option>
                  </select>
                </div>
              )}

              {isPalettiseurLoadingType(editLoadingType) ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Qualite 1</label>
                    <select
                      value={editQualite1}
                      onChange={(e) => setEditQualite1(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option value="">Selectionner une qualite</option>
                      <option value="Swari">Swari</option>
                      <option value="Perfecto">Perfecto</option>
                      <option value="Blindée">Blindée</option>
                      <option value="Prefa">Prefa</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Quantite 1 (Tonnes)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editQuantite1}
                      onChange={(e) => setEditQuantite1(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      placeholder="Quantite 1"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Qualite 2 (optionnel)</label>
                    <select
                      value={editQualite2}
                      onChange={(e) => setEditQualite2(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option value="">Selectionner une qualite</option>
                      <option value="Swari">Swari</option>
                      <option value="Perfecto">Perfecto</option>
                      <option value="Blindée">Blindée</option>
                      <option value="Prefa">Prefa</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Quantite 2 (Tonnes) (optionnel)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editQuantite2}
                      onChange={(e) => setEditQuantite2(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      placeholder="Quantite 2"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Quantite (Tonnes)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editQuantity}
                    onChange={(e) => setEditQuantity(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="Quantite"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Bon de commande</label>
                <input
                  type="text"
                  value={editBonDeLogon}
                  onChange={(e) => setEditBonDeLogon(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Ex: 3030989572"
                />
              </div>
              <div className="flex items-center gap-3 p-3 bg-red-50 border border-red-100 rounded-lg">
                <input
                  id="paymentBlocked"
                  type="checkbox"
                  checked={editPaymentBlocked}
                  onChange={(e) => setEditPaymentBlocked(e.target.checked)}
                  className="w-4 h-4 text-red-600 rounded focus:ring-red-500 border-gray-300"
                />
                <label htmlFor="paymentBlocked" className="text-sm font-medium text-red-700 flex items-center gap-2 cursor-pointer">
                  <Ban className="w-4 h-4" />
                  Bloquer ce camion (probleme de paiement)
                </label>
              </div>
              <button
                onClick={() => handleValidate(selectedTruck.id)}
                disabled={actionLoading || selectedTruck.paymentBlocked}
                className="w-full bg-green-600 text-white py-2.5 rounded-lg font-medium hover:bg-green-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle className="w-4 h-4" />
                {actionLoading ? "Validation..." : selectedTruck.paymentBlocked ? "Validation impossible: camion bloque" : "Valider et enregistrer"}
              </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Logistique - Verification</h1>
          <p className="text-gray-500">Camions en attente de validation logistique</p>
        </div>
        <a
          href="/vrac"
          className="flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors"
        >
          <Package className="w-4 h-4" />
          Aller au workflow VRAC
        </a>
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

      {notification && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3 text-green-800">
          <ShieldCheck className="w-5 h-5 text-green-600" />
          <p className="text-sm font-medium">{notification}</p>
        </div>
      )}

      {showVracForm && null}

      {confirmUnblock && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Confirmer le deblocage</h3>
            <p className="text-gray-600 mb-4">
              Voulez-vous debloquer le camion <strong>{confirmUnblock.matricule}</strong> ?
            </p>
            <div className="p-3 bg-amber-50 border border-amber-100 rounded-lg mb-4 text-sm text-amber-800">
              <p>Client: {confirmUnblock.client.name}</p>
              <p>Produit: {confirmUnblock.productType || confirmUnblock.quality}</p>
              <p>Quantite: {confirmUnblock.quantity} T</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmUnblock(null)}
                className="flex-1 px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={() => handleUnblock(confirmUnblock.id)}
                disabled={actionLoading}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                <Unlock className="w-4 h-4" />
                {actionLoading ? "Deblocage..." : "Debloquer"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5" />
            Camions en attente ({trucks.length})
          </h2>

          {renderTruckList()}
        </div>

        {renderSelectedTruck()}
      </div>
    </div>
  );
}
