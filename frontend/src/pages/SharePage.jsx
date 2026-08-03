import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { MapPin, Compass, ArrowRight, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { resolveImageUrl } from "@/lib/img";
import { SHARE_PAGE } from "@/constants/testIds";

export default function SharePage() {
  const { id } = useParams();
  const [spot, setSpot] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await apiFetch(`/api/spots/${id}`);
        if (!cancelled) setSpot(s);
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 1800);
    } catch (_e) {
      toast.error("Couldn't copy");
    }
  };

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAF8] p-6">
        <div className="max-w-md w-full rounded-md border-2 border-[#171717] bg-white p-6 shadow-[4px_4px_0_0_rgba(23,23,23,1)]">
          <p className="text-sm uppercase tracking-widest text-[#171717]/60">Not found</p>
          <p className="mt-2 font-heading font-black text-2xl text-[#171717]">{error}</p>
          <Link to="/" className="mt-6 inline-block h-11 px-4 rounded-md border-2 border-[#171717] bg-[#FDE047] shadow-[3px_3px_0_0_rgba(23,23,23,1)] font-medium leading-[2.5]">Back to Nearby</Link>
        </div>
      </div>
    );
  }

  if (!spot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAF8]">
        <div className="h-10 w-10 rounded-md border-2 border-[#171717] bg-[#A7F3D0] animate-pulse shadow-[3px_3px_0_0_rgba(23,23,23,1)]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8]" data-testid={SHARE_PAGE.page}>
      <header className="border-b-2 border-[#171717] bg-[#FAFAF8]/85 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-6 lg:px-10 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border-2 border-[#171717] bg-[#A7F3D0] shadow-[2px_2px_0_0_rgba(23,23,23,1)]">
              <MapPin className="h-4 w-4 text-[#171717]" strokeWidth={2.5} />
            </span>
            <span className="font-heading font-black tracking-tight text-xl text-[#171717]">Nearby</span>
          </Link>
          <button
            onClick={copyLink}
            className="h-10 px-4 rounded-md border-2 border-[#171717] bg-white shadow-[2px_2px_0_0_rgba(23,23,23,1)] font-medium text-sm inline-flex items-center gap-2 hover:bg-[#FDE047] hover:-translate-y-0.5 [transition:transform_0.15s_ease,background-color_0.15s_ease]"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 lg:px-10 py-10">
        <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="text-sm uppercase tracking-[0.2em] text-[#171717]/60">Shared spot</motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          data-testid={SHARE_PAGE.name}
          className="mt-3 font-heading font-black text-5xl lg:text-6xl tracking-tighter text-[#171717] leading-[0.95]"
        >
          {spot.name}
        </motion.h1>
        <p className="mt-3 text-[#171717]/70 flex items-center gap-2">
          <span className="inline-block bg-[#FDE047] border-2 border-[#171717] px-2 py-0.5 text-xs font-medium rounded-sm shadow-[1.5px_1.5px_0_0_rgba(23,23,23,1)]">
            {spot.tag}
          </span>
          <Compass className="h-4 w-4" /> {formatDistance(spot.distance_m)} from central Vienna
        </p>

        <div className="mt-8 rounded-md overflow-hidden border-2 border-[#171717] shadow-[6px_6px_0_0_rgba(23,23,23,1)]">
          <img src={resolveImageUrl(spot.image)} alt={spot.name} className="w-full aspect-[16/9] object-cover" />
        </div>

        {spot.blurb && (
          <p className="mt-8 text-lg text-[#171717]/85 leading-relaxed max-w-2xl">{spot.blurb}</p>
        )}

        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Link
            to="/"
            data-testid={SHARE_PAGE.openApp}
            className="h-12 px-5 rounded-md border-2 border-[#171717] bg-[#171717] text-white shadow-[4px_4px_0_0_rgba(167,243,208,1)] hover:shadow-[6px_6px_0_0_rgba(167,243,208,1)] hover:-translate-y-0.5 font-medium text-base inline-flex items-center gap-2 [transition:transform_0.15s_ease,box-shadow_0.15s_ease] leading-[2.75]"
          >
            Open in Nearby <ArrowRight className="h-4 w-4" />
          </Link>
          {spot.visitors?.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex -space-x-2">
                {spot.visitors.slice(0, 4).map((v, i) => (
                  <img key={i} src={v.picture} alt={v.name} className="h-8 w-8 rounded-md border-2 border-[#171717] object-cover bg-white" />
                ))}
              </div>
              <span className="text-sm text-[#171717]/70">Recently visited</span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function formatDistance(m) {
  if (m == null) return "—";
  if (m < 950) return `${m} m`;
  return `${(m / 1000).toFixed(1)} km`;
}
