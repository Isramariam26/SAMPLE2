// Resolve a spot image URL. If it's already absolute (http/https), return as-is.
// Otherwise prefix with REACT_APP_BACKEND_URL so /api/files/... served from the
// backend resolves through the ingress correctly.
export function resolveImageUrl(image) {
  if (!image) return "";
  if (/^https?:\/\//i.test(image)) return image;
  const base = process.env.REACT_APP_BACKEND_URL || "";
  return `${base}${image.startsWith("/") ? "" : "/"}${image}`;
}
