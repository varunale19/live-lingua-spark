import { API_BASE_URL } from "../config/api";
import { getAuthToken } from "./authToken";

/**
 * Backend origin without a trailing /api, so callers can pass either
 * "/api/contacts" or "contacts" without producing "/api/api/...".
 */
export function getApiOrigin() {
  return String(API_BASE_URL || "")
    .replace(/\/$/, "")
    .replace(/\/api$/, "");
}

/**
 * Build an absolute API URL.
 * Accepts absolute URLs, "/api/..." paths, or paths relative to /api.
 */
export function buildApiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;

  const origin = getApiOrigin();
  let normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized !== "/api" && !normalized.startsWith("/api/")) {
    normalized = `/api${normalized}`;
  }
  return `${origin}${normalized}`;
}

/**
 * fetch() for protected REST routes.
 * Always sends the stored JWT as Authorization: Bearer when one exists,
 * and always includes cookies so cookie-based sessions keep working.
 *
 * Pass `authToken` to use a specific token (for example a token just
 * returned in the URL) instead of the value in localStorage.
 */
export function authFetch(path, options = {}) {
  const { headers: extraHeaders, credentials, authToken, ...rest } = options;
  const headers = new Headers(extraHeaders || {});

  if (!headers.has("Content-Type") && typeof rest.body === "string") {
    headers.set("Content-Type", "application/json");
  }

  const token = authToken !== undefined ? authToken : getAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  return fetch(buildApiUrl(path), {
    ...rest,
    headers,
    credentials: credentials ?? "include",
  });
}
