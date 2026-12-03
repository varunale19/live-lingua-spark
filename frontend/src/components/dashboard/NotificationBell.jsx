import React, { useState, useEffect, useRef } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Trash2,
  Video,
  Calendar,
  XCircle,
  Users,
  ArrowRight,
  Sparkles,
  AlarmClock,
  CalendarClock,
} from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { useAuth, getAuthToken } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import { API_BASE_URL } from "../../config/api";

function formatRelativeTime(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  const now = new Date();
  const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Gentle Web Audio API sound for real-time notifications
function playNotificationChime() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5

    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (e) {
    // Ignore audio autoplay restrictions
  }
}

export const NotificationBell = ({ onSelectMeeting }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { socket } = useSocket();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasNewPulse, setHasNewPulse] = useState(false);
  const dropdownRef = useRef(null);

  // Helper to extract JWT token from cookies or localStorage
  const getToken = () => {
    const localToken = getAuthToken();
    if (localToken) return localToken;
    if (typeof document === "undefined") return null;
    const cookies = document.cookie.split(";");
    for (let cookie of cookies) {
      const [name, value] = cookie.trim().split("=");
      if (name === "token") return value;
    }
    return null;
  };

  // Fetch initial notifications & unread count
  const fetchNotificationsData = async () => {
    if (!user) return;
    try {
      setLoading(true);
      const token = getToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const [notifsRes, countRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/notifications`, { credentials: "include", headers }),
        fetch(`${API_BASE_URL}/api/notifications/unread-count`, { credentials: "include", headers }),
      ]);

      const notifsData = await notifsRes.json();
      const countData = await countRes.json();

      if (notifsData.success && Array.isArray(notifsData.notifications)) {
        setNotifications(notifsData.notifications);
      }
      if (countData.success && typeof countData.count === "number") {
        setUnreadCount(countData.count);
      }
    } catch (err) {
      console.error("[NotificationBell] Error fetching notifications:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotificationsData();
  }, [user]);

  // Real-time notification listener on shared authenticated socket
  useEffect(() => {
    if (!socket) return;

    console.log(`[CLIENT] NotificationBell using shared socket: ${socket.id || "connecting"}`);

    const handleNewNotification = (newNotif) => {
      console.log(`[CLIENT-5] notification:new RECEIVED: ${newNotif.message}`);

      // Prepend notification
      setNotifications((prev) => [newNotif, ...prev.filter((n) => n.id !== newNotif.id)]);
      setUnreadCount((prev) => prev + 1);
      console.log(`[CLIENT-6] Notification state updated`);
      setHasNewPulse(true);
      setTimeout(() => setHasNewPulse(false), 3000);

      // Play chime
      playNotificationChime();

      // Show toast notification
      toast.info(newNotif.title || "New Notification", {
        description: newNotif.message,
        duration: 7000,
        action:
          newNotif.meetingCode && newNotif.type !== "MEETING_CANCELLED"
            ? {
                label: "Join Meeting",
                onClick: () => {
                  navigate({ to: "/room", search: { id: newNotif.meetingCode } });
                },
              }
            : undefined,
      });
    };

    socket.on("notification:new", handleNewNotification);

    return () => {
      socket.off("notification:new", handleNewNotification);
    };
  }, [socket]);

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkAsRead = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      const token = getToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE_URL}/api/notifications/${id}/read`, {
        method: "PATCH",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (data.success) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, read: true } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      console.error("Error marking notification read:", err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const token = getToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE_URL}/api/notifications/mark-all-read`, {
        method: "PATCH",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (data.success) {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        setUnreadCount(0);
        toast.success("All notifications marked as read");
      }
    } catch (err) {
      console.error("Error marking all read:", err);
    }
  };

  const handleDeleteNotification = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      const token = getToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const itemToDelete = notifications.find((n) => n.id === id);
      const res = await fetch(`${API_BASE_URL}/api/notifications/${id}`, {
        method: "DELETE",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (data.success) {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
        if (itemToDelete && !itemToDelete.read) {
          setUnreadCount((prev) => Math.max(0, prev - 1));
        }
      }
    } catch (err) {
      console.error("Error deleting notification:", err);
    }
  };

  const handleNotificationClick = (notif) => {
    if (!notif.read) {
      handleMarkAsRead(notif.id);
    }
    if (notif.meetingCode && notif.type !== "MEETING_CANCELLED") {
      setIsOpen(false);
      navigate({ to: "/room", search: { id: notif.meetingCode } });
    }
  };

  const getIcon = (type) => {
    switch (type) {
      case "MEETING_REMINDER":
        return <AlarmClock size={16} className="text-amber-600" />;
      case "MEETING_RESCHEDULED":
      case "MEETING_UPDATED":
        return <CalendarClock size={16} className="text-indigo-600" />;
      case "MEETING_SCHEDULED":
      case "MEETING_INVITATION":
        return <Video size={16} className="text-blue-600" />;
      case "MEETING_CANCELLED":
        return <XCircle size={16} className="text-rose-500" />;
      case "CONTACT_REQUEST":
        return <Users size={16} className="text-purple-600" />;
      default:
        return <Calendar size={16} className="text-indigo-600" />;
    }
  };

  const formatLocalScheduledAt = (iso) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    try {
      return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZoneName: "short",
      }).format(d);
    } catch {
      return d.toLocaleString();
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-xs hover:bg-slate-50 hover:text-slate-900 transition-all cursor-pointer ${
          hasNewPulse ? "ring-2 ring-blue-500 animate-bounce" : ""
        }`}
        title="Notifications"
        aria-label="Notifications"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1 text-[11px] font-extrabold text-white ring-2 ring-white shadow-sm animate-in zoom-in-50">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Notifications Popover Dropdown */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white shadow-2xl border border-slate-200/90 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 text-sm">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-blue-100 text-blue-700 font-bold px-2 py-0.5 text-[11px]">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
              >
                <CheckCheck size={14} />
                Mark all read
              </button>
            )}
          </div>

          {/* Notification List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {loading && notifications.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-500 mb-3">
                  <Sparkles size={22} />
                </div>
                <p className="text-sm font-bold text-slate-800">No notifications yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  You're all caught up! Real-time alerts will appear here.
                </p>
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={`group relative flex items-start gap-3 p-3.5 transition-colors cursor-pointer ${
                    n.read ? "bg-white hover:bg-slate-50/80" : "bg-blue-50/30 hover:bg-blue-50/60"
                  }`}
                >
                  {/* Icon / Avatar */}
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 border border-slate-200/60 mt-0.5">
                    {n.sender?.profilePicture ? (
                      <img
                        src={n.sender.profilePicture}
                        alt={n.sender.name}
                        className="h-full w-full rounded-xl object-cover"
                      />
                    ) : (
                      getIcon(n.type)
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0 pr-4">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <p className={`text-xs truncate ${n.read ? "font-semibold text-slate-800" : "font-extrabold text-slate-900"}`}>
                        {n.title}
                      </p>
                      <span className="text-[10px] text-slate-400 shrink-0 font-medium">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                    </div>

                    <p className="text-[12px] text-slate-600 leading-snug break-words line-clamp-3">
                      {n.message}
                    </p>

                    {n.scheduledAt && n.type !== "MEETING_CANCELLED" && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700">
                        <Calendar size={11} className="shrink-0" />
                        <span>{formatLocalScheduledAt(n.scheduledAt)}</span>
                      </div>
                    )}

                    {n.meetingCode && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 border border-slate-200/80">
                          <Video size={11} className="text-blue-600" />
                          {n.meetingCode}
                        </span>
                        {n.type !== "MEETING_CANCELLED" && (
                          <span className="text-[10px] text-blue-600 font-semibold flex items-center gap-0.5 group-hover:underline">
                            Join Meeting <ArrowRight size={10} />
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Actions & Unread Indicator */}
                  <div className="flex items-center gap-1 self-center">
                    {!n.read && (
                      <span className="h-2 w-2 rounded-full bg-blue-600 shrink-0" title="Unread" />
                    )}

                    <button
                      onClick={(e) => handleDeleteNotification(n.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 transition-all rounded-md hover:bg-rose-50 cursor-pointer"
                      title="Delete notification"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
