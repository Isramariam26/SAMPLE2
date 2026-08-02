# Nearby — PRD

## Overview
A location-based ephemeral photo-sharing mobile app (Expo + FastAPI + MongoDB) focused on hyper-local, opt-in interaction with strong privacy defaults.

## Core Features (MVP)
1. **3-screen onboarding** — explicit labels explaining radius, privacy toggle, and expiry (no mystery-box UX).
2. **Username/password auth** — JWT-based, bcrypt password hashing, tokens stored in SecureStore.
3. **Location-based feed** — shows non-expired posts within a configurable radius (200m/500m/1km/2km/5km; default 500m).
4. **One-tap privacy toggle** — chosen *before* posting: `Public nearby`, `Friends only`, or `Just me`.
5. **Auto-expiring posts** — 1h / 4h / 12h / 24h, user-selectable per post.
6. **Basic profile** — avatar + display name + list of active posts + manage friends.
7. **Friends** — search by username, add/remove (bidirectional), friends_only posts require friendship.
8. **Manual refresh** — no real-time push; user pulls-to-refresh or taps `Refresh Nearby`.

## Tech Stack
- **Frontend**: Expo SDK 54, Expo Router, react-native-keyboard-controller, expo-location, expo-image-picker, expo-linear-gradient.
- **Backend**: FastAPI, Motor (async MongoDB), PyJWT, passlib[bcrypt], geopy (kept for future use).
- **Storage**: Photos stored as base64 in MongoDB (mobile-preview-friendly).
- **Auth**: JWT (HS256, 30-day expiry).

## Design
Modern minimalist / iOS-Native Clean — monochrome base (`#F9F9F7` / `#1C1C1E`) with single ochre/terracotta accent `#D96C4A`. Bottom tab navigation (Feed, Post, Profile).

## API Surface
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/profile`
- `POST /api/posts`, `GET /api/posts/nearby?lat&lon&radius_m`, `GET /api/posts/mine`, `DELETE /api/posts/{id}`
- `GET /api/users/search?q`, `GET /api/friends`, `POST /api/friends/{id}`, `DELETE /api/friends/{id}`

## Not in MVP
- Push notifications (out of scope per problem statement)
- Comments / likes / DMs
- Real-time updates (deliberate — manual refresh only)
- Post moderation / reporting
