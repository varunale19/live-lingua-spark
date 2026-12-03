import { useState, useEffect, useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { API_BASE_URL } from "../config/api";
import {
  Video,
  Calendar,
  Clock,
  Sparkles,
  Search,
  Plus,
  Copy,
  Check,
  MoreVertical,
  CheckCircle2,
  Info,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  X,
  XCircle,
  AlertTriangle,
  Trash2,
  Lock,
  Unlock,
  Link2,
  Key,
  Eye,
  EyeOff,
  CalendarClock,
  Share2,
  Globe,
} from "lucide-react";
import { toast } from "sonner";
import { DashboardLayout } from "../components/dashboard/DashboardLayout";
import { NotificationBell } from "../components/dashboard/NotificationBell";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { useRequireAuth } from "../hooks/useRequireAuth";
import { LANGUAGES } from "../config/languages";

export const Route = createFileRoute("/meetings")({
  head: () => ({
    meta: [
      { title: "My Meetings — LinguaLive AI" },
      { name: "description", content: "View and manage your translation meetings and participant listening preferences." },
    ],
  }),
  component: MeetingsPage,
});

function getUserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function toLocalDateInputValue(dateObj) {
  const d = new Date(dateObj);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toLocalTimeInputValue(dateObj) {
  const d = new Date(dateObj);
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function getDefaultScheduleDateAndTime() {
  // Default to 1 hour from now rounded to next 5 minutes in local time
  const d = new Date(Date.now() + 60 * 60 * 1000);
  const remainder = d.getMinutes() % 5;
  if (remainder !== 0) {
    d.setMinutes(d.getMinutes() + (5 - remainder));
  }
  d.setSeconds(0, 0);
  return {
    date: toLocalDateInputValue(d),
    time: toLocalTimeInputValue(d),
  };
}

function combineLocalDateAndTimeToDate(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatLocalDate(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatLocalTime(isoStr) {
  if (!isoStr) return "—";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatLocalTimeWithZone(isoStr) {
  if (!isoStr) return "—";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    }).format(d);
  } catch {
    return `${formatLocalDate(isoStr)} ${formatLocalTime(isoStr)}`;
  }
}

function getFrontEndMeetingLink(meetingId, fallbackLink) {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/room?id=${meetingId}`;
  }
  return fallbackLink || `http://localhost:8080/room?id=${meetingId}`;
}

function getSessionSavedPassword(meetingId) {
  if (typeof window === "undefined" || !meetingId) return null;
  try {
    const raw = sessionStorage.getItem(`lingualive-meeting-${meetingId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.password || null;
  } catch {
    return null;
  }
}

function MeetingsPage() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { loading: authLoading } = useRequireAuth();
  const navigate = useNavigate();

  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [copiedId, setCopiedId] = useState(null);
  const [copiedLinkKey, setCopiedLinkKey] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);

  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [scheduledSuccessMeeting, setScheduledSuccessMeeting] = useState(null);
  const [selectedDetailsMeeting, setSelectedDetailsMeeting] = useState(null);
  const [rescheduleTargetMeeting, setRescheduleTargetMeeting] = useState(null);
  const [confirmCancelMeeting, setConfirmCancelMeeting] = useState(null);
  const [confirmDeleteMeeting, setConfirmDeleteMeeting] = useState(null);

  const [isCancelling, setIsCancelling] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [currentTime, setCurrentTime] = useState(Date.now());

  // Schedule form states
  const defaultSched = getDefaultScheduleDateAndTime();
  const [schedName, setSchedName] = useState("");
  const [schedDesc, setSchedDesc] = useState("");
  const [schedDate, setSchedDate] = useState(defaultSched.date);
  const [schedTime, setSchedTime] = useState(defaultSched.time);
  const [schedDuration, setSchedDuration] = useState(30);
  const [schedRequirePassword, setSchedRequirePassword] = useState(false);
  const [schedPassword, setSchedPassword] = useState("");
  const [showSchedPassword, setShowSchedPassword] = useState(false);
  const [showCreatedPassword, setShowCreatedPassword] = useState(false);
  const [schedError, setSchedError] = useState("");

  const [schedParticipantInput, setSchedParticipantInput] = useState("");
  const [schedParticipants, setSchedParticipants] = useState([]); // Array of { key, identifier, displayName, email, listeningLanguage }
  const [contactsList, setContactsList] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reschedule form states
  const [reschedDate, setReschedDate] = useState("");
  const [reschedTime, setReschedTime] = useState("");
  const [reschedDuration, setReschedDuration] = useState(30);
  const [reschedPasswordAction, setReschedPasswordAction] = useState("keep");
  const [reschedNewPassword, setReschedNewPassword] = useState("");
  const [reschedError, setReschedError] = useState("");
  const [isRescheduling, setIsRescheduling] = useState(false);

  const userTimezone = useMemo(() => getUserTimeZone(), []);
  const todayLocalStr = toLocalDateInputValue(new Date());

  useEffect(() => {
    fetchMeetings(true);
    fetchContacts();
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
      fetchMeetings(false);
    }, 5000);

    const closeMenu = () => setOpenMenuId(null);
    window.addEventListener("click", closeMenu);

    return () => {
      clearInterval(interval);
      window.removeEventListener("click", closeMenu);
    };
  }, []);

  // Immediately refresh meetings when a new notification arrives (invite/reschedule/cancel)
  useEffect(() => {
    if (!socket) return;
    const onNotif = () => {
      fetchMeetings(false);
    };
    socket.on("notification:new", onNotif);
    return () => {
      socket.off("notification:new", onNotif);
    };
  }, [socket]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, pageSize]);

  const fetchContacts = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/contacts`, { credentials: "include" });
      const data = await res.json();
      if (data.success && Array.isArray(data.contacts)) {
        setContactsList(data.contacts);
      }
    } catch (e) {
      console.error("Error fetching contacts:", e);
    }
  };

  const fetchMeetings = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/meetings`, {
        credentials: "include",
      });
      const data = await res.json();
      if (data.success && data.meetings) {
        setMeetings(data.meetings);
        // Keep details modal synced if open
        setSelectedDetailsMeeting((prev) => {
          if (!prev) return null;
          return data.meetings.find((item) => item.meetingId === prev.meetingId) || prev;
        });
      }
    } catch (error) {
      console.error("Fetch meetings error:", error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const copyText = (text, feedbackMsg, flagSetter, flagVal) => {
    navigator.clipboard.writeText(text);
    if (flagSetter) {
      flagSetter(flagVal);
      setTimeout(() => flagSetter(null), 2000);
    }
    toast.success(feedbackMsg);
  };

  const copyMeetingId = (id, e) => {
    if (e) e.stopPropagation();
    copyText(id, "Meeting ID copied!", setCopiedId, id);
  };

  const copyMeetingLink = (meetingId, e) => {
    if (e) e.stopPropagation();
    const link = getFrontEndMeetingLink(meetingId);
    copyText(link, "Meeting link copied!", setCopiedLinkKey, meetingId);
  };

  const copyFullInvitation = (meetingObj, explicitPassword = null) => {
    const link = getFrontEndMeetingLink(meetingObj.meetingId, meetingObj.meetingLink);
    const pwd = explicitPassword || getSessionSavedPassword(meetingObj.meetingId);
    const whenText = meetingObj.scheduledAt
      ? formatLocalTimeWithZone(meetingObj.scheduledAt)
      : `${meetingObj.date || "Scheduled"} ${meetingObj.time || ""}`;

    const lines = [
      `You are invited to a LinguaLive AI meeting: "${meetingObj.name}"`,
      `Date & Time: ${whenText}`,
      `Duration: ${meetingObj.expectedDuration || 30} minutes`,
      `Join Link: ${link}`,
      `Meeting ID: ${meetingObj.meetingId}`,
    ];
    if (pwd) {
      lines.push(`Password: ${pwd}`);
    } else if (meetingObj.isPasswordProtected) {
      lines.push(`Note: This meeting requires a password.`);
    }
    navigator.clipboard.writeText(lines.join("\n"));
    toast.success("Full invitation copied to clipboard!");
  };

  const handleJoinRoom = async (meetingId) => {
    navigate({ to: "/room", search: { id: meetingId } });
  };

  const openScheduleModal = () => {
    const defaults = getDefaultScheduleDateAndTime();
    setSchedName("");
    setSchedDesc("");
    setSchedDate(defaults.date);
    setSchedTime(defaults.time);
    setSchedDuration(30);
    setSchedRequirePassword(false);
    setSchedPassword("");
    setShowSchedPassword(false);
    setShowCreatedPassword(false);
    setSchedParticipants([]);
    setSchedParticipantInput("");
    setSchedError("");
    setScheduledSuccessMeeting(null);
    setIsScheduleModalOpen(true);
  };

  const handleAddManualParticipant = () => {
    const val = schedParticipantInput.trim();
    if (!val) return;
    const key = val.toLowerCase();
    if (schedParticipants.some((p) => p.key === key || p.email?.toLowerCase() === key)) {
      toast.error("Participant already added");
      return;
    }

    // Check if matches an existing contact to prefill preferred listening language
    const matchedContact = contactsList.find(
      (c) => c.email?.toLowerCase() === key || c.name?.toLowerCase() === key
    );

    setSchedParticipants([
      ...schedParticipants,
      {
        key,
        identifier: matchedContact?.email || val,
        displayName: matchedContact?.name || val,
        email: matchedContact?.email || (val.includes("@") ? val : ""),
        listeningLanguage:
          matchedContact?.preferredLanguage ||
          matchedContact?.preferredListeningLanguage ||
          user?.listeningLanguage ||
          "Telugu",
      },
    ]);
    setSchedParticipantInput("");
  };

  const handleToggleContactParticipant = (contact) => {
    const identifier = contact.email || contact.name || contact.id;
    if (!identifier) return;
    const key = identifier.toLowerCase();
    const exists = schedParticipants.some(
      (p) => p.key === key || (contact.email && p.email?.toLowerCase() === contact.email.toLowerCase())
    );
    if (exists) {
      setSchedParticipants(
        schedParticipants.filter(
          (p) => p.key !== key && (!contact.email || p.email?.toLowerCase() !== contact.email.toLowerCase())
        )
      );
    } else {
      setSchedParticipants([
        ...schedParticipants,
        {
          key,
          identifier,
          displayName: contact.name,
          email: contact.email || "",
          listeningLanguage:
            contact.preferredLanguage ||
            contact.preferredListeningLanguage ||
            user?.listeningLanguage ||
            "Telugu",
        },
      ]);
    }
  };

  const handleParticipantLanguageChange = (key, newLang) => {
    setSchedParticipants((prev) =>
      prev.map((p) => (p.key === key ? { ...p, listeningLanguage: newLang } : p))
    );
  };

  const handleRemoveParticipant = (key) => {
    setSchedParticipants((prev) => prev.filter((p) => p.key !== key));
  };

  const generateRandomLocalPassword = () => {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let pwd = "";
    for (let i = 0; i < 8; i++) {
      pwd += chars[Math.floor(Math.random() * chars.length)];
    }
    setSchedPassword(pwd);
    setShowSchedPassword(true);
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    setSchedError("");

    if (!schedName.trim()) {
      setSchedError("Meeting title is required.");
      return;
    }

    const scheduledLocalDate = combineLocalDateAndTimeToDate(schedDate, schedTime);
    if (!scheduledLocalDate) {
      setSchedError("Please choose a valid meeting date and start time.");
      return;
    }

    if (scheduledLocalDate.getTime() <= Date.now()) {
      setSchedError("Scheduled date and time must be in the future.");
      return;
    }

    const durationNum = Number(schedDuration);
    if (!Number.isFinite(durationNum) || durationNum < 5 || durationNum > 720) {
      setSchedError("Expected duration must be between 5 and 720 minutes.");
      return;
    }

    if (schedRequirePassword && schedPassword.trim() && schedPassword.trim().length < 4) {
      setSchedError("Meeting password must be at least 4 characters (or leave blank to auto-generate).");
      return;
    }

    setIsSubmitting(true);
    try {
      const payloadParticipants = schedParticipants.map((p) => ({
        identifier: p.identifier,
        email: p.email || undefined,
        name: p.displayName,
        listeningLanguage: p.listeningLanguage,
      }));

      const res = await fetch(`${API_BASE_URL}/api/meetings/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: schedName.trim(),
          description: schedDesc.trim(),
          scheduledAt: scheduledLocalDate.toISOString(),
          expectedDuration: Math.round(durationNum),
          timezone: userTimezone,
          participants: payloadParticipants,
          requirePassword: schedRequirePassword,
          password: schedRequirePassword ? schedPassword.trim() : "",
          autoGeneratePassword: schedRequirePassword && !schedPassword.trim(),
        }),
      });

      const data = await res.json();
      if (data.success && data.meeting) {
        if (data.meeting.password) {
          sessionStorage.setItem(
            `lingualive-meeting-${data.meeting.meetingId}`,
            JSON.stringify({ password: data.meeting.password })
          );
        }
        setScheduledSuccessMeeting(data.meeting);
        toast.success(
          data.meeting.invitedParticipantsCount > 0
            ? `Meeting scheduled and ${data.meeting.invitedParticipantsCount} invitation(s) sent!`
            : "Meeting scheduled successfully!"
        );
        fetchMeetings(false);
      } else {
        setSchedError(data.message || "Failed to schedule meeting");
        toast.error(data.message || "Failed to schedule meeting");
      }
    } catch (error) {
      console.error("Schedule error:", error);
      setSchedError("Network error scheduling meeting.");
      toast.error("Network error scheduling meeting");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openRescheduleModal = (meeting) => {
    const baseDate = meeting.scheduledAt ? new Date(meeting.scheduledAt) : new Date(Date.now() + 60 * 60 * 1000);
    setRescheduleTargetMeeting(meeting);
    setReschedDate(toLocalDateInputValue(baseDate));
    setReschedTime(toLocalTimeInputValue(baseDate));
    setReschedDuration(meeting.expectedDuration || 30);
    setReschedPasswordAction("keep");
    setReschedNewPassword("");
    setReschedError("");
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!rescheduleTargetMeeting) return;
    setReschedError("");

    const newLocalDate = combineLocalDateAndTimeToDate(reschedDate, reschedTime);
    if (!newLocalDate) {
      setReschedError("Please select a valid date and time.");
      return;
    }

    if (newLocalDate.getTime() <= Date.now()) {
      setReschedError("Rescheduled date and time must be in the future.");
      return;
    }

    if (reschedPasswordAction === "custom" && reschedNewPassword.trim().length < 4) {
      setReschedError("New password must be at least 4 characters.");
      return;
    }

    setIsRescheduling(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/meetings/${rescheduleTargetMeeting.meetingId}/reschedule`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            scheduledAt: newLocalDate.toISOString(),
            expectedDuration: Number(reschedDuration) || 30,
            timezone: userTimezone,
            passwordAction: reschedPasswordAction,
            password: reschedPasswordAction === "custom" ? reschedNewPassword.trim() : undefined,
          }),
        }
      );

      const data = await res.json();
      if (data.success) {
        if (data.meeting?.password) {
          sessionStorage.setItem(
            `lingualive-meeting-${rescheduleTargetMeeting.meetingId}`,
            JSON.stringify({ password: data.meeting.password })
          );
        } else if (reschedPasswordAction === "remove") {
          sessionStorage.removeItem(`lingualive-meeting-${rescheduleTargetMeeting.meetingId}`);
        }
        toast.success("Meeting rescheduled! Previous reminders replaced.");
        setRescheduleTargetMeeting(null);
        fetchMeetings(false);
      } else {
        setReschedError(data.message || "Failed to reschedule meeting.");
      }
    } catch (err) {
      console.error("Reschedule error:", err);
      setReschedError("Network error rescheduling meeting.");
    } finally {
      setIsRescheduling(false);
    }
  };

  const executeCancelMeeting = async () => {
    if (!confirmCancelMeeting) return;
    setIsCancelling(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/meetings/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ meetingId: confirmCancelMeeting.meetingId }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Meeting cancelled and pending reminders cleared.");
        setConfirmCancelMeeting(null);
        setSelectedDetailsMeeting(null);
        fetchMeetings(false);
      } else {
        toast.error(data.message || "Failed to cancel meeting");
      }
    } catch (err) {
      console.error("Error cancelling meeting:", err);
      toast.error("Network error cancelling meeting");
    } finally {
      setIsCancelling(false);
    }
  };

  const executePermanentDelete = async () => {
    if (!confirmDeleteMeeting) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/meetings/${confirmDeleteMeeting.meetingId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Meeting removed permanently.");
        setConfirmDeleteMeeting(null);
        setSelectedDetailsMeeting(null);
        fetchMeetings(false);
      } else {
        toast.error(data.message || "Failed to delete meeting");
      }
    } catch (err) {
      console.error("Error deleting meeting:", err);
      toast.error("Network error deleting meeting");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      const matchesTab =
        activeTab === "all" ||
        (activeTab === "upcoming" && (m.status === "upcoming" || m.status === "scheduled")) ||
        (activeTab === "live" && m.status === "live") ||
        (activeTab === "completed" && m.status === "completed") ||
        (activeTab === "cancelled" && m.status === "cancelled");

      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.meetingId.toLowerCase().includes(q) ||
        (m.hostName || "").toLowerCase().includes(q);

      return matchesTab && matchesSearch;
    });
  }, [meetings, activeTab, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredMeetings.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedMeetings = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredMeetings.slice(start, start + pageSize);
  }, [filteredMeetings, safePage, pageSize]);

  const counts = useMemo(
    () => ({
      all: meetings.length,
      upcoming: meetings.filter((m) => m.status === "upcoming" || m.status === "scheduled").length,
      live: meetings.filter((m) => m.status === "live").length,
      completed: meetings.filter((m) => m.status === "completed").length,
      cancelled: meetings.filter((m) => m.status === "cancelled").length,
    }),
    [meetings]
  );

  const getAvatarBg = (name) => {
    const safeName = typeof name === "string" && name.length > 0 ? name : "A";
    const char = safeName.charAt(0).toUpperCase();
    if (char >= "A" && char <= "H") return "bg-blue-600 text-white";
    if (char >= "I" && char <= "P") return "bg-purple-600 text-white";
    return "bg-indigo-600 text-white";
  };

  const renderLocalMeetingDateTime = (m) => {
    if (m.status === "live") {
      const refIso = m.startedAt || m.scheduledAt || m.createdAt;
      return {
        date: formatLocalDate(refIso) || m.date,
        time: `Started ${formatLocalTime(refIso)}`,
      };
    }
    if (m.status === "completed") {
      const refIso = m.endedAt || m.startedAt || m.createdAt;
      return {
        date: formatLocalDate(refIso) || m.date,
        time: `Ended ${formatLocalTime(refIso)}`,
      };
    }
    if (m.scheduledAt) {
      return {
        date: formatLocalDate(m.scheduledAt),
        time: formatLocalTime(m.scheduledAt),
      };
    }
    return {
      date: formatLocalDate(m.createdAt) || m.date,
      time: m.time || "Instant",
    };
  };

  const renderDynamicDuration = (m) => {
    if (m.status === "live") {
      const startIso = m.startedAt || m.createdAt;
      const mins = startIso
        ? Math.max(1, Math.floor((currentTime - new Date(startIso).getTime()) / 60000))
        : m.elapsedMinutes || 1;
      return { text: `Elapsed: ${mins} min`, label: "Live", isLive: true };
    }
    if (m.status === "completed") {
      return { text: m.duration || "1 min", label: "Actual", isLive: false };
    }
    if (m.expectedDuration) {
      return {
        text: `${m.expectedDuration} min`,
        label: m.status === "cancelled" ? "Cancelled" : "Expected",
        isLive: false,
      };
    }
    return { text: "—", label: "", isLive: false };
  };

  const liveMeeting = meetings.find((m) => m.status === "live");

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">
        Loading…
      </div>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-6 md:p-10 space-y-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-100">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">My Meetings</h1>
            <p className="mt-1 text-sm text-slate-500 font-medium">
              View and manage your translation meetings and participant listening preferences.
            </p>
          </div>
          <div className="flex items-center gap-3 self-end sm:self-auto">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-500">
              <Globe size={13} className="text-blue-600" />
              {userTimezone}
            </span>
            <NotificationBell />
          </div>
        </div>

        {/* Live Notification Banner */}
        {liveMeeting && (
          <div className="rounded-2xl bg-emerald-600 text-white p-4 border border-emerald-500 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-emerald-500/20 animate-in fade-in duration-300">
            <div className="flex items-center gap-3">
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-white"></span>
              </span>
              <div>
                <p className="font-extrabold text-sm flex items-center gap-2 flex-wrap">
                  <span>LIVE MEETING IN PROGRESS</span>
                  <span className="bg-white/20 px-2 py-0.5 rounded-full text-[10px] font-mono">
                    #{liveMeeting.meetingId}
                  </span>
                </p>
                <p className="text-xs text-emerald-100 font-medium mt-0.5">
                  "{liveMeeting.name}" is running now ({renderLocalMeetingDateTime(liveMeeting).time}). Click Enter Room to join immediately.
                </p>
              </div>
            </div>

            <button
              onClick={() => handleJoinRoom(liveMeeting.meetingId)}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-emerald-700 shadow-md hover:bg-emerald-50 transition-all shrink-0 cursor-pointer"
            >
              Enter Room
              <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* Info Banner */}
        <div className="rounded-2xl bg-blue-50/70 p-4 border border-blue-100/80 flex items-center gap-3 text-xs text-blue-900 shadow-2xs">
          <Info size={18} className="text-blue-600 shrink-0" />
          <span className="font-medium leading-relaxed">
            Participants can speak naturally in any language or combination of languages. Each participant receives translated audio in their own selected listening language.
          </span>
        </div>

        {/* Tabs, Search & Action Header */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab("all")}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === "all"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-500/20"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              All Meetings
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeTab === "all" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                {counts.all}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("upcoming")}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === "upcoming"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-500/20"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              Upcoming
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeTab === "upcoming" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                {counts.upcoming}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("live")}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === "live"
                  ? "bg-emerald-600 text-white shadow-md shadow-emerald-500/20"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              Live
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeTab === "live" ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-700"}`}>
                {counts.live}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("completed")}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === "completed"
                  ? "bg-slate-800 text-white shadow-md shadow-slate-700/20"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              Completed
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeTab === "completed" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                {counts.completed}
              </span>
            </button>

            {counts.cancelled > 0 && (
              <button
                onClick={() => setActiveTab("cancelled")}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === "cancelled"
                    ? "bg-rose-600 text-white shadow-md shadow-rose-500/20"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                Cancelled
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeTab === "cancelled" ? "bg-white/20 text-white" : "bg-rose-100 text-rose-700"}`}>
                  {counts.cancelled}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 sm:w-64">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search meetings..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3.5 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <button
              onClick={openScheduleModal}
              className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 transition-all cursor-pointer shrink-0"
            >
              <Plus size={16} />
              Schedule Meeting
            </button>
          </div>
        </div>

        {/* Meetings Table Card */}
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50/80 border-b border-slate-200/80 font-bold uppercase tracking-wider text-[11px] text-slate-500">
                <tr>
                  <th className="px-6 py-3.5">MEETING</th>
                  <th className="px-6 py-3.5">PARTICIPANTS</th>
                  <th className="px-6 py-3.5">LISTENING LANGUAGES</th>
                  <th className="px-6 py-3.5">DATE & TIME</th>
                  <th className="px-6 py-3.5">DURATION</th>
                  <th className="px-6 py-3.5">STATUS</th>
                  <th className="px-6 py-3.5">ACTION</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 font-medium">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                      Loading meetings from MongoDB...
                    </td>
                  </tr>
                ) : paginatedMeetings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                      No meetings found in this view.
                    </td>
                  </tr>
                ) : (
                  paginatedMeetings.map((m) => {
                    const isLive = m.status === "live";
                    const isScheduled = m.status === "scheduled";
                    const isUpcoming = m.status === "upcoming";
                    const isCompleted = m.status === "completed";
                    const isCancelled = m.status === "cancelled";
                    const participants = m.participants || [];
                    const dtInfo = renderLocalMeetingDateTime(m);
                    const durInfo = renderDynamicDuration(m);

                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* MEETING */}
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`relative flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
                                isLive
                                  ? "bg-emerald-50 text-emerald-600"
                                  : isCancelled
                                  ? "bg-rose-50 text-rose-500"
                                  : isScheduled || isUpcoming
                                  ? "bg-blue-50 text-blue-600"
                                  : "bg-purple-50 text-purple-600"
                              }`}
                            >
                              <Video size={18} />
                              {isLive && (
                                <span className="absolute -bottom-1 rounded-full bg-red-600 px-1 py-[1px] text-[8px] font-extrabold uppercase text-white tracking-tighter">
                                  LIVE
                                </span>
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="font-bold text-slate-900 text-sm truncate max-w-[200px]">
                                  {m.name}
                                </p>
                                {m.isPasswordProtected && (
                                  <span
                                    title="Password Protected"
                                    className="inline-flex items-center rounded bg-slate-100 p-0.5 text-slate-500"
                                  >
                                    <Lock size={11} />
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[11px] font-mono text-slate-400">
                                  ID: {m.meetingId}
                                </span>
                                <button
                                  onClick={(e) => copyMeetingId(m.meetingId, e)}
                                  className="text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                                  title="Copy Meeting ID"
                                >
                                  {copiedId === m.meetingId ? (
                                    <Check size={12} className="text-emerald-600" />
                                  ) : (
                                    <Copy size={12} />
                                  )}
                                </button>
                                <button
                                  onClick={(e) => copyMeetingLink(m.meetingId, e)}
                                  className="text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                                  title="Copy Meeting Link"
                                >
                                  {copiedLinkKey === m.meetingId ? (
                                    <Check size={12} className="text-emerald-600" />
                                  ) : (
                                    <Link2 size={12} />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* PARTICIPANTS */}
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="flex -space-x-2 overflow-hidden">
                              {participants.slice(0, 3).map((p, idx) => {
                                const displayName = p?.displayName || p?.name || "Participant";
                                return (
                                  <div
                                    key={idx}
                                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold ${getAvatarBg(
                                      displayName
                                    )}`}
                                    title={displayName}
                                  >
                                    {displayName.charAt(0).toUpperCase()}
                                  </div>
                                );
                              })}
                              {participants.length > 3 && (
                                <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-100 text-[10px] font-bold text-slate-600">
                                  +{participants.length - 3}
                                </div>
                              )}
                            </div>
                            <span className="text-xs text-slate-500 font-medium">
                              {participants.length}{" "}
                              {participants.length === 1 ? "participant" : "participants"}
                            </span>
                          </div>
                        </td>

                        {/* LISTENING LANGUAGES */}
                        <td className="px-6 py-4">
                          <div className="space-y-1">
                            {participants.slice(0, 2).map((p, idx) => {
                              const pName = p?.displayName || p?.name || "user";
                              return (
                                <div key={idx} className="flex items-center gap-1.5 text-xs">
                                  <span className="text-slate-500 font-medium truncate max-w-[90px]">
                                    {pName}:
                                  </span>
                                  <span className="font-bold text-blue-700">
                                    {p?.listeningLanguage || "Telugu"}
                                  </span>
                                </div>
                              );
                            })}
                            {participants.length > 2 && (
                              <button
                                onClick={() => setSelectedDetailsMeeting(m)}
                                className="text-[11px] font-semibold text-slate-400 hover:text-blue-600 cursor-pointer"
                              >
                                +{participants.length - 2} more
                              </button>
                            )}
                          </div>
                        </td>

                        {/* DATE & TIME (Local Browser Timezone) */}
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-slate-700 font-semibold text-xs">
                              <Calendar size={13} className="text-slate-400" />
                              {dtInfo.date}
                            </div>
                            <div className="flex items-center gap-1.5 text-slate-600 font-bold text-[11px]">
                              <Clock size={13} className="text-blue-500" />
                              {dtInfo.time}
                            </div>
                          </div>
                        </td>

                        {/* DURATION */}
                        <td className="px-6 py-4 whitespace-nowrap">
                          {durInfo.text !== "—" ? (
                            <div>
                              <div className="flex items-center gap-1.5 text-slate-900 font-bold text-xs">
                                <Clock size={13} className="text-slate-400" />
                                {durInfo.text}
                              </div>
                              {durInfo.isLive ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200 mt-1">
                                  {durInfo.label}
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold text-slate-400 block mt-0.5">
                                  {durInfo.label}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 font-mono text-xs">—</span>
                          )}
                        </td>

                        {/* STATUS */}
                        <td className="px-6 py-4 whitespace-nowrap">
                          {isScheduled && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 border border-indigo-200">
                              <CalendarClock size={12} />
                              Scheduled
                            </span>
                          )}

                          {isUpcoming && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 border border-blue-200">
                              Upcoming
                            </span>
                          )}

                          {isLive && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-200">
                              <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                              </span>
                              Live
                            </span>
                          )}

                          {isCompleted && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 border border-slate-200">
                              <CheckCircle2 size={13} className="text-slate-500" />
                              Completed
                            </span>
                          )}

                          {isCancelled && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 border border-rose-200">
                              <XCircle size={13} className="text-rose-500" />
                              Cancelled
                            </span>
                          )}
                        </td>

                        {/* ACTION */}
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {(isScheduled || isUpcoming) && (
                              <button
                                onClick={() => handleJoinRoom(m.meetingId)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 transition-all cursor-pointer"
                              >
                                Join Room
                                <ArrowRight size={13} />
                              </button>
                            )}

                            {isLive && (
                              <button
                                onClick={() => handleJoinRoom(m.meetingId)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-emerald-500/20 hover:bg-emerald-700 transition-all cursor-pointer"
                              >
                                Enter Room
                                <ArrowRight size={13} />
                              </button>
                            )}

                            <button
                              onClick={() => setSelectedDetailsMeeting(m)}
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              View Details
                            </button>

                            <div className="relative">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(openMenuId === m.meetingId ? null : m.meetingId);
                                }}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
                              >
                                <MoreVertical size={16} />
                              </button>

                              {openMenuId === m.meetingId && (
                                <div className="absolute right-0 top-8 z-30 w-48 rounded-2xl bg-white p-1.5 shadow-xl border border-slate-100 text-xs font-semibold animate-in fade-in zoom-in-95 duration-150">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMenuId(null);
                                      setSelectedDetailsMeeting(m);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                                  >
                                    <Info size={14} />
                                    View Details
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      setOpenMenuId(null);
                                      copyMeetingLink(m.meetingId, e);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                                  >
                                    <Link2 size={14} />
                                    Copy Meeting Link
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      setOpenMenuId(null);
                                      copyMeetingId(m.meetingId, e);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                                  >
                                    <Copy size={14} />
                                    Copy Meeting ID
                                  </button>
                                  {m.isHost && (isScheduled || isUpcoming) && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenMenuId(null);
                                        openRescheduleModal(m);
                                      }}
                                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                                    >
                                      <CalendarClock size={14} />
                                      Reschedule Meeting
                                    </button>
                                  )}
                                  {m.isHost && !isCompleted && !isCancelled && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenMenuId(null);
                                        setConfirmCancelMeeting(m);
                                      }}
                                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                    >
                                      <XCircle size={14} />
                                      Cancel Meeting
                                    </button>
                                  )}
                                  {m.isHost && (isCancelled || isCompleted) && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenMenuId(null);
                                        setConfirmDeleteMeeting(m);
                                      }}
                                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                    >
                                      <Trash2 size={14} />
                                      Remove Permanently
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Pagination Footer */}
          <div className="bg-slate-50/60 border-t border-slate-200/80 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 font-medium">
            <div>
              Showing{" "}
              <strong className="text-slate-900">
                {filteredMeetings.length > 0 ? (safePage - 1) * pageSize + 1 : 0}
              </strong>{" "}
              to{" "}
              <strong className="text-slate-900">
                {Math.min(safePage * pageSize, filteredMeetings.length)}
              </strong>{" "}
              of <strong className="text-slate-900">{filteredMeetings.length}</strong> meetings
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .slice(Math.max(0, safePage - 2), Math.min(totalPages, safePage + 2))
                  .map((pageNum) => (
                    <button
                      key={pageNum}
                      onClick={() => setCurrentPage(pageNum)}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold cursor-pointer ${
                        pageNum === safePage
                          ? "bg-blue-50 border border-blue-200 text-blue-600"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {pageNum}
                    </button>
                  ))}
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
              >
                <option value={10}>10 per page</option>
                <option value={25}>25 per page</option>
                <option value={50}>50 per page</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Cancel Meeting Confirmation Modal */}
      {confirmCancelMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setConfirmCancelMeeting(null)}
          />

          <div className="relative w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl z-10 border border-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-600 shrink-0">
                <AlertTriangle size={24} />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Cancel Meeting?</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  ID: #{confirmCancelMeeting.meetingId}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-red-50/70 p-4 border border-red-100 text-xs text-red-900 space-y-2">
              <p className="font-semibold leading-relaxed">
                Are you sure you want to cancel{" "}
                <strong className="text-red-950 font-extrabold">"{confirmCancelMeeting.name}"</strong>?
              </p>
              <p className="text-[11px] text-red-700 leading-normal">
                All pending 5-minute reminders will be cancelled and invited participants will be notified.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCancelMeeting(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all cursor-pointer"
              >
                Keep Meeting
              </button>

              <button
                type="button"
                disabled={isCancelling}
                onClick={executeCancelMeeting}
                className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-red-500/20 hover:bg-red-700 transition-all cursor-pointer"
              >
                <XCircle size={14} />
                {isCancelling ? "Cancelling..." : "Yes, Cancel Meeting"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {confirmDeleteMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setConfirmDeleteMeeting(null)}
          />
          <div className="relative w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl z-10 border border-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-600 shrink-0">
                <Trash2 size={22} />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Remove Meeting Record?</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  ID: #{confirmDeleteMeeting.meetingId}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove <strong>"{confirmDeleteMeeting.name}"</strong> from your meetings list.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteMeeting(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={executePermanentDelete}
                className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
              >
                <Trash2 size={14} />
                {isDeleting ? "Removing..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Meeting Modal */}
      {isScheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setIsScheduleModalOpen(false)}
          />

          <div className="relative w-full max-w-xl rounded-3xl bg-white p-7 shadow-2xl z-10 border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-500/20">
                  <Calendar size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {scheduledSuccessMeeting ? "Meeting Scheduled" : "Schedule a Meeting"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {scheduledSuccessMeeting
                      ? "Share the invitation link or Meeting ID with participants"
                      : `Set date, start time (${userTimezone}), participants & languages`}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsScheduleModalOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {!scheduledSuccessMeeting ? (
              <form onSubmit={handleScheduleSubmit} className="mt-6 space-y-4">
                {schedError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700 flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0 text-red-600" />
                    <span>{schedError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Meeting Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Project Discussion"
                    value={schedName}
                    onChange={(e) => setSchedName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 px-3.5 text-sm font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                {/* Date, Start Time, Duration */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Meeting Date *
                    </label>
                    <input
                      type="date"
                      required
                      min={todayLocalStr}
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Start Time *
                    </label>
                    <input
                      type="time"
                      required
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Expected Duration
                    </label>
                    <select
                      value={schedDuration}
                      onChange={(e) => setSchedDuration(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
                    >
                      <option value={15}>15 minutes</option>
                      <option value={30}>30 minutes</option>
                      <option value={45}>45 minutes</option>
                      <option value={60}>60 minutes (1 hr)</option>
                      <option value={90}>90 minutes</option>
                      <option value={120}>120 minutes (2 hrs)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Multilingual project discussion"
                    value={schedDesc}
                    onChange={(e) => setSchedDesc(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 px-3.5 text-sm font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                {/* Invite Participants & Select Listening Language per Participant */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Invite Participants & Set Listening Languages
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Enter name or email (e.g. Bhuvan or friend@example.com)"
                      value={schedParticipantInput}
                      onChange={(e) => setSchedParticipantInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddManualParticipant();
                        }
                      }}
                      className="flex-1 rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualParticipant}
                      className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <Plus size={13} /> Add
                    </button>
                  </div>

                  {contactsList.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                        Select from Contacts:
                      </span>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {contactsList.map((c) => {
                          const isSel = schedParticipants.some(
                            (p) =>
                              (c.email && p.email?.toLowerCase() === c.email.toLowerCase()) ||
                              p.key === (c.email || c.name || "").toLowerCase()
                          );
                          return (
                            <button
                              key={c.id || c._id}
                              type="button"
                              onClick={() => handleToggleContactParticipant(c)}
                              className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                                isSel
                                  ? "bg-blue-50 border-blue-300 text-blue-700 font-bold"
                                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              {isSel && <Check size={11} className="text-blue-600" />}
                              <span>{c.name}</span>
                              {c.preferredLanguage && (
                                <span className="text-[10px] opacity-75">
                                  ({c.preferredLanguage})
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {schedParticipants.length > 0 && (
                    <div className="space-y-2 pt-1 max-h-40 overflow-y-auto pr-1">
                      {schedParticipants.map((p) => (
                        <div
                          key={p.key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/40 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-800 truncate">{p.displayName}</p>
                            {p.email && p.email !== p.displayName && (
                              <p className="text-[10px] text-slate-500 truncate">{p.email}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <label className="text-[10px] font-bold text-slate-500 uppercase">
                              Listens in:
                            </label>
                            <select
                              value={p.listeningLanguage}
                              onChange={(e) =>
                                handleParticipantLanguageChange(p.key, e.target.value)
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-blue-700 focus:border-blue-500 focus:outline-none cursor-pointer"
                            >
                              {LANGUAGES.map((lang) => (
                                <option key={lang.code} value={lang.name}>
                                  {lang.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveParticipant(p.key)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove participant"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Meeting Password */}
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {schedRequirePassword ? (
                        <Lock size={15} className="text-blue-600" />
                      ) : (
                        <Unlock size={15} className="text-slate-400" />
                      )}
                      <div>
                        <p className="text-xs font-bold text-slate-800">
                          Optional Meeting Password
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Require a password for guests joining outside your invite list
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSchedRequirePassword(!schedRequirePassword);
                        if (schedRequirePassword) setSchedPassword("");
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                        schedRequirePassword ? "bg-blue-600" : "bg-slate-200"
                      }`}
                      role="switch"
                      aria-checked={schedRequirePassword}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                          schedRequirePassword ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {schedRequirePassword && (
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showSchedPassword ? "text" : "password"}
                          placeholder="Enter custom password (or leave empty to auto-generate)"
                          value={schedPassword}
                          onChange={(e) => setSchedPassword(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-xs font-mono text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSchedPassword(!showSchedPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showSchedPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={generateRandomLocalPassword}
                        className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-bold text-blue-700 hover:bg-blue-100 cursor-pointer shrink-0"
                      >
                        Auto-generate
                      </button>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-blue-50/70 p-3.5 border border-blue-100 text-xs text-slate-600">
                  <span className="font-bold text-blue-700 flex items-center gap-1.5 mb-1">
                    <Sparkles size={14} /> 5-Minute Persistent Reminder
                  </span>
                  Selected participants receive an invitation now, and everyone (including you) will receive a reminder 5 minutes before the meeting starts.
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2 disabled:opacity-50"
                >
                  {isSubmitting ? "Scheduling Meeting..." : "Schedule Meeting"}
                </button>
              </form>
            ) : (
              /* Post-Schedule Share Invitation View */
              <div className="mt-6 space-y-4">
                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-1">
                  <p className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    "{scheduledSuccessMeeting.name}" is scheduled!
                  </p>
                  <p className="text-xs text-emerald-700 font-medium">
                    {formatLocalTimeWithZone(scheduledSuccessMeeting.scheduledAt)} •{" "}
                    {scheduledSuccessMeeting.expectedDuration} min
                  </p>
                </div>

                {/* Meeting Link */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Shareable Meeting Link
                  </span>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-700 truncate">
                      {getFrontEndMeetingLink(
                        scheduledSuccessMeeting.meetingId,
                        scheduledSuccessMeeting.meetingLink
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyMeetingLink(scheduledSuccessMeeting.meetingId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100 cursor-pointer shrink-0"
                    >
                      <Link2 size={13} />
                      Copy Link
                    </button>
                  </div>
                </div>

                {/* Meeting ID */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Meeting ID
                  </span>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-base font-extrabold text-slate-900 tracking-wider">
                      {scheduledSuccessMeeting.meetingId}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyMeetingId(scheduledSuccessMeeting.meetingId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100 cursor-pointer"
                    >
                      <Copy size={13} />
                      Copy ID
                    </button>
                  </div>
                </div>

                {/* Optional Password Display */}
                {scheduledSuccessMeeting.isPasswordProtected && scheduledSuccessMeeting.password && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Key size={11} className="text-blue-600" /> Meeting Password
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        Protected
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {showCreatedPassword ? scheduledSuccessMeeting.password : "••••••••"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowCreatedPassword(!showCreatedPassword)}
                          className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showCreatedPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(scheduledSuccessMeeting.password, "Meeting password copied!")
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 border border-emerald-200 cursor-pointer"
                      >
                        <Copy size={13} />
                        Copy Password
                      </button>
                    </div>
                  </div>
                )}

                {scheduledSuccessMeeting.externalInviteEmails?.length > 0 && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                    <strong>External invitees:</strong>{" "}
                    {scheduledSuccessMeeting.externalInviteEmails.join(", ")} don't have a registered account yet — copy the invitation below to share with them directly.
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      copyFullInvitation(scheduledSuccessMeeting, scheduledSuccessMeeting.password)
                    }
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 cursor-pointer"
                  >
                    <Share2 size={15} />
                    Copy Full Invitation
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsScheduleModalOpen(false)}
                    className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reschedule Meeting Modal */}
      {rescheduleTargetMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setRescheduleTargetMeeting(null)}
          />

          <div className="relative w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl z-10 border border-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-500/20">
                  <CalendarClock size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">Reschedule Meeting</h3>
                  <p className="text-xs text-slate-500 truncate max-w-[240px]">
                    {rescheduleTargetMeeting.name}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRescheduleTargetMeeting(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRescheduleSubmit} className="mt-5 space-y-4">
              {reschedError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700 flex items-center gap-2">
                  <AlertTriangle size={15} className="shrink-0 text-red-600" />
                  <span>{reschedError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    New Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={todayLocalStr}
                    value={reschedDate}
                    onChange={(e) => setReschedDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    New Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={reschedTime}
                    onChange={(e) => setReschedTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Expected Duration
                </label>
                <select
                  value={reschedDuration}
                  onChange={(e) => setReschedDuration(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none cursor-pointer"
                >
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                  <option value={60}>60 minutes</option>
                  <option value={90}>90 minutes</option>
                  <option value={120}>120 minutes</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Password Setting
                </label>
                <select
                  value={reschedPasswordAction}
                  onChange={(e) => setReschedPasswordAction(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none cursor-pointer"
                >
                  <option value="keep">Keep existing password setting</option>
                  <option value="custom">Set new custom password</option>
                  <option value="auto">Auto-generate new password</option>
                  <option value="remove">Remove password protection</option>
                </select>
              </div>

              {reschedPasswordAction === "custom" && (
                <div>
                  <input
                    type="text"
                    placeholder="Enter new password (min 4 chars)"
                    value={reschedNewPassword}
                    onChange={(e) => setReschedNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Previous pending reminders will be cancelled automatically and new 5-minute reminders will be scheduled.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTargetMeeting(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRescheduling}
                  className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 cursor-pointer disabled:opacity-50"
                >
                  {isRescheduling ? "Saving..." : "Save Schedule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Comprehensive Meeting Details Modal */}
      {selectedDetailsMeeting && (() => {
        const m = selectedDetailsMeeting;
        const dtInfo = renderLocalMeetingDateTime(m);
        const durInfo = renderDynamicDuration(m);
        const sessionPwd = m.isHost ? getSessionSavedPassword(m.meetingId) : null;
        const fullLink = getFrontEndMeetingLink(m.meetingId, m.meetingLink);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setSelectedDetailsMeeting(null)}
            />

            <div className="relative w-full max-w-xl rounded-3xl bg-white p-7 shadow-2xl z-10 border border-slate-100 space-y-5 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-md">
                    <Video size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900">{m.name}</h3>
                    <p className="text-xs font-mono text-slate-400">ID: #{m.meetingId}</p>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedDetailsMeeting(null)}
                  className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Status</span>
                    <p className="font-bold text-slate-800 capitalize mt-0.5">{m.status}</p>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase">
                      {m.status === "completed" ? "Actual Duration" : "Expected Duration"}
                    </span>
                    <p className="font-bold text-slate-800 mt-0.5">{durInfo.text}</p>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Host</span>
                    <p className="font-bold text-slate-800 mt-0.5">{m.hostName || "Host"}</p>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Your Role</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold mt-0.5 ${
                        m.isHost ? "bg-blue-100 text-blue-800" : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {m.isHost ? "Host" : "Participant"}
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase">
                      Date & Start Time
                    </span>
                    <p className="font-semibold text-slate-700 mt-0.5">
                      {m.scheduledAt
                        ? formatLocalTimeWithZone(m.scheduledAt)
                        : `${dtInfo.date} (${dtInfo.time})`}
                    </p>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Security</span>
                    <p className="font-semibold text-slate-700 flex items-center gap-1 mt-0.5">
                      {m.isPasswordProtected ? (
                        <>
                          <Lock size={12} className="text-blue-600" /> Password Protected
                        </>
                      ) : (
                        <>
                          <Unlock size={12} className="text-emerald-600" /> Open Link Access
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Meeting Link & ID Copy Row */}
                <div className="pt-2 border-t border-slate-200/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">
                        Meeting Link
                      </span>
                      <span className="font-mono text-[11px] text-slate-700 truncate block">
                        {fullLink}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyMeetingLink(m.meetingId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 cursor-pointer shrink-0"
                    >
                      <Link2 size={12} /> Copy Link
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => copyMeetingId(m.meetingId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Copy size={12} /> Copy Meeting ID
                    </button>

                    {m.isHost && m.isPasswordProtected && sessionPwd && (
                      <button
                        type="button"
                        onClick={() => copyText(sessionPwd, "Meeting password copied!")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                      >
                        <Key size={12} /> Copy Password
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => copyFullInvitation(m)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Share2 size={12} /> Copy Full Invite
                    </button>
                  </div>

                  {m.isHost && m.isPasswordProtected && !sessionPwd && (
                    <p className="text-[11px] text-slate-400">
                      Password is stored hashed for security. You can set a new password via Reschedule if needed.
                    </p>
                  )}
                </div>

                {m.description && (
                  <div className="pt-2 border-t border-slate-200/60 text-xs">
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Description</span>
                    <p className="text-slate-600 mt-0.5">{m.description}</p>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold uppercase text-slate-500 tracking-wider">
                  Participants & Listening Languages ({(m.participants || []).length})
                </h4>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {(m.participants || []).map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-white font-bold text-xs">
                          {(p.displayName || p.name || "U").charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 block">
                            {p.displayName || p.name}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400 capitalize">
                            {p.role === "host"
                              ? "Host"
                              : p.hasJoined
                              ? "Joined"
                              : "Invited"}
                          </span>
                        </div>
                      </div>

                      <span className="rounded-full bg-blue-50 px-3 py-1 font-bold text-blue-700 border border-blue-100 text-[11px]">
                        Listening: {p.listeningLanguage || "Telugu"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  {(m.status === "scheduled" || m.status === "upcoming" || m.status === "live") && (
                    <button
                      onClick={() => handleJoinRoom(m.meetingId)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-blue-700 cursor-pointer"
                    >
                      {m.status === "live" ? "Enter Room" : "Join Meeting"}
                      <ArrowRight size={14} />
                    </button>
                  )}

                  {m.isHost && (m.status === "scheduled" || m.status === "upcoming") && (
                    <button
                      onClick={() => {
                        setSelectedDetailsMeeting(null);
                        openRescheduleModal(m);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 cursor-pointer"
                    >
                      <CalendarClock size={14} />
                      Reschedule
                    </button>
                  )}

                  {m.isHost && m.status !== "completed" && m.status !== "cancelled" && (
                    <button
                      onClick={() => setConfirmCancelMeeting(m)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <XCircle size={14} />
                      Cancel Meeting
                    </button>
                  )}
                </div>

                <button
                  onClick={() => setSelectedDetailsMeeting(null)}
                  className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition-all cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </DashboardLayout>
  );
}
