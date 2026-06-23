"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { signOut, useSession } from "next-auth/react";
import NotificationBell from "./NotificationBell";
import {
  LayoutDashboard,
  Truck,
  ClipboardCheck,
  Package,
  History,
  Timer,
  Users,
  LogOut,
  Shield,
} from "lucide-react";

export default function Navbar() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const role = session?.user?.role;

  const links = [
    { href: "/dashboard", label: "Tableau de Bord", icon: LayoutDashboard, roles: ["AGENT_PORTE", "AGENT_LOGISTIQUE", "AGENT_EXPEDITION", "ADMIN"] },
    { href: "/porte", label: "Porte (Entree)", icon: Truck, roles: ["AGENT_PORTE", "ADMIN"] },
    { href: "/logistique", label: "Logistique", icon: ClipboardCheck, roles: ["AGENT_LOGISTIQUE", "ADMIN"] },
    { href: "/expedition", label: "Expedition", icon: Package, roles: ["AGENT_EXPEDITION", "ADMIN"] },
    { href: "/suivi-temps", label: "Suivi des temps", icon: Timer, roles: ["AGENT_EXPEDITION", "ADMIN"] },
    { href: "/historique", label: "Historique", icon: History, roles: ["AGENT_PORTE", "AGENT_LOGISTIQUE", "AGENT_EXPEDITION", "ADMIN"] },
    { href: "/admin", label: "Administration", icon: Users, roles: ["ADMIN"] },
  ];

  return (
    <nav className="w-64 bg-white border-r border-gray-200 text-slate-700 min-h-screen flex flex-col">
      <div className="p-6 border-b border-gray-100">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Image src="/holcim-logo.png" alt="Holcim" width={40} height={40} className="object-contain" />
            <div>
              <h1 className="text-lg font-bold text-slate-800">FlowGate</h1>
              <p className="text-xs text-slate-400">Gestion des Camions</p>
            </div>
          </div>
          <NotificationBell />
        </div>
      </div>

      <div className="flex-1 py-4">
        {links
          .filter((l) => l.roles.includes(role || ""))
          .map((link) => {
            const Icon = link.icon;
            const isActive = pathname === link.href || pathname.startsWith(link.href + "/");
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-3 px-6 py-3 text-sm transition-colors ${
                  isActive
                    ? "bg-blue-500 text-white"
                    : "text-slate-600 hover:bg-gray-50 hover:text-slate-800"
                }`}
              >
                <Icon className="w-5 h-5" />
                {link.label}
              </Link>
            );
          })}
      </div>

      <div className="p-4 border-t border-gray-100">
        <div className="mb-4 px-2">
          <p className="text-sm font-medium text-slate-800">{session?.user?.name}</p>
          <p className="text-xs text-slate-400">{session?.user?.role?.replace(/_/g, " ")}</p>
        </div>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center gap-2 w-full px-4 py-2 text-sm text-red-500 hover:bg-red-50 rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Deconnexion
        </button>
      </div>
    </nav>
  );
}
