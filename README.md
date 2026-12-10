# RECLAIM AI

**Lost something? Let's bring it back.**

RECLAIM AI is a full-stack AI-powered Lost & Found platform featuring visual item analysis, multi-signal semantic & spatial matching, private ownership verification, an autonomous tool-calling recovery assistant, and handover coordination.

## Quick Start

```bash
npm install
npm run dev
```

- Web app: `http://localhost:5173`
- Production build & unified server:

```bash
npm run build
npm start
```

## Optional AI Provider Configuration

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to enable external multimodal vision analysis. Without an external key, the built-in multi-signal visual, semantic, location, and temporal engine powers matching and assistant workflows automatically.

## Demo Accounts

Use the **Instant Interactive Demo** buttons on the sign-in screen to experience the full end-to-end recovery lifecycle across:
- **Owner** (`maya@reclaim.ai`)
- **Finder** (`liam@reclaim.ai`)
