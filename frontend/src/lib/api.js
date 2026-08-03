// Guarded fetch helper for the Nearby app.
// Never calls res.json() blindly — first inspects the content-type header
// so we surface useful errors instead of "Unexpected token '<', '<!DOCTYPE '..."
// when a route accidentally returns HTML (a 404 fallback from the dev server).

const BASE = process.env.REACT_APP_BACKEND_URL;

export class ApiError extends Error {
  constructor(status, detail, contentType) {
    super(detail || `Request failed (${status})`);
    this.status = status;
    this.detail = detail;
    this.contentType = contentType;
  }
}

export async function apiFetch(path, options = {}) {
  if (!BASE) {
    throw new ApiError(0, "REACT_APP_BACKEND_URL is not configured");
  }
  const url = `${BASE}${path.startsWith("/") ? "" : "/"}${path}`;
  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });

  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.toLowerCase().includes("application/json");

  if (!isJson) {
    // Response is HTML/text (typical 404 fallback). Do NOT call res.json().
    const preview = (await res.text()).slice(0, 120);
    throw new ApiError(
      res.status,
      `Expected JSON from ${path} but got ${contentType || "unknown"} (${preview.trim()}…). Check REACT_APP_BACKEND_URL and the /api prefix.`,
      contentType,
    );
  }

  const body = await res.json();
  if (!res.ok) {
    const detail = body?.detail || body?.message || `Request failed (${res.status})`;
    throw new ApiError(res.status, detail, contentType);
  }
  return body;
}
