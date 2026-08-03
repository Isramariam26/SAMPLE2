import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { AUTH_CALLBACK } from "@/constants/testIds";

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
export default function AuthCallback() {
  const location = useLocation();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [error, setError] = useState(null);
  const hasProcessed = useRef(false);

  useEffect(() => {
    if (hasProcessed.current) return;
    hasProcessed.current = true;

    const hash = location.hash || "";
    const match = hash.match(/session_id=([^&]+)/);
    const sessionId = match ? decodeURIComponent(match[1]) : null;
    if (!sessionId) {
      setError("Missing session_id in callback URL");
      return;
    }

    (async () => {
      try {
        const res = await apiFetch("/api/auth/session", {
          method: "POST",
          body: JSON.stringify({ session_id: sessionId }),
        });
        // Clear the hash before navigating so it doesn't loop
        window.history.replaceState(null, "", window.location.pathname);
        setUser(res.user);
        navigate("/", { replace: true, state: { user: res.user } });
      } catch (e) {
        setError(e.message || "Could not complete sign-in");
      }
    })();
  }, [location.hash, navigate, setUser]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAFAF8] p-6">
      {error ? (
        <div
          data-testid={AUTH_CALLBACK.error}
          className="max-w-md w-full rounded-md border-2 border-[#171717] bg-white p-6 shadow-[4px_4px_0_0_rgba(23,23,23,1)]"
        >
          <p className="text-sm uppercase tracking-widest text-[#171717]/60">Sign-in error</p>
          <p className="mt-2 font-heading font-black text-2xl text-[#171717]">{error}</p>
          <button
            onClick={() => navigate("/login", { replace: true })}
            className="mt-6 h-11 px-4 rounded-md border-2 border-[#171717] bg-[#FDE047] shadow-[3px_3px_0_0_rgba(23,23,23,1)] font-medium"
          >
            Back to login
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3" data-testid={AUTH_CALLBACK.loading}>
          <div className="h-6 w-6 rounded-md border-2 border-[#171717] bg-[#A7F3D0] animate-pulse" />
          <p className="font-heading font-black text-lg text-[#171717]">Signing you in…</p>
        </div>
      )}
    </div>
  );
}
