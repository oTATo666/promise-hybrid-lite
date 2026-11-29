# PROMISE Hybrid Lite

> **#BuildHybridAI 2026 (Firebase AI Logic Hackathon)**  
> A privacy-first, human-in-the-loop hybrid AI code-safety workbench powered by **Firebase AI Logic** (`firebase/ai`), pairing **Jinyan (On-Device Guard · Gemini Nano / Zero-Network Rule Engine)** with **Xingluo (In-Cloud Reviewer · Gemini 3.5 Flash Lite)**, live **R2 per-item code patching**, a **4-Mode Command Console**, a **Rework Loop**, and a hardware-style **One-Click E-Stop**.

- **Live Demo**: https://promise-hybrid-lite.web.app
- **Fallback Mirror**: https://promise-hybrid-lite.firebaseapp.com
- **License**: [Apache-2.0](./LICENSE)

---

## Live Production Screenshots

### 1. Workbench Overview (`#BuildHybridAI 2026`, Dual-Agent Stage & 4-Mode Bar)
![PROMISE Hybrid Lite Hero Overview](./docs/screenshots/01-hero-overview.png)

### 2. R1 Local Secret Redaction → Cloud Review (`Gemini 3.5 Flash Lite`)
![R1 Local Redaction and Cloud Review](./docs/screenshots/02-r1-redaction-cloud.png)

### 3. R2 Per-Item Approval Gate, Live Patched Code & E-Stop
![R2 Live Patched Code and E-Stop](./docs/screenshots/03-r2-patch-estop.png)

### 4. 4-Mode Command Console (`INSTRUCT`), Rework Loop & Zero-Secret Audit Trail
![4-Mode Console, Rework Loop and Audit Trail](./docs/screenshots/04-modes-rework-audit.png)

---

## Architecture Overview

Developers routinely paste code snippets containing API keys, database passwords, Bearer tokens, or destructive hotfixes into cloud LLMs. **PROMISE Hybrid Lite** enforces a strict client-side privacy wall before any byte touches the cloud, while preserving human control over high-risk changes:

```text
Local File (FS API / Upload) · GitHub URL (blob → raw) · Presets / Roll Dice
                                    │
                                    ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Step 1 · Jinyan (On-Device Privacy & Risk Guard)                         │
│  • Firebase AI Logic ONLY_ON_DEVICE (Gemini Nano) + Zero-Network Rules   │
│  • Masks sk-*, AIza*, AKIA*, PEM keys, Bearer tokens, passwords & paths  │
│  • Displays red-strikethrough → green [REDACTED_*] diff pills locally    │
│  • Classifies risk tier: R0 / R1 / R2 (0 bytes leave the browser)        │
└──────────────────┬───────────────────────────────────────┬───────────────┘
                   │ R0 (REVIEW mode)                      │ R1 / R2 or PLAN / POLISH / INSTRUCT
                   ▼                                       ▼ (Sanitized Payload ONLY)
       Direct On-Device Reply                ┌───────────────────────────────────────────┐
       (PREFER_ON_DEVICE / ONLY_ON_DEVICE)   │ Step 2 · Xingluo (In-Cloud Specialist)    │
       0 Cloud Requests · $0 Cost            │  • Firebase AI Logic ONLY_IN_CLOUD        │
                                             │  • Powered by Gemini 3.5 Flash Lite       │
                                             │  • Deep review, executable patches,       │
                                             │    4-Mode tasks & iterative Rework Loop   │
                                             └─────────────────────┬─────────────────────┘
                                                                   │
                                    ┌──────────────────────────────┴──────────────────────────────┐
                                    ▼ If REVIEW + R2                                              ▼ Cloud Text Output
┌────────────────────────────────────────────────────────┐       ┌──────────────────────────────────────────────────────┐
│ Step 3 · Fail-Closed R2 Per-Item Approval & Live Patch │       │ Rework Loop & Copy / Export                          │
│  • Deliberately NO "Approve All" button                │       │  • Feedback auto-redacted locally before upload      │
│  • Approve rewrites Live Patched Code in-place         │       │  • [REDACTED_*] placeholders preserved verbatim      │
│  • Save to Disk (FS API) / Download / Audit JSON       │       │  • Non-REVIEW modes disable disk write-back          │
│  • Global E-STOP (HALTED) locks all disk & exports     │       │  • Zero-secret Audit Trail (metadata & lengths only) │
└────────────────────────────────────────────────────────┘       └──────────────────────────────────────────────────────┘
```

