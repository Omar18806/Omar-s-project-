"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Truck, LogIn, ClipboardList, Eye, Package } from "lucide-react";

export default function VracDashboard() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
    setLoading(false);
  }, [status, router]);

  if (loading || !session) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const userRole = (session.user as any)?.role;

  const roles = {
    AGENT_PORTE: {
      title: "Saisie - Enregistrement d'Arrivée",
      description: "Enregistrez l'arrivée des camions VRAC",
      icon: LogIn,
      href: "/vrac/saisie",
      color: "bg-blue-50 border-blue-200 hover:bg-blue-100",
      allowed: ["AGENT_PORTE", "ADMIN"],
    },
    AGENT_LOGISTIQUE: {
      title: "Logistique - Validation & Autorisation",
      description: "Validez, autorisez et attribuez les commandes",
      icon: ClipboardList,
      href: "/vrac/logistique",
      color: "bg-green-50 border-green-200 hover:bg-green-100",
      allowed: ["AGENT_LOGISTIQUE", "ADMIN"],
    },
    LOGISTIQUE_CHARGEMENT: {
      title: "Logistique - Fin de Chargement",
      description: "Confirmez la fin du chargement et la sortie des camions",
      icon: Package,
      href: "/vrac/chargement",
      color: "bg-orange-50 border-orange-200 hover:bg-orange-100",
      allowed: ["AGENT_LOGISTIQUE", "ADMIN"],
    },
    AGENT_EXPEDITION: {
      title: "Suivi - Tracking & Monitoring",
      description: "Suivez en temps réel l'état des camions (lecture seule)",
      icon: Eye,
      href: "/vrac/suivi",
      color: "bg-purple-50 border-purple-200 hover:bg-purple-100",
      allowed: ["AGENT_EXPEDITION", "AGENT_LOGISTIQUE", "ADMIN"],
    },
  };

  const availableRoles = Object.entries(roles).filter(
    ([_, config]) =>
      config.allowed.includes(userRole) || userRole === "ADMIN"
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Gestion VRAC - Système Intégré</h1>
        <p className="text-gray-500 mt-2">
          Bienvenue {session.user?.name}, sélectionnez votre module selon votre rôle
        </p>
      </div>

      {availableRoles.length === 0 ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
          <p className="text-red-700 font-medium">Accès non autorisé</p>
          <p className="text-red-600 text-sm mt-1">Vous n'avez pas accès à ce module</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {availableRoles.map(([key, config]) => {
            const Icon = config.icon;
            return (
              <Link key={key} href={config.href}>
                <div
                  className={`border rounded-xl p-8 cursor-pointer transition-all transform hover:scale-105 ${config.color}`}
                >
                  <div className="flex items-start justify-between mb-4">
                    <Icon className="w-8 h-8 text-gray-600" />
                  </div>
                  <h2 className="text-xl font-semibold text-gray-900 mb-2">
                    {config.title}
                  </h2>
                  <p className="text-gray-600 text-sm">{config.description}</p>
                  <div className="mt-6 inline-block px-4 py-2 bg-white rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50">
                    Accéder →
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="font-semibold text-gray-900 mb-4">Nouveau Workflow VRAC</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 text-sm text-gray-600">
          <div>
            <p className="font-medium text-gray-700 mb-2">1. Arrivée Camion</p>
            <p>Agent port enregistre matricule, conducteur, transporteur et commentaires.</p>
          </div>
          <div>
            <p className="font-medium text-gray-700 mb-2">2. Validation Logistique</p>
            <p>Logistique attribue commande, qualité, code VAS et autorise l'entrée.</p>
          </div>
          <div>
            <p className="font-medium text-gray-700 mb-2">3. Chargement</p>
            <p>Suivi des temps d'entrée, début et fin de chargement.</p>
          </div>
          <div>
            <p className="font-medium text-gray-700 mb-2">4. Fin Chargement</p>
            <p>Logistique confirme la fin du chargement et sortie du camion.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
