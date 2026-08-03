import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import { MapPin, LogOut, Compass, Bookmark, Share2, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { resolveImageUrl } from "@/lib/img";
import { StarRating } from "@/components/StarRating";
import AddSpotDialog from "@/components/AddSpotDialog";
import { HOME, LOGOUT, SPOT } from "@/constants/testIds";

const RADII = [
  { label: "5 min", meters: 400 },
  { label: "15 min", meters: 1200 },
  { label: "30 min", meters: 2400 },
  { label: "All", meters: Infinity },
];

export default function Home() {
  const { user, loading, logout } = useAuth();
  const [spots, setSpots] = useState([]);
  const [saved, setSaved] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [tab, setTab] = useState("nearby"); // "nearby" | "saved"
  const [radiusIdx, setRadiusIdx] = useState(1);
  const [coords, setCoords] = useState(null);
  const [locState, setLocState] = useState("idle"); // idle | loading | granted | denied
  const [addOpen, setAddOpen] = useState(false);

  const loadFeed = useCallback(async (c) => {
    setFetching(true);
    try {
      const q = c ? `?lat=${c.lat}&lng=${c.lng}` : "";
      const data = await apiFetch(`/api/discover${q}`);
      setSpots(data.spots || []);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setFetching(false);
    }
  }, []);

  const loadSaved = useCallback(async () => {
    try {
      const data = await apiFetch("/api/spots/saved/list");
      setSaved(data.spots || []);
    } catch (e) {
      toast.error(e.message);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadFeed(null);
    loadSaved();
  }, [user, loadFeed, loadSaved]);

  const requestLocation = () => {
    if (!("geolocation" in navigator)) {
      toast.error("Geolocation isn't supported in this browser.");
      return;
    }
    setLocState("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(c);
        setLocState("granted");
        toast.success("Using your location");
        loadFeed(c);
      },
      () => {
        setLocState("denied");
        toast.error("Location denied — showing sample area (Vienna).");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  };

  const toggleSave = async (spot) => {
    try {
      if (spot.saved) {
        await apiFetch(`/api/spots/${spot.id}/save`, { method: "DELETE" });
        toast("Removed from saved");
      } else {
        await apiFetch(`/api/spots/${spot.id}/save`, { method: "POST" });
        toast.success("Saved to your list");
      }
      // Optimistically flip in both lists
      setSpots((prev) => prev.map((s) => (s.id === spot.id ? { ...s, saved: !spot.saved } : s)));
      loadSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const checkIn = async (spot) => {
    try {
      await apiFetch(`/api/spots/${spot.id}/checkin`, { method: "POST" });
      toast.success(`Checked in at ${spot.name}`);
      loadFeed(coords);
    } catch (e) {
      toast.error(e.message);
    }
  };

  const shareSpot = async (spot) => {
    const url = `${window.location.origin}/s/${spot.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${spot.name} · Nearby`, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Share link copied");
      }
    } catch (_e) {
      // user cancelled share sheet — silent
    }
  };

  const onRated = (spotId, rating) => {
    setSpots((prev) => prev.map((s) => (s.id === spotId ? { ...s, rating } : s)));
    setSaved((prev) => prev.map((s) => (s.id === spotId ? { ...s, rating } : s)));
  };

  const onSpotCreated = (created) => {
    setSpots((prev) => [created, ...prev]);
  };

  const visibleSpots = useMemo(() => {
    const list = tab === "saved" ? saved : spots;
    const max = RADII[radiusIdx].meters;
    if (tab === "saved" || max === Infinity) return list;
    return list.filter((s) => s.distance_m <= max);
  }, [tab, spots, saved, radiusIdx]);

  if (loading) return <FullScreenSpinner />;
  if (!user) return <Navigate to="/login" replace />;

  const initials = (user.name || user.email || "?").trim().slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-[#FAFAF8]" data-testid={HOME.page}>
      <header className="sticky top-0 z-30 border-b-2 border-[#171717] bg-[#FAFAF8]/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-6 lg:px-10 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border-2 border-[#171717] bg-[#A7F3D0] shadow-[2px_2px_0_0_rgba(23,23,23,1)]">
              <MapPin className="h-4 w-4 text-[#171717]" strokeWidth={2.5} />
            </span>
            <span className="font-heading font-black tracking-tight text-xl text-[#171717]">Nearby</span>
          </div>

          <div className="flex items-center gap-3" data-testid={HOME.profileCard}>
            <Button
              data-testid={HOME.addSpotButton}
              onClick={() => setAddOpen(true)}
              className="border-2 border-[#171717] rounded-md bg-[#FDE047] text-[#171717] hover:bg-[#FDE047] hover:-translate-y-0.5 [transition:transform_0.15s_ease,background-color_0.15s_ease] shadow-[2px_2px_0_0_rgba(23,23,23,1)] h-9 px-3 font-medium"
            >
              <Plus className="h-4 w-4 mr-1" /> <span className="text-sm">Add spot</span>
            </Button>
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
      <section className="max-w-6xl mx-auto px-6 lg:px-10 pt-14 pb-6">
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
          className="text-sm uppercase tracking-[0.2em] text-[#171717]/60">
          {locState === "granted" ? "Your radius" : "Sample area · Vienna"}
        </motion.p>
        <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.05 }}
          className="mt-3 font-heading font-black text-5xl lg:text-6xl tracking-tighter text-[#171717] leading-[0.95]">
          Hey {user.name?.split(" ")[0] || "friend"},<br />
          <span className="italic font-medium">here&apos;s what&apos;s close.</span>
        </motion.h1>
      </section>

      {/* Controls */}
      <section className="max-w-6xl mx-auto px-6 lg:px-10 pb-6">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          {/* Tabs */}
          <div className="inline-flex border-2 border-[#171717] rounded-md bg-white shadow-[3px_3px_0_0_rgba(23,23,23,1)]">
            <button
              data-testid={HOME.nearbyTab}
              onClick={() => setTab("nearby")}
              className={`px-4 h-10 font-medium text-sm [transition:background-color_0.15s_ease] ${tab === "nearby" ? "bg-[#171717] text-white" : "text-[#171717] hover:bg-[#FDE047]/60"}`}
            >Nearby</button>
            <span className="w-[2px] bg-[#171717]" />
            <button
              data-testid={HOME.savedTab}
              onClick={() => setTab("saved")}
              className={`px-4 h-10 font-medium text-sm inline-flex items-center gap-1.5 [transition:background-color_0.15s_ease] ${tab === "saved" ? "bg-[#171717] text-white" : "text-[#171717] hover:bg-[#A7F3D0]/60"}`}
            >
              <Bookmark className="h-3.5 w-3.5" /> Saved
              {saved.length > 0 && <span className="ml-0.5 inline-flex h-5 min-w-5 px-1 items-center justify-center rounded-sm text-[11px] font-bold bg-[#A7F3D0] text-[#171717] border border-[#171717]">{saved.length}</span>}
            </button>
          </div>

          {tab === "nearby" && (
            <div className="flex flex-wrap items-center gap-2">
              {RADII.map((r, i) => (
                <button
                  key={r.label}
                  data-testid={`${HOME.radiusChip}-${i}`}
                  onClick={() => setRadiusIdx(i)}
                  className={`h-10 px-4 rounded-md border-2 border-[#171717] font-medium text-sm shadow-[2px_2px_0_0_rgba(23,23,23,1)] [transition:transform_0.15s_ease,background-color_0.15s_ease] hover:-translate-y-0.5 ${radiusIdx === i ? "bg-[#FDE047]" : "bg-white"}`}
                >{r.label}</button>
              ))}
              <button
                data-testid={HOME.useLocationButton}
                onClick={requestLocation}
                className={`h-10 px-4 rounded-md border-2 border-[#171717] font-medium text-sm shadow-[2px_2px_0_0_rgba(23,23,23,1)] inline-flex items-center gap-2 [transition:transform_0.15s_ease,background-color_0.15s_ease] hover:-translate-y-0.5 ${locState === "granted" ? "bg-[#A7F3D0]" : "bg-white"}`}
              >
                <Compass className="h-4 w-4" />
                {locState === "loading" ? "Locating…" : locState === "granted" ? "Using your location" : "Use my location"}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Feed */}
      <section className="max-w-6xl mx-auto px-6 lg:px-10 pb-24" data-testid={HOME.discoveryFeed}>
        {fetching ? (
          <SkeletonGrid />
        ) : visibleSpots.length === 0 ? (
          tab === "saved" ? (
            <EmptySaved onSwitch={() => setTab("nearby")} />
          ) : (
            <EmptyNearby onExpand={() => setRadiusIdx(RADII.length - 1)} />
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {visibleSpots.map((s, i) => (
              <SpotCard key={s.id} spot={s} index={i}
                onSave={() => toggleSave(s)}
                onShare={() => shareSpot(s)}
                onCheckIn={() => checkIn(s)}
                onRated={(r) => onRated(s.id, r)}
              />
            ))}
          </div>
        )}
      </section>

      <AddSpotDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={onSpotCreated}
        presetCoords={coords}
      />
    </div>
  );
}

function SpotCard({ spot, index, onSave, onShare, onCheckIn, onRated }) {
  const spans = [
    "md:col-span-2 md:row-span-2",
    "md:col-span-1",
    "md:col-span-1",
    "md:col-span-3",
  ];
  const tint = ["bg-[#A7F3D0]", "bg-[#FDE047]", "bg-[#FFDAB9]", "bg-[#E5E7FF]"][index % 4];
  return (
    <motion.article
      data-testid={HOME.discoveryCard}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.05 * index }}
      whileHover={{ y: -4 }}
      className={`relative overflow-hidden rounded-md border-2 border-[#171717] bg-white shadow-[6px_6px_0_0_rgba(23,23,23,1)] hover:shadow-[9px_9px_0_0_rgba(23,23,23,1)] [transition:transform_0.2s_ease,box-shadow_0.2s_ease] ${spans[index % spans.length]}`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden border-b-2 border-[#171717]">
        <img src={resolveImageUrl(spot.image)} alt={spot.name} className="h-full w-full object-cover" />
        <span className={`absolute top-3 left-3 inline-block ${tint} border-2 border-[#171717] px-2.5 py-1 text-xs font-medium rounded-sm shadow-[2px_2px_0_0_rgba(23,23,23,1)]`}>
          {spot.tag}
        </span>
        {/* Save + Share overlay */}
        <div className="absolute top-3 right-3 flex items-center gap-2">
          <IconButton
            testId={SPOT.shareButton}
            onClick={(e) => { e.preventDefault(); onShare(); }}
            title="Share"
          >
            <Share2 className="h-4 w-4" />
          </IconButton>
          <IconButton
            testId={SPOT.saveButton}
            onClick={(e) => { e.preventDefault(); onSave(); }}
            active={spot.saved}
            title={spot.saved ? "Saved" : "Save"}
          >
            <Bookmark className={`h-4 w-4 ${spot.saved ? "fill-[#171717]" : ""}`} />
          </IconButton>
        </div>
      </div>
      <div className="p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-heading font-black text-xl text-[#171717] tracking-tight">{spot.name}</h3>
            <p className="text-sm text-[#171717]/60 mt-1 flex items-center gap-1" data-testid={SPOT.distance}>
              <Compass className="h-3.5 w-3.5" /> {formatDistance(spot.distance_m)}
              {spot.created_by_name && <span className="ml-2 text-[#171717]/50">· added by {spot.created_by_name}</span>}
            </p>
          </div>
        </div>
        {spot.blurb && <p className="text-sm text-[#171717]/75 leading-relaxed">{spot.blurb}</p>}

        <StarRating
          avg={spot.rating?.avg || 0}
          count={spot.rating?.count || 0}
          myRating={spot.rating?.my_rating}
          canRate={!!spot.has_checked_in}
          spotId={spot.id}
          onRated={onRated}
        />

        <div className="flex items-center justify-between pt-1">
          <VisitorsStack visitors={spot.visitors} />
          <button
            data-testid={SPOT.checkinButton}
            onClick={onCheckIn}
            className={`h-9 px-3 rounded-md border-2 border-[#171717] text-sm font-medium inline-flex items-center gap-1.5 shadow-[2px_2px_0_0_rgba(23,23,23,1)] hover:-translate-y-0.5 [transition:transform_0.15s_ease,background-color_0.15s_ease] ${spot.has_checked_in ? "bg-[#A7F3D0]" : "bg-white hover:bg-[#A7F3D0]"}`}
          >
            <Check className="h-3.5 w-3.5" /> {spot.has_checked_in ? "Checked in" : "Check in"}
          </button>
        </div>
      </div>
    </motion.article>
  );
}

function IconButton({ children, onClick, active, testId, title }) {
  return (
    <button
      data-testid={testId}
      onClick={onClick}
      title={title}
      className={`h-9 w-9 inline-flex items-center justify-center rounded-md border-2 border-[#171717] shadow-[2px_2px_0_0_rgba(23,23,23,1)] hover:-translate-y-0.5 [transition:transform_0.15s_ease,background-color_0.15s_ease] ${active ? "bg-[#FDE047]" : "bg-white hover:bg-[#FDE047]/70"}`}
    >
      {children}
    </button>
  );
}

function VisitorsStack({ visitors }) {
  if (!visitors || visitors.length === 0) {
    return <p className="text-xs text-[#171717]/50">Be the first to check in</p>;
  }
  const shown = visitors.slice(0, 3);
  const extra = visitors.length - shown.length;
  return (
    <div className="flex items-center gap-2" data-testid={SPOT.visitorsStack}>
      <div className="flex -space-x-2">
        {shown.map((v, i) => (
          <img
            key={i}
            src={v.picture}
            alt={v.name}
            title={v.name}
            className="h-7 w-7 rounded-md border-2 border-[#171717] object-cover bg-white"
          />
        ))}
        {extra > 0 && (
          <span className="h-7 min-w-7 px-1 rounded-md border-2 border-[#171717] bg-[#FDE047] text-[11px] font-bold text-[#171717] inline-flex items-center justify-center">
            +{extra}
          </span>
        )}
      </div>
      <span className="text-xs text-[#171717]/60">{shown.map((v) => v.name).join(", ")}{extra > 0 ? " & more" : ""}</span>
    </div>
  );
}

function EmptyNearby({ onExpand }) {
  return (
    <div className="rounded-md border-2 border-dashed border-[#171717] bg-white p-10 text-center">
      <p className="font-heading font-black text-2xl text-[#171717]">Nothing within that radius.</p>
      <p className="mt-2 text-[#171717]/70">Try a bigger walk.</p>
      <button onClick={onExpand} className="mt-5 h-10 px-4 rounded-md border-2 border-[#171717] bg-[#FDE047] shadow-[3px_3px_0_0_rgba(23,23,23,1)] font-medium">Show all</button>
    </div>
  );
}

function EmptySaved({ onSwitch }) {
  return (
    <div data-testid={HOME.emptySaved} className="rounded-md border-2 border-dashed border-[#171717] bg-white p-10 text-center">
      <p className="font-heading font-black text-2xl text-[#171717]">No saved spots yet.</p>
      <p className="mt-2 text-[#171717]/70">Tap the bookmark on any card to pin it here.</p>
      <button onClick={onSwitch} className="mt-5 h-10 px-4 rounded-md border-2 border-[#171717] bg-[#A7F3D0] shadow-[3px_3px_0_0_rgba(23,23,23,1)] font-medium">Browse nearby</button>
    </div>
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

function formatDistance(m) {
  if (m == null) return "—";
  if (m < 950) return `${m} m away`;
  return `${(m / 1000).toFixed(1)} km away`;
}
