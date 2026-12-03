import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "../context/AuthContext";

/**
 * Guards a route to authenticated users only.
 * Once the initial auth check has finished, redirects to the landing page
 * and opens the login modal if no user is present.
 *
 * Usage: call at the top of a protected page component, then render a
 * loading placeholder instead of the page content while `loading` is true
 * or `user` is falsy, e.g.:
 *
 *   const { loading: authLoading } = useRequireAuth();
 *   if (authLoading || !user) return <FullPageLoader />;
 */
export function useRequireAuth() {
  const { user, loading, openAuthModal } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !user) {
      if (typeof window !== "undefined" && window.location.pathname.startsWith("/room")) {
        try {
          sessionStorage.setItem(
            "lingualive-post-auth-redirect",
            window.location.pathname + window.location.search
          );
        } catch {}
      }
      navigate({ to: "/" });
      openAuthModal("login");
    }
  }, [loading, user, navigate, openAuthModal]);

  return { user, loading };
}