---

## Core Features

1. **Hybrid Inference via Official Firebase AI Logic (`firebase/ai`)**
   - Uses `getAI(app, { backend: new GoogleAIBackend() })` with explicit `InferenceMode.ONLY_ON_DEVICE`, `InferenceMode.PREFER_ON_DEVICE`, and `InferenceMode.ONLY_IN_CLOUD` (`gemini-3.5-flash-lite` / **Gemini 3.5 Flash Lite**).
   - Live single-line `TelemetryBar` displays real `inferenceSource` (`ON_DEVICE` / `IN_CLOUD` / `LOCAL_RULE`), risk tier, redaction count, latency (ms), online/offline status, and Chrome Gemini Nano readiness.
2. **R0 / R1 / R2 Risk Tiering & Fail-Closed R2 Approval Gate**
   - **R0**: Safe queries answered strictly on-device with zero cloud calls.
   - **R1**: Secrets redacted locally first; only `[REDACTED_*]` payloads reach **Gemini 3.5 Flash Lite**.
   - **R2**: Destructive SQL (`DROP TABLE`, `TRUNCATE`), auth bypasses (`isAdmin || true`), or permissive writes (`chmod 777`) lock the workbench into `AWAITING_R2_APPROVAL` and render per-item diff proposals (no "Approve All" button). Even offline, the local fail-closed gate still blocks execution.
3. **Real External I/O, Live Patched Code & E-Stop Hard Lock**
   - Open local files via Chrome's **File System Access API** (`window.showOpenFilePicker`, with `<input type="file">` fallback) or fetch source files directly from **GitHub URLs** (`blob` → `raw`).
   - Approving an R2 proposal rewrites `Live Patched Code` in-place; users can save back to disk (`fileHandle.createWritable()`), download patched/sanitized code, or export the Audit Trail JSON.
   - **One-Click E-Stop (`HALTED`)** aborts in-flight requests via `AbortController`, discards late async responses, freezes pending R2 items, and immediately disables all disk write-back and export buttons.
4. **4-Mode Command Console & Iterative Rework Loop**
   - Switch between **REVIEW**, **PLAN** (numbered steps + copy-ready dispatch prompts), **POLISH** (refinement preserving all `[REDACTED_*]` placeholders), and **INSTRUCT** (custom transformation with locally redacted instructions).
   - Non-REVIEW modes strictly disable local disk write-back (copy/export only) and never auto-restore redacted placeholders.
   - **Rework Loop**: Refine cloud text outputs iteratively with locally redacted feedback (`REWORK #n`), guarded against abort/HALTED race conditions.
5. **Zero-Secret Audit Trail & EN-First Bilingual UI**
   - Collapsible `localStorage`-persisted Audit Trail records only modes, risk tiers, and character lengths—never raw secrets or source text.
   - Defaults to **English (`EN`)** with instant **`EN / 中文 / Auto`** switching (`localStorage.getItem('promise_lang')`) synced across UI and model prompts, plus a 5-second skippable/replayable twin-star intro splash (`/intro-splash.mp4`).

---

## Local Development, Testing & Deployment

### Prerequisites
- **Node.js** 20+
- **Desktop Google Chrome 139+** (optional for on-device Gemini Nano; zero-network local rule engine acts as automatic privacy-preserving fallback)
- A **Firebase project** with **AI Logic (Gemini Developer API)** enabled

### 1. Install dependencies
```bash
npm install
```

### 2. Configure `.env.local`
Copy `.env.example` to `.env.local` (`.env.local` is ignored by `.gitignore` and never committed):

```bash
cp .env.example .env.local
```

Fill in your Firebase Web App credentials in `.env.local`:

```env
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project_id.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_firebase_app_id

VITE_CLOUD_MODEL=gemini-3.5-flash-lite

# Optional: set to true once Firebase App Check (reCAPTCHA Enterprise) is configured
VITE_ENABLE_APP_CHECK=false
VITE_RECAPTCHA_SITE_KEY=your_recaptcha_enterprise_site_key
```

### 3. Run locally
```bash
npm run dev
```

### 4. Type-check, build & run smoke tests
```bash
npx tsc --noEmit
npm run build
npx tsx tests/smoke.ts
```

### 5. Deploy to Firebase Hosting
```bash
npx firebase-tools deploy --only hosting --project=promise-hybrid-lite
```

---

## License

Copyright 2026 `oTATo666`. Licensed under the [Apache License, Version 2.0](./LICENSE).
