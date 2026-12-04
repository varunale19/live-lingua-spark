import React, { createContext, useContext, useState, useEffect } from "react";
import { API_BASE_URL as BACKEND_API_ROOT } from "../config/api";

const AuthContext = createContext(undefined);

const API_BASE_URL = `${BACKEND_API_ROOT}/api/auth`;
const LOCAL_STORAGE_KEY = "lingualive_user";
const TOKEN_STORAGE_KEY = "lingualive_token";

export const getAuthToken = () => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_STORAGE_KEY);
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("login");
  const [authError, setAuthError] = useState(null);

  const saveLocalUser = (userData, token = null) => {
    setUser(userData);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(userData));
        if (token) {
          localStorage.setItem(TOKEN_STORAGE_KEY, token);
        }
      } catch (e) {
        console.warn("LocalStorage save error:", e);
      }
    }
  };

  const removeLocalUser = () => {
    setUser(null);
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      } catch (e) {
        console.warn("LocalStorage remove error:", e);
      }
    }
  };

  const updateUser = (userData) => {
    saveLocalUser({ ...user, ...userData });
  };

  const openAuthModal = (mode = "login") => {
    setModalMode(mode);
    setIsModalOpen(true);
  };

  const closeAuthModal = () => {
    setIsModalOpen(false);
    setAuthError(null);
  };

  const checkAuthStatus = async () => {
    if (typeof window === "undefined") return;
    try {
      setLoading(true);
      const urlParams = new URLSearchParams(window.location.search);
      const urlToken = urlParams.get("token");
      const urlAuthError = urlParams.get("authError");

      if (urlAuthError) {
        setAuthError(decodeURIComponent(urlAuthError));
        openAuthModal("login");
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      const savedUser = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (savedUser) {
        try {
          setUser(JSON.parse(savedUser));
        } catch (e) {}
      }

      const storedToken = getAuthToken();
const authToken = urlToken || storedToken;

const headers = { "Content-Type": "application/json" };

if (authToken) {
  headers["Authorization"] = `Bearer ${authToken}`;
}

      const res = await fetch(`${API_BASE_URL}/me`, {
        method: "GET",
        headers,
        credentials: "include",
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          saveLocalUser(data.user, data.token || urlToken);
          if (urlToken) {
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        }
      } else {
        // Any non-OK response (401 or otherwise) means the session could not be
        // confirmed — do not keep rendering a stale local account.
        removeLocalUser();
      }
    } catch (error) {
      // The validation request itself failed (backend unreachable, network error, etc).
      // Treat this the same as a rejected session: an unconfirmed session must not be
      // trusted, otherwise a stale/invalid token would keep granting access indefinitely.
      console.warn("Auth check: could not validate session, signing out locally.", error);
      removeLocalUser();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuthStatus();
  }, []);

  const login = async (email, password) => {
    try {
      const res = await fetch(`${API_BASE_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        saveLocalUser(data.user, data.token);
        closeAuthModal();
        return { success: true };
      } else {
        return { success: false, message: data.message || "Invalid credentials." };
      }
    } catch (error) {
      console.error("Login error:", error);
      return { success: false, message: "Network error. Please check your connection and try again." };
    }
  };

  const loginWithGoogle = () => {
    if (typeof window !== "undefined") {
      window.location.href = `${API_BASE_URL}/google`;
    }
  };

  const register = async (name, email, password) => {
    try {
      const res = await fetch(`${API_BASE_URL}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name, email, password }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        saveLocalUser(data.user, data.token);
        closeAuthModal();
        return { success: true };
      } else {
        return { success: false, message: data.message || "Registration failed." };
      }
    } catch (error) {
      console.error("Registration error:", error);
      return { success: false, message: "Network error. Please check your connection and try again." };
    }
  };

  const logout = async () => {
    try {
      await fetch(`${API_BASE_URL}/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
    } catch (error) {
      console.error("Logout backend call error:", error);
    } finally {
      removeLocalUser();
      if (typeof window !== "undefined") {
        window.location.href = "/";
      }
    }
  };

  const forgotPassword = async (email) => {
    try {
      const res = await fetch(`${API_BASE_URL}/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        return {
          success: true,
          message: data.message || "If an account exists with this email, password reset instructions will be sent.",
          devResetUrl: data.devResetUrl || null,
        };
      }
      return {
        success: false,
        message: data.message || "Unable to send reset instructions right now. Please try again.",
      };
    } catch (error) {
      return {
        success: false,
        message: "Network error. Please check your connection and try again.",
      };
    }
  };

  const resetPassword = async (token, password) => {
    try {
      const res = await fetch(`${API_BASE_URL}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        return { success: true, message: data.message || "Password updated successfully." };
      }
      return { success: false, message: data.message || "Password reset failed. The link may be invalid or expired." };
    } catch (error) {
      return { success: false, message: "Network error. Please check your connection and try again." };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isModalOpen,
        modalMode,
        authError,
        setAuthError,
        openAuthModal,
        closeAuthModal,
        setModalMode,
        login,
        loginWithGoogle,
        register,
        logout,
        forgotPassword,
        resetPassword,
        checkAuthStatus,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
