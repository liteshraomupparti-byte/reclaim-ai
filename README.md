# RECLAIM AI — Intelligent Campus Lost & Found Platform

**Lost something? Let's bring it back.**

- **Live Deployment:** https://reclaim-ai-sandy.vercel.app
- **Repository:** https://github.com/liteshraomupparti-byte/reclaim-ai

RECLAIM AI replaces slow, manual campus Lost & Found noticeboards with a real-time AI recovery ecosystem. Students and staff can report lost or found belongings with interactive satellite pins or directly through a voice-enabled AI Assistant, let multi-signal AI connect matching items, verify true ownership through a sealed private verification vault, and coordinate safe handovers.

---

## Problem Statement & Solution Alignment

Traditional campus Lost & Found workflows fail because lost reports and found reports are fragmented across noticeboards, chat groups, and reception desks, while publicly posting identifying details (wallet contents, ID numbers, serial marks) invites fraudulent claims.

RECLAIM AI solves this end-to-end:
1. **Multi-Signal AI Matching Engine** — Combines category alignment, semantic & synonym description similarity, visual/color analysis, Haversine spatial proximity, and time relevance with strict category and proximity guardrails so matches are explainable and never fabricated.
2. **Autonomous Tool-Calling AI Assistant (with Voice & TTS)** — Allows users to query real-time status of their items, search live campus finds, analyze uploaded photos, and publish lost or found reports directly through natural conversation.
3. **Private Ownership Verification Vault** — Finder-provided secret details stay strictly isolated (`privateVault` in Firestore & owner-only API serialization) and are used to generate private verification questions before handover coordination unlocks.
4. **Real-Time Campus Satellite Map** — Centered on St. Mary's Rehabilitation University (Deshmukhi, Telangana), letting users drop exact lost/found pins, search campus landmarks, and discover live community items with coordinate privacy obfuscation for found items.

---

## Google Services Integration

| Google Service | How RECLAIM AI Uses It |
| --- | --- |
| **Google Maps JavaScript API** | Interactive Satellite Hybrid campus map (`DiscoverMapPage` & `LocationPicker`), click-to-drop custom pins, live Lost/Found/Match markers, and geolocation targeting. |
| **Google Places API (New)** | Campus building autocomplete and nearby landmark lookup combined with the custom `campus_locations` dataset. |
| **Firebase Authentication** | Email/Password registration & login, Google Sign-In (`signInWithPopup` + redirect fallback), password reset emails, and server-side Firebase ID token verification via Google Identity Toolkit (`POST /api/auth/firebase`). |
| **Cloud Firestore & Security Rules** | Real-time cloud sync for user profiles (`users/{uid}`), public reports with WGS-84 coordinates & base32 geohash (`reports/{reportId}`), and strictly owner-isolated `reports/{reportId}/privateVault/{docId}` enforced by [firestore.rules](./firestore.rules). |
| **Google Gemini Vision (`gemini-2.5-flash-lite` / Gemini API)** | Multimodal item photo analysis extracting title, category, color, material, and visual tags for match scoring. |

---

## Architecture & Key Qualities

- **Frontend:** React 19, TypeScript, Vite (lazy route code-splitting + vendor chunking), Tailwind CSS v4, Framer Motion, Web Speech API (TTS + Voice Input).
- **Backend:** Express.js + Node.js 22 (`node:sqlite` + Vercel Serverless Functions via `api/index.ts`), Zod schema validation, Helmet, rate limiting, and Multer MIME/size-validated uploads.
- **Security:** Zero hardcoded secrets (`.env` gitignored, Vercel encrypted env vars), strict `firestore.rules`, HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), private vault isolation, and deterministic coordinate obfuscation (~22–40m) on public found-item markers.
- **Accessibility:** Semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), skip-to-content link, ARIA dialogs/live regions (`role="dialog"`, `role="log"`, `aria-live="polite"`), high-contrast keyboard focus indicators, and `prefers-reduced-motion` support.

---

## Local Setup

```bash
npm install
cp .env.example .env
# Fill in your VITE_GOOGLE_MAPS_API_KEY, VITE_FIREBASE_*, and LLM API keys in .env
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend API server: `http://127.0.0.1:4000`

---

## Testing & Verification

Run the automated unit and HTTP integration test suite (uses an isolated temporary database):

```bash
npm test
```

Run full production build and strict TypeScript check:

```bash
npm run build
```

Test suites included in `tests/`:
- `tests/aiEngine.test.ts` — Multi-signal matching accuracy, category & proximity guardrails, campus coordinate resolution, and image analysis.
- `tests/geohash.test.ts` — Base32 geohash encoding, WGS-84 coordinate validation, Haversine distance, and found-item privacy obfuscation.
- `tests/verificationService.test.ts` — Private question generation without secret leakage and ownership confidence evaluation.
- `tests/api.integration.test.ts` — End-to-end Express API lifecycle: health, auth validation, 401 protection, cross-user Lost → Found AI matching, private vault isolation, live map filtering, campus location search, and AI Assistant tools.
