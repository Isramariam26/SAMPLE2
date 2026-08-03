import { Star } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { SPOT } from "@/constants/testIds";

/**
 * StarRating renders a 1-5 star widget.
 * - `avg` / `count`: displayed as summary text.
 * - `myRating`: highlighted stars.
 * - `canRate`: only true when the current user has checked in.
 * - `spotId`: used to POST /api/spots/{id}/rate.
 */
export function StarRating({ avg, count, myRating, canRate, spotId, onRated }) {
  const [hover, setHover] = useState(0);
  const active = hover || myRating || 0;

  const submit = async (stars) => {
    if (!canRate) {
      toast("Check in first to rate this spot");
      return;
    }
    try {
      const res = await apiFetch(`/api/spots/${spotId}/rate`, {
        method: "POST",
        body: JSON.stringify({ stars }),
      });
      toast.success(`Rated ${stars}★`);
      onRated?.(res.rating);
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="flex items-center gap-2" data-testid={SPOT.ratingStars}>
      <div className="flex items-center gap-0.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            data-testid={`${SPOT.ratingStar}-${n}`}
            type="button"
            onMouseEnter={() => canRate && setHover(n)}
            onClick={(e) => { e.preventDefault(); submit(n); }}
            disabled={!canRate}
            title={canRate ? `Rate ${n}★` : "Check in to rate"}
            className={`p-0.5 rounded-sm outline-none focus:ring-2 focus:ring-[#171717] focus:ring-offset-1 ${canRate ? "cursor-pointer hover:-translate-y-0.5 [transition:transform_0.12s_ease]" : "cursor-not-allowed opacity-70"}`}
          >
            <Star
              className={`h-4 w-4 ${n <= active ? "fill-[#FDE047] text-[#171717]" : "text-[#171717]/50"}`}
              strokeWidth={2}
            />
          </button>
        ))}
      </div>
      <span className="text-xs text-[#171717]/60" data-testid={SPOT.ratingSummary}>
        {count > 0 ? (
          <>
            <span className="font-medium text-[#171717]">{avg.toFixed(1)}</span>
            <span> · {count} {count === 1 ? "rating" : "ratings"}</span>
          </>
        ) : (
          <span>{canRate ? "Be the first to rate" : "No ratings yet"}</span>
        )}
      </span>
    </div>
  );
}
