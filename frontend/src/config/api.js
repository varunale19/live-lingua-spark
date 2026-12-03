/**
 * Centralized API & Socket.IO base URL configuration.
 * Uses Vite environment variables in production with local development fallbacks.
 */
export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");

export const SOCKET_URL = (
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL ||
  "http://localhost:5000"
).replace(/\/$/, "");
