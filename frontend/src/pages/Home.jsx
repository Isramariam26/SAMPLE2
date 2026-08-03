import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import { MapPin, LogOut, Compass } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { HOME, LOGOUT } from "@/constants/testIds";

export default function Home() {
  const { user, loading, logout } = useAuth();
  const [spots, setSpots] = useState([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch("/api/discover");
        if (!cancelled) setSpots(data.spots || []);
      } catch (e) {
        if (!cancelled) toast.error(e.message);
      } finally {
        if (!cancelled) setFetching(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  if (loading) return <FullScreenSpinner />;
  if (!user) return <Navigate to="/login" replace />;

  const initials = (user.name || user.email || "?").trim().slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-[#FAFAF8]" data-testid={HOME.page}>
      {/* Nav */}
      <header className="sticky top-0 z-30 border-b-2 border-[#171717] bg-[#FAFAF8]/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-6 lg:px-10 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border-2 border-[#171717] bg-[#A7F3D0] shadow-[2px_2px_0_0_rgba(23,23,23,1)]">
              <MapPin className="h-4 w-4 text-[#171717]" strokeWidth={2.5} />
            </span>
            <span className="font-heading font-black tracking-tight text-xl text-[#171717]">Nearby</span>
          </div>

          <div className="flex items-center gap-3" data-testid={HOME.profileCard}>
            {user.picture ? (
              <img src={user.picture} alt={user.name} className="h-9 w-9 rounded-md border-2 border-[#171717] object-cover" />
            ) : (
              <span className="h-9 w-9 rounded-md border-2 border-[#171717] bg-[#FDE047] flex items-center justify-center font-heading font-black text-[#171717]">
                {initials}
              </span>
            )}
            <div className="hidden sm:block leading-tight">
              <p className="text-sm font-medium text-[#171717]" data-testid={HOME.profileName}>{user.name}</p>
              <p className="text-xs text-[#171717]/60" data-testid={HOME.profileEmail}>{user.email}</p>
            </div>
            <Button
              data-testid={LOGOUT.button}
              onClick={async () => { await logout(); toast.success("Signed out"); }}
              variant="ghost"
              className="border-2 border-[#171717] rounded-md bg-white hover:bg-[#FDE047] hover:-translate-y-0.5 [transition:transform_0.15s_ease,background-color_0.15s_ease] shadow-[2px_2px_0_0_rgba(23,23,23,1)] h-9 px-3"
            >
              <LogOut className="h-4 w-4 mr-1" /> <span className="text-sm">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 lg:px-10 pt-14 pb-10">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-sm uppercase tracking-[0.2em] text-[#171717]/60"
        >
          15-minute radius
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.05 }}
          className="mt-3 font-heading font-black text-5xl lg:text-6xl tracking-tighter text-[#171717] leading-[0.95]"
        >
          Hey {user.name?.split(" ")[0] || "friend"},<br />
          <span className="italic font-medium">here&apos;s what&apos;s close.</span>
        </motion.h1>
        <p className="mt-5 max-w-xl text-[#171717]/70 text-lg">
          A hand-picked slice of what&apos;s happening within a short walk. Tap a card to save it.
        </p>
      </section>

      {/* Discovery grid (Bento) */}
      <section className="max-w-6xl mx-auto px-6 lg:px-10 pb-24" data-testid={HOME.discoveryFeed}>
        {fetching ? (
          <SkeletonGrid />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {spots.map((s, i) => (
              <SpotCard key={s.id} spot={s} index={i} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function SpotCard({ spot, index }) {
  const spans = [
    "md:col-span-2 md:row-span-2",
    "md:col-span-1",
    "md:col-span-1",
    "md:col-span-3",
  ];
  const tint = ["bg-[#A7F3D0]", "bg-[#FDE047]", "bg-[#FFDAB9]", "bg-[#E5E7FF]"][index % 4];
  return (
    <motion.article
      data-testid="home-discovery-card"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.05 * index }}
      whileHover={{ y: -4 }}
      className={`relative overflow-hidden rounded-md border-2 border-[#171717] bg-white shadow-[6px_6px_0_0_rgba(23,23,23,1)] hover:shadow-[9px_9px_0_0_rgba(23,23,23,1)] [transition:transform_0.2s_ease,box-shadow_0.2s_ease] ${spans[index % spans.length]}`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden border-b-2 border-[#171717]">
        <img src={spot.image} alt={spot.name} className="h-full w-full object-cover" />
        <span className={`absolute top-3 left-3 inline-block ${tint} border-2 border-[#171717] px-2.5 py-1 text-xs font-medium rounded-sm shadow-[2px_2px_0_0_rgba(23,23,23,1)]`}>
          {spot.tag}
        </span>
      </div>
      <div className="p-5 flex items-end justify-between gap-3">
        <div>
          <h3 className="font-heading font-black text-xl text-[#171717] tracking-tight">{spot.name}</h3>
          <p className="text-sm text-[#171717]/60 mt-1 flex items-center gap-1">
            <Compass className="h-3.5 w-3.5" /> {Math.round(spot.distance_m)} m away
          </p>
        </div>
      </div>
    </motion.article>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-64 rounded-md border-2 border-[#171717] bg-white/60 animate-pulse" />
      ))}
    </div>
  );
}

function FullScreenSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAFAF8]">
      <div className="h-10 w-10 rounded-md border-2 border-[#171717] bg-[#A7F3D0] animate-pulse shadow-[3px_3px_0_0_rgba(23,23,23,1)]" />
    </div>
  );
}
