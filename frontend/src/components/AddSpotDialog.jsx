import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Upload, X, Compass, Image as ImageIcon } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { resolveImageUrl } from "@/lib/img";
import { ADD_SPOT } from "@/constants/testIds";

const BASE = process.env.REACT_APP_BACKEND_URL;

const DEFAULT_LATLNG = { lat: 48.2082, lng: 16.3738 };

export default function AddSpotDialog({ open, onClose, onCreated, presetCoords }) {
  const fileRef = useRef(null);
  const [name, setName] = useState("");
  const [tag, setTag] = useState("Coffee");
  const [blurb, setBlurb] = useState("");
  const [preview, setPreview] = useState(null);
  const [imageUrl, setImageUrl] = useState(null); // returned by /api/spots/upload-image
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [coords, setCoords] = useState(presetCoords || DEFAULT_LATLNG);
  const [coordsSource, setCoordsSource] = useState(presetCoords ? "device" : "default");

  useEffect(() => {
    if (open) {
      setName(""); setTag("Coffee"); setBlurb(""); setPreview(null); setImageUrl(null);
      setCoords(presetCoords || DEFAULT_LATLNG);
      setCoordsSource(presetCoords ? "device" : "default");
    }
  }, [open, presetCoords]);

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) {
      toast.error("Geolocation isn't supported");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setCoordsSource("device");
        toast.success("Pin dropped at your location");
      },
      () => toast.error("Couldn't get location — using Vienna sample"),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const pickFile = () => fileRef.current?.click();

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP image"); return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5 MB"); return;
    }
    setPreview(URL.createObjectURL(file));
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${BASE}/api/spots/upload-image`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const ctype = res.headers.get("content-type") || "";
      if (!ctype.toLowerCase().includes("application/json")) {
        throw new ApiError(res.status, "Upload endpoint returned non-JSON — check backend");
      }
      const body = await res.json();
      if (!res.ok) throw new ApiError(res.status, body?.detail || "Upload failed");
      setImageUrl(body.url);
      toast.success("Photo uploaded");
    } catch (err) {
      toast.error(err.message);
      setPreview(null);
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { toast.error("Give it a name"); return; }
    if (!imageUrl) { toast.error("Add a photo first"); return; }
    setSubmitting(true);
    try {
      const created = await apiFetch("/api/spots", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          tag: tag.trim() || "Spot",
          blurb: blurb.trim(),
          lat: coords.lat,
          lng: coords.lng,
          image: imageUrl,
        }),
      });
      toast.success(`${created.name} is now on Nearby`);
      onCreated?.(created);
      onClose?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-[#171717]/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.form
            data-testid={ADD_SPOT.dialog}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={submit}
            className="w-full max-w-lg bg-[#FAFAF8] border-2 border-[#171717] rounded-md shadow-[8px_8px_0_0_rgba(23,23,23,1)] overflow-hidden"
          >
            <header className="flex items-center justify-between border-b-2 border-[#171717] px-6 py-4 bg-[#FDE047]">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#171717]/70">New</p>
                <h2 className="font-heading font-black text-2xl text-[#171717] leading-none tracking-tight">Add a spot</h2>
              </div>
              <button type="button" onClick={onClose} className="h-9 w-9 rounded-md border-2 border-[#171717] bg-white shadow-[2px_2px_0_0_rgba(23,23,23,1)] flex items-center justify-center hover:bg-[#FFDAB9]">
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="p-6 space-y-5">
              {/* Photo */}
              <div>
                <label className="text-xs uppercase tracking-widest text-[#171717]/60">Photo</label>
                <div className="mt-2 rounded-md border-2 border-dashed border-[#171717] bg-white overflow-hidden">
                  {preview ? (
                    <div className="relative">
                      <img src={preview} alt="preview" className="w-full h-48 object-cover" />
                      {uploading && (
                        <div className="absolute inset-0 bg-[#171717]/40 flex items-center justify-center text-white text-sm font-medium">
                          Uploading…
                        </div>
                      )}
                    </div>
                  ) : (
                    <button type="button" onClick={pickFile} className="w-full h-48 flex flex-col items-center justify-center gap-2 text-[#171717]/70 hover:bg-[#FDE047]/30 [transition:background-color_0.15s_ease]">
                      <ImageIcon className="h-6 w-6" />
                      <span className="text-sm">Tap to choose a photo</span>
                      <span className="text-xs text-[#171717]/50">JPG / PNG / WebP · max 5 MB</span>
                    </button>
                  )}
                </div>
                <input
                  ref={fileRef}
                  data-testid={ADD_SPOT.fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={onFile}
                />
                {preview && (
                  <button type="button" onClick={pickFile} className="mt-2 text-xs font-medium underline underline-offset-4 decoration-[#A7F3D0] decoration-2">
                    Replace photo
                  </button>
                )}
              </div>

              {/* Name */}
              <div>
                <label className="text-xs uppercase tracking-widest text-[#171717]/60">Name</label>
                <input
                  data-testid={ADD_SPOT.nameInput}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Blue Bottle on 5th"
                  className="mt-2 w-full h-11 px-3 rounded-md border-2 border-[#171717] bg-white shadow-[2px_2px_0_0_rgba(23,23,23,1)] focus:outline-none focus:ring-2 focus:ring-[#171717] focus:ring-offset-1"
                />
              </div>

              {/* Tag */}
              <div>
                <label className="text-xs uppercase tracking-widest text-[#171717]/60">Tag</label>
                <input
                  data-testid={ADD_SPOT.tagInput}
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  maxLength={40}
                  placeholder="Coffee / Dinner / Bookshop"
                  className="mt-2 w-full h-11 px-3 rounded-md border-2 border-[#171717] bg-white shadow-[2px_2px_0_0_rgba(23,23,23,1)] focus:outline-none focus:ring-2 focus:ring-[#171717] focus:ring-offset-1"
                />
              </div>

              {/* Blurb */}
              <div>
                <label className="text-xs uppercase tracking-widest text-[#171717]/60">One-line blurb (optional)</label>
                <textarea
                  data-testid={ADD_SPOT.blurbInput}
                  value={blurb}
                  onChange={(e) => setBlurb(e.target.value)}
                  maxLength={400}
                  rows={3}
                  placeholder="Why should someone walk here?"
                  className="mt-2 w-full px-3 py-2 rounded-md border-2 border-[#171717] bg-white shadow-[2px_2px_0_0_rgba(23,23,23,1)] focus:outline-none focus:ring-2 focus:ring-[#171717] focus:ring-offset-1 resize-none"
                />
              </div>

              {/* Location */}
              <div className="flex items-center justify-between rounded-md border-2 border-[#171717] bg-white px-3 py-3">
                <div>
                  <p className="text-xs uppercase tracking-widest text-[#171717]/60">Location</p>
                  <p className="text-sm mt-0.5 font-medium">
                    {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                    <span className="text-[#171717]/50 font-normal ml-2">
                      {coordsSource === "device" ? "· your device" : "· default (Vienna)"}
                    </span>
                  </p>
                </div>
                <button
                  data-testid={ADD_SPOT.useLocation}
                  type="button"
                  onClick={useMyLocation}
                  className="h-9 px-3 rounded-md border-2 border-[#171717] bg-[#A7F3D0] shadow-[2px_2px_0_0_rgba(23,23,23,1)] text-sm font-medium inline-flex items-center gap-2 hover:-translate-y-0.5 [transition:transform_0.15s_ease]"
                >
                  <Compass className="h-4 w-4" /> Use my location
                </button>
              </div>
            </div>

            <footer className="flex items-center justify-end gap-3 border-t-2 border-[#171717] px-6 py-4 bg-white">
              <button
                data-testid={ADD_SPOT.cancelButton}
                type="button"
                onClick={onClose}
                className="h-11 px-4 rounded-md border-2 border-[#171717] bg-white shadow-[2px_2px_0_0_rgba(23,23,23,1)] font-medium hover:bg-[#FFDAB9]"
              >Cancel</button>
              <button
                data-testid={ADD_SPOT.submitButton}
                disabled={submitting || uploading || !imageUrl || !name.trim()}
                type="submit"
                className="h-11 px-4 rounded-md border-2 border-[#171717] bg-[#171717] text-white shadow-[3px_3px_0_0_rgba(167,243,208,1)] hover:shadow-[5px_5px_0_0_rgba(167,243,208,1)] hover:-translate-y-0.5 [transition:transform_0.15s_ease,box-shadow_0.15s_ease] font-medium inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:translate-y-0"
              >
                <Upload className="h-4 w-4" />
                {submitting ? "Adding…" : "Add spot"}
              </button>
            </footer>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Little helper exported for callers that want to preview an uploaded URL
export function usePreviewSrc(url) {
  return resolveImageUrl(url);
}
