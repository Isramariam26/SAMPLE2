# Nearby — PRD

## Original problem statement
SAMPLE2 — Fix "Unexpected token '<', '<!DOCTYPE '... is not valid JSON" on Signup. The signup page was calling an endpoint that returned HTML (a 404 fallback) instead of JSON. Fix by aligning the frontend request URL with a proper FastAPI route under `/api/*` and guarding `res.json()` behind a content-type check.

## User choices (2026-02)
- Add login alongside signup
- Build the full Nearby signup/login UI from scratch
- Auth: **Emergent-managed Google Auth** (not JWT/username-password)
- Backend URL: use the platform's REACT_APP_BACKEND_URL

## Architecture
- Frontend: React 19 + react-router-dom + Tailwind + shadcn/ui + framer-motion + sonner
- Backend: FastAPI + Motor (MongoDB async) + httpx
- Auth: Emergent OAuth exchange → app session token stored in `test_database.user_sessions`, HttpOnly cookie
- All backend routes prefixed with `/api`

## Users / personas
- Everyday local — wants to see nearby cafés / spots after signing in with Google in <10s.

## Core requirements (stable)
- Signup + Login pages must never crash on non-JSON responses.
- Google sign-in via Emergent OAuth is the ONLY auth method.
- Home page is protected; unauthenticated users are redirected to /login.
- Backend responses under `/api/*` are always JSON (no HTML fallbacks).

## Implemented (2026-02-03)
- `GET /api/` heartbeat
- `POST /api/auth/session` — exchanges Emergent `session_id` for a persistent `session_token`, upserts user, sets HttpOnly cookie
- `GET /api/auth/me` — returns current user via cookie or `Authorization: Bearer`
- `POST /api/auth/logout` — deletes session + clears cookie
- `POST /api/auth/register` — legacy endpoint that returns **JSON 410** (never HTML) — the direct fix for the original bug
- `GET /api/discover` — sample discovery feed (4 spots)
- Frontend: guarded `apiFetch` helper in `src/lib/api.js` that inspects `content-type` before `res.json()`
- Frontend: Signup, Login, Home, AuthCallback pages with neo-brutalist design (2px charcoal borders, hard offset shadows, pastel accents, Cabinet Grotesk/Satoshi fonts)
- Tested: 8/8 backend pytest + 5/5 Playwright checks passing

## Implemented (2026-02-03 · iteration 2)
- **Save Spots**: `POST/DELETE /api/spots/{id}/save` + `GET /api/spots/saved/list`; Home has Nearby/Saved tabs with count badge; bookmark toggle on every card
- **Friend Pins**: `POST /api/spots/{id}/checkin` + `spot_checkins` collection; each card shows a stacked-avatar row (real check-ins mixed with seeded friends), excluding the current user
- **Real Radius**: spots now have lat/lng; `GET /api/discover?lat=&lng=` recomputes Haversine distance; Home has 5/15/30-min + All chips and a "Use my location" button (browser geolocation API); empty state prompts widening
- **Share Card**: public `GET /api/spots/{id}` + `/s/:id` share page (works signed-out); Share button on each card uses `navigator.share` and falls back to clipboard copy with a toast
- Tested: 17/17 backend pytest + all Playwright checks passing

## Backlog / next
- **P1** Save/like a spot → private "list" per user
- **P1** Real geolocation → filter spots by radius (browser geo API)
- **P2** Friends / co-visits (see who else was Nearby)
- **P2** Dark mode toggle honoring theme tokens already in index.css
