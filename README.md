# PROMISE Hybrid Lite

> **#BuildHybridAI 2026 (Firebase AI Logic Hackathon)**  
> A privacy-first, human-in-the-loop hybrid AI code-safety workbench powered by **Firebase AI Logic** (`firebase/ai`), combining **On-Device Gemini Nano** with **Cloud Gemini** and a fail-closed **R2 Approval Gate + One-Click Emergency Stop**.

---

## Why Hybrid AI?

Developers hesitate to paste real code into cloud LLMs because snippets routinely contain API keys, passwords, Bearer tokens, and internal paths—yet purely local models lack the reasoning depth needed for complex security reviews.

**PROMISE Hybrid Lite** solves this with a strict two-agent hybrid architecture:

```text
User Input / Code Snippet
        │
        ▼
┌──────────────────────────────────────────────────────────┐
│ Step 1 · Jinyan (On-Device Guard · Chrome Gemini Nano)   │
│  • InferenceMode.ONLY_ON_DEVICE + Local Rule Engine      │
│  • Redacts API keys, PEM blocks, passwords & paths       │
│  • Classifies risk tier: R0 / R1 / R2                    │
│  • Zero network traffic — raw secrets never leave device │
└─────────────┬──────────────────────────────┬─────────────┘
              │ R0 (Safe Q&A)                │ R1 / R2 (Sanitized Payload ONLY)
              ▼                              ▼
   Direct Local Reply          ┌──────────────────────────────────────────┐
   (PREFER_ON_DEVICE /         │ Step 2 · Xingluo (Cloud Reviewer)        │
    ONLY_ON_DEVICE)            │  • InferenceMode.ONLY_IN_CLOUD           │
   Zero Cloud Cost             │  • Deep code review & concrete diffs     │
                               └────────────────────┬─────────────────────┘
                                                    │ If R2 (High-Risk)
                                                    ▼
                               ┌──────────────────────────────────────────┐
                               │ Step 3 · Fail-Closed R2 Approval Gate    │
                               │  • Per-item Approve / Reject ONLY        │
                               │  • Deliberately NO "Approve All" button  │
                               │  • Global One-Click E-Stop (HALTED lock) │
                               └──────────────────────────────────────────┘
```

---

## Key Architecture Highlights

1. **Real Firebase AI Logic Hybrid Routing (`firebase >= 12.5.0`)**
   - Uses `getAI(app, { backend: new GoogleAIBackend() })` and `getGenerativeModel` with explicit `InferenceMode.ONLY_ON_DEVICE`, `InferenceMode.PREFER_ON_DEVICE`, and `InferenceMode.ONLY_IN_CLOUD`.
   - Reads and displays live `inferenceSource` (`ON_DEVICE` vs `IN_CLOUD`), latency (ms), data boundary status, and Chrome Gemini Nano readiness in `TelemetryBar`.
2. **Strict Local Privacy Boundary (Jinyan / On-Device)**
   - Deterministic regex + `ONLY_ON_DEVICE` local guard guarantees raw secrets (`sk-*`, `AIza*`, `AKIA*`, PEM private keys, Bearer tokens, credentials, and sensitive local paths) are masked before anything can touch the network.
3. **Cloud Deep Review on Sanitized Payloads Only (Xingluo / Cloud)**
   - Complex code reviews (R1) and high-risk hotfix audits (R2) route only `[REDACTED_*]` payloads to Cloud Gemini (`gemini-2.5-flash` by default).
   - The exact outgoing sanitized payload is inspectable directly in the UI alongside DevTools Network.
4. **Fail-Closed R2 Human Approval Card & Global E-Stop**
   - High-risk operations (`DROP TABLE`, `TRUNCATE`, auth bypasses like `isAdmin || true`, `.env` overwrites) trigger an `R2ApprovalCard` displaying concrete Before/After diffs.
   - **No "Approve All" button by design** — every risky change requires an explicit individual decision.
   - **Fail-Closed Safety**: Even if cloud connectivity is unavailable during an R2 event, the local safety gate still blocks execution and surfaces the R2 approval card.
   - **One-Click Emergency Stop (`E-STOP`)**: Immediately triggers `AbortController.abort()`, locks the workbench into `HALTED`, transitions pending R2 items to `HALTED`, and writes a timestamped audit entry.

---

## Built-In Demo Cases

| Preset | Risk Tier | Expected Route | What to Verify |
| --- | --- | --- | --- |
| **Case 1** | `R0` | `ON_DEVICE` (Jinyan) | Local answer in TelemetryBar (`ON_DEVICE`), **0 cloud network requests** in DevTools. |
| **Case 2** | `R1` | Step 1 `ON_DEVICE` → Step 2 `IN_CLOUD` | Local secret masking chips appear first; only `[REDACTED_*]` code is sent to Cloud Gemini. |
| **Case 3** | `R2` | Step 1 `ON_DEVICE` → Step 2 `IN_CLOUD` → R2 Gate | Triggers R2 Approval Card (individual Approve/Reject only); clicking `E-STOP` locks state to `HALTED`. |

---

## Prerequisites

- **Node.js** 20+ (tested on Node.js LTS v26)
- **Desktop Google Chrome 139+** for on-device Gemini Nano inference:
  1. Open `chrome://flags` and enable `#optimization-guide-on-device-model` (`Enabled BypassPerfRequirement`) and `#prompt-api-for-gemini-nano`, then relaunch Chrome.
  2. Open `chrome://on-device-internals` to verify Gemini Nano is `Ready`.
- A **Firebase project** with **AI Logic (Gemini Developer API)** enabled in the [Firebase Console](https://console.firebase.google.com/).

---

## Quick Start (Local Development)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure Firebase environment variables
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

# Cloud fallback / Xingluo review model
VITE_CLOUD_MODEL=gemini-2.5-flash
```

### 3. Run the development server
```bash
npm run dev
```
Open `http://localhost:5173/` in Chrome 139+.

### 4. Type-check and build for production
```bash
npx tsc --noEmit
npm run build
```

---

## Project Structure

```text
promise-hybrid-lite/
├── .env.example
├── index.html
├── package.json
├── vite.config.ts
└── src/
    ├── types.ts                         # Risk tiers, telemetry, R2 proposal & audit types
    ├── ai/
    │   ├── firebase.ts                  # Firebase App + GoogleAIBackend initialization
    │   ├── sanitizer.ts                 # Local deterministic redaction, R0/R1/R2 classifier & diff parser
    │   └── hybridRouter.ts              # Jinyan (ON_DEVICE/PREFER_ON_DEVICE) & Xingluo (ONLY_IN_CLOUD)
    ├── presets/
    │   └── demoCases.ts                 # 3 one-click demo scenarios (R0, R1, R2)
    ├── components/
    │   ├── TelemetryBar.tsx             # Live inferenceSource, latency, boundary & Nano status
    │   ├── R2ApprovalCard.tsx           # Per-item diff approval gate (no "Approve All")
    │   └── EmergencyStopButton.tsx      # Global E-Stop (HALTED lock & manual reset)
    ├── App.tsx                          # Hybrid pipeline workbench & audit log
    └── index.css                        # High-contrast dark UI theme
```

---

## License

Built for **#BuildHybridAI 2026 (Firebase AI Logic Hackathon)**. MIT License.
