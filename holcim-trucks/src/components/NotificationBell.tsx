"use client";

import { useEffect, useState, useRef } from "react";
import { Bell, Check, Info, AlertTriangle, CheckCircle, XCircle } from "lucide-react";

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  truckMatricule: string | null;
  action: string;
  read: boolean;
  createdAt: string;
}

export default function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifications(data);
      }
    } catch (e) {
      // silently fail
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const markAsRead = async (id: string) => {
    setLoading(true);
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    await fetchNotifications();
    setLoading(false);
  };

  const markAllAsRead = async () => {
    setLoading(true);
    await Promise.all(
      notifications.map((n) => fetch(`/api/notifications/${n.id}/read`, { method: "PATCH" }))
    );
    await fetchNotifications();
    setLoading(false);
  };

  const unreadCount = notifications.length;
  const hasBlockNotification = notifications.some((n) => n.action === "PAYMENT_BLOCKED");
  const hasUnblockNotification = notifications.some((n) => n.action === "PAYMENT_UNBLOCKED");

  const typeIcon = (type: string) => {
    switch (type) {
      case "SUCCESS":
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case "WARNING":
        return <AlertTriangle className="w-4 h-4 text-amber-500" />;
      case "ERROR":
        return <XCircle className="w-4 h-4 text-red-500" />;
      default:
        return <Info className="w-4 h-4 text-blue-500" />;
    }
  };

  const typeBg = (type: string) => {
    switch (type) {
      case "SUCCESS":
        return "bg-green-50 border-green-100";
      case "WARNING":
        return "bg-amber-50 border-amber-100";
      case "ERROR":
        return "bg-red-50 border-red-100";
      default:
        return "bg-blue-50 border-blue-100";
    }
  };

  const actionAccent = (action: string) => {
    switch (action) {
      case "PAYMENT_BLOCKED":
        return "border-l-4 border-l-red-500";
      case "PAYMENT_UNBLOCKED":
        return "border-l-4 border-l-green-500";
      default:
        return "";
    }
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
    if (diff < 60) return "A l'instant";
    if (diff < 3600) return `Il y a ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `Il y a ${Math.floor(diff / 3600)} h`;
    return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        className={`relative p-2.5 rounded-xl transition-all duration-200 ${
          unreadCount > 0
            ? hasBlockNotification
              ? "bg-red-50 text-red-600 border-2 border-red-200 shadow-sm ring-2 ring-red-100 animate-pulse"
              : hasUnblockNotification
              ? "bg-green-50 text-green-600 border-2 border-green-200 shadow-sm ring-2 ring-green-100"
              : "bg-blue-50 text-blue-600 border-2 border-blue-200 shadow-sm ring-2 ring-blue-100 animate-pulse"
            : "bg-gray-50 text-slate-400 border-2 border-gray-100 hover:bg-gray-100 hover:text-slate-600 hover:border-gray-200"
        }`}
        title="Notifications"
      >
        <Bell className="w-6 h-6" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[11px] font-bold min-w-[20px] h-5 flex items-center justify-center rounded-full shadow-md border-2 border-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-2 w-80 bg-white rounded-xl shadow-2xl border border-gray-200 z-[100] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <h3 className="font-semibold text-sm text-gray-900">Notifications</h3>
            {unreadCount > 0 && (
              <button
                onClick={markAllAsRead}
                disabled={loading}
                className="text-xs text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1 disabled:opacity-50"
              >
                <Check className="w-3 h-3" />
                Tout marquer lu
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-gray-400 text-sm">
                <Bell className="w-8 h-8 mx-auto mb-2 opacity-40" />
                Aucune notification
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 border-b border-gray-50 hover:bg-gray-50 transition-colors ${typeBg(n.type)} ${actionAccent(n.action)}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">{typeIcon(n.type)}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{n.title}</p>
                      <p className="text-xs text-gray-600 mt-0.5">{n.message}</p>
                      <div className="flex items-center justify-between mt-1.5">
                        <span className="text-[10px] text-gray-400">{formatTime(n.createdAt)}</span>
                        <button
                          onClick={() => markAsRead(n.id)}
                          disabled={loading}
                          className="text-[10px] text-blue-600 hover:text-blue-700 font-medium flex items-center gap-0.5 disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          Marquer lu
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
