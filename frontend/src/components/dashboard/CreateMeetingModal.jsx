import React, { useState, useEffect } from "react";
import { X, Video, Copy, Check, Sparkles, Key, Eye, EyeOff, ShieldCheck, Users, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { API_BASE_URL } from "../../config/api";

export const CreateMeetingModal = ({ isOpen, onClose, onSuccess }) => {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [participantInput, setParticipantInput] = useState("");
  const [selectedParticipants, setSelectedParticipants] = useState([]);
  const [availableContacts, setAvailableContacts] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdMeeting, setCreatedMeeting] = useState(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Fetch user's contacts for easy participant selection
      fetch(`${API_BASE_URL}/api/contacts`, { credentials: "include" })
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.contacts)) {
            setAvailableContacts(data.contacts);
          }
        })
        .catch((err) => console.error("Error loading contacts in modal:", err));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAddParticipantEmail = () => {
    const trimmed = participantInput.trim();
    if (!trimmed) return;
    if (selectedParticipants.includes(trimmed)) {
      toast.error("Participant already added");
      return;
    }
    setSelectedParticipants([...selectedParticipants, trimmed]);
    setParticipantInput("");
  };

  const handleToggleContact = (contact) => {
    const identifier = contact.email || contact.name || contact.id;
    if (!identifier) return;
    if (selectedParticipants.includes(identifier)) {
      setSelectedParticipants(selectedParticipants.filter((e) => e !== identifier));
    } else {
      setSelectedParticipants([...selectedParticipants, identifier]);
    }
  };

  const handleRemoveParticipant = (item) => {
    setSelectedParticipants(selectedParticipants.filter((e) => e !== item));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/meetings/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          participants: selectedParticipants,
        }),
      });

      const data = await res.json();
      if (data.success && data.meeting) {
        setCreatedMeeting(data.meeting);
        toast.success(
          selectedParticipants.length > 0
            ? `Meeting created and ${selectedParticipants.length} invitation(s) sent!`
            : "Meeting created successfully!"
        );
      } else {
        toast.error(data.message || "Failed to create meeting");
      }
    } catch (error) {
      console.error("Error creating meeting:", error);
      toast.error("Network error while creating meeting");
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyMeetingId = () => {
    if (createdMeeting?.meetingId) {
      navigator.clipboard.writeText(createdMeeting.meetingId);
      setCopiedId(true);
      toast.success("Meeting ID copied to clipboard!");
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const copyPassword = () => {
    if (createdMeeting?.password) {
      navigator.clipboard.writeText(createdMeeting.password);
      setCopiedPass(true);
      toast.success("Meeting Password copied to clipboard!");
      setTimeout(() => setCopiedPass(false), 2000);
    }
  };

  const handleStart = () => {
    if (createdMeeting?.meetingId && createdMeeting?.password) {
      sessionStorage.setItem(
        `lingualive-meeting-${createdMeeting.meetingId}`,
        JSON.stringify({ password: createdMeeting.password })
      );
    }
    onSuccess(createdMeeting);
    onClose();
  };

  const handleModalClose = () => {
    setCreatedMeeting(null);
    setName("");
    setDescription("");
    setSelectedParticipants([]);
    setParticipantInput("");
    setShowPassword(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={handleModalClose} />

      <div className="relative w-full max-w-lg rounded-3xl bg-white p-7 shadow-2xl z-10 border border-slate-100 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-500/20">
              <Video size={20} />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                {createdMeeting ? "Meeting Created 🎉" : "Create a Meeting"}
              </h3>
              <p className="text-xs text-slate-500">
                {createdMeeting ? "Share credentials or invite participants" : "Start a live video conversation"}
              </p>
            </div>
          </div>

          <button onClick={handleModalClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {!createdMeeting ? (
          <form onSubmit={handleCreate} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Meeting Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Germany Client Call"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 px-3.5 text-sm font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Optional Description</label>
              <input
                type="text"
                placeholder="e.g. Project status sync & live translation test"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 px-3.5 text-sm font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {/* Invite Participants / Notify Contacts */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Invite Participants (Real-Time Notification)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Enter participant name or email (e.g. Bhuvan or friend@example.com)"
                  value={participantInput}
                  onChange={(e) => setParticipantInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddParticipantEmail();
                    }
                  }}
                  className="flex-1 rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddParticipantEmail}
                  className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer flex items-center gap-1"
                >
                  <Plus size={13} /> Add
                </button>
              </div>

              {/* Quick Contact Selection */}
              {availableContacts.length > 0 && (
                <div className="pt-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Or select from Contacts:
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {availableContacts.map((c) => {
                      const isSelected = selectedParticipants.includes(c.email) || selectedParticipants.includes(c.name);
                      return (
                        <button
                          key={c.id || c._id}
                          type="button"
                          onClick={() => handleToggleContact(c)}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                            isSelected
                              ? "bg-blue-50 border-blue-300 text-blue-700 font-bold"
                              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          {isSelected && <Check size={11} className="text-blue-600" />}
                          {c.name} {c.email ? `(${c.email})` : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected List Chips */}
              {selectedParticipants.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedParticipants.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-800"
                    >
                      {email}
                      <button
                        type="button"
                        onClick={() => handleRemoveParticipant(email)}
                        className="text-blue-600 hover:text-blue-900 cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-blue-50/70 p-3.5 border border-blue-100 text-xs text-slate-600">
              <span className="font-bold text-blue-700 flex items-center gap-1.5 mb-1">
                <Sparkles size={14} /> Automatic Spoken-Language Detection
              </span>
              You can speak naturally in any language (Telugu, English, Hindi, etc.). No need to select what language you speak!
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? "Generating Room..." : "Generate Meeting"}
            </button>
          </form>
        ) : (
          <div className="mt-6 space-y-4">
            {/* Meeting ID Field */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Meeting ID</span>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-lg font-extrabold text-slate-900 tracking-wider">
                  {createdMeeting.meetingId}
                </span>
                <button
                  type="button"
                  onClick={copyMeetingId}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer"
                >
                  {copiedId ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  {copiedId ? "Copied" : "Copy ID"}
                </button>
              </div>
            </div>

            {/* Meeting Password Field */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Key size={11} className="text-blue-600" /> Meeting Password
                </span>
                <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  Protected
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-bold text-slate-900 tracking-wider">
                    {showPassword ? createdMeeting.password : "••••••••"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title={showPassword ? "Hide Password" : "Show Password"}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={copyPassword}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer border border-emerald-200"
                >
                  {copiedPass ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  {copiedPass ? "Copied" : "Copy Password"}
                </button>
              </div>
            </div>

            {/* Notice */}
            <div className="rounded-xl bg-blue-50/70 p-3 border border-blue-100 text-xs text-slate-600 flex items-start gap-2.5">
              <ShieldCheck size={16} className="text-blue-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Share both the <strong>Meeting ID</strong> and <strong>Meeting Password</strong> with participants to let them join.
              </p>
            </div>

            <button
              onClick={handleStart}
              className="w-full rounded-2xl bg-blue-600 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 transition-all cursor-pointer"
            >
              Start Meeting
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
