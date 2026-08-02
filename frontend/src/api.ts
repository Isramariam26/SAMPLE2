import { storage } from "@/src/utils/storage";

const BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const TOKEN_KEY = "nearby.auth.token";

export type User = {
  id: string;
  username: string;
  display_name: string;
  avatar_base64?: string | null;
};

export type Post = {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_base64?: string | null;
  image_base64: string;
  caption: string;
  lat: number;
  lon: number;
  privacy: "public_nearby" | "friends_only" | "just_me";
  created_at: string;
  expires_at: string;
  distance_m: number;
  is_mine: boolean;
};

export type Friend = {
  id: string;
  username: string;
  display_name: string;
  avatar_base64?: string | null;
  friends_since: string;
};

export type Featured = {
  id: string;
  sponsor_name: string;
  title: string;
  image_base64: string;
  cta_label: string;
  cta_url?: string | null;
  active: boolean;
};

async function getToken(): Promise<string | null> {
  return storage.secureGet<string>(TOKEN_KEY, "");
}

export async function setToken(token: string) {
  await storage.secureSet(TOKEN_KEY, token);
}

export async function clearToken() {
  await storage.secureRemove(TOKEN_KEY);
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  auth = true
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (auth) {
    const token = await getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${BASE_URL}/api${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = "Request failed";
    try {
      const body = await res.json();
      msg = body.detail || msg;
    } catch {}
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as unknown as T;
  return res.json();
}

export const api = {
  register: (username: string, password: string, display_name?: string) =>
    request<{ access_token: string; user: User }>(
      "/auth/register",
      { method: "POST", body: JSON.stringify({ username, password, display_name }) },
      false
    ),
  login: (username: string, password: string) =>
    request<{ access_token: string; user: User }>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ username, password }) },
      false
    ),
  me: () => request<User>("/auth/me"),
  updateProfile: (payload: { display_name?: string; avatar_base64?: string }) =>
    request<User>("/profile", { method: "PUT", body: JSON.stringify(payload) }),
  createPost: (payload: {
    image_base64: string;
    caption?: string;
    lat: number;
    lon: number;
    privacy: "public_nearby" | "friends_only" | "just_me";
    duration_hours: 1 | 4 | 12 | 24;
  }) =>
    request<Post>("/posts", { method: "POST", body: JSON.stringify(payload) }),
  nearby: (lat: number, lon: number, radius_m: number) =>
    request<Post[]>(
      `/posts/nearby?lat=${lat}&lon=${lon}&radius_m=${radius_m}`
    ),
  myPosts: () => request<Post[]>("/posts/mine"),
  deletePost: (id: string) =>
    request<{ ok: boolean }>(`/posts/${id}`, { method: "DELETE" }),
  searchUsers: (q: string) =>
    request<User[]>(`/users/search?q=${encodeURIComponent(q)}`),
  getFriends: () => request<Friend[]>("/friends"),
  addFriend: (id: string) =>
    request<{ ok: boolean }>(`/friends/${id}`, { method: "POST" }),
  removeFriend: (id: string) =>
    request<{ ok: boolean }>(`/friends/${id}`, { method: "DELETE" }),
  featured: () => request<Featured | null>("/featured/active", {}, false),
};
