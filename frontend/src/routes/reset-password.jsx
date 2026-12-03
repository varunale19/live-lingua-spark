import React, { useState } from "react";
import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { AudioLines, Lock, AlertCircle, CheckCircle2, ArrowLeft } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset Password — LinguaLive AI" },
      { name: "description", content: "Choose a new password for your LinguaLive AI account." },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { resetPassword, openAuthModal } = useAuth();
  const search = useSearch({ strict: false });
  const token = search?.token || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!token) {
      setError("This reset link is invalid. Please request a new password reset email.");
      return;
    }
    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    const res = await resetPassword(token, password);
    setIsSubmitting(false);

    if (res.success) {
      setSuccessMsg(res.message || "Password updated successfully.");
    } else {
      setError(res.message || "Password reset failed. The link may be invalid or expired.");
    }
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-50/50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px] rounded-3xl border border-slate-100 bg-white p-7 sm:p-9 shadow-2xl">
        <div className="flex items-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-500/20">
            <AudioLines size={22} />
          </span>
          <span className="text-lg font-bold tracking-tight text-slate-900">LinguaLive AI</span>
        </div>

        <div className="mt-6">
          <h2 className="text-2xl font-extrabold text-slate-900">Choose a New Password</h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Enter and confirm your new password below.
          </p>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 p-3.5 text-xs text-red-700">
            <AlertCircle size={16} className="shrink-0 text-red-500 mt-0.5" />
            <span className="leading-relaxed font-medium">{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-xs text-emerald-800">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-600 mt-0.5" />
            <span className="leading-relaxed font-medium">{successMsg}</span>
          </div>
        )}

        {!successMsg ? (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">New Password</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder-slate-400 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Confirm New Password</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder-slate-400 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !token}
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-md shadow-blue-500/20 transition-all hover:bg-blue-700 disabled:opacity-60 flex items-center justify-center gap-2 mt-2"
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  Updating...
                </span>
              ) : (
                "Update Password"
              )}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              openAuthModal("login");
            }}
            className="mt-6 w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-md shadow-blue-500/20 transition-all hover:bg-blue-700 flex items-center justify-center gap-2"
          >
            Back to Sign In
          </button>
        )}

        <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs font-semibold text-slate-600">
          <Link to="/" className="inline-flex items-center gap-1 text-blue-600 hover:underline font-bold">
            <ArrowLeft size={13} /> Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
