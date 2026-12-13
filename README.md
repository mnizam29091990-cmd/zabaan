# Zabaan · మాట · ज़बान

**Voice-first bilingual micro-contracts for India's informal workforce: speak a messy deal in Telugu, Tenglish, Hindi, or Hinglish—Zabaan audits loopholes aloud, locks a tamper-evident SHA-256 receipt, and generates milestone UPI QR codes.**

Built for the **Scaler × Wispr Flow "India Runs on Voice"** Finale.

- **Live Demo:** https://zabaanlive.replit.app
- **Fallback Mirror:** https://zabaanvoice.replit.app

---

## What We Built Ourselves (Beyond APIs)

Zabaan uses a **neuro-symbolic architecture**—AI handles messy regional speech and intent, while deterministic TypeScript handles every rupee, date, and cryptographic proof. **The LLM never computes money.**

| Custom Component | What It Does |
| --- | --- |
| **Neuro-Symbolic Orchestrator** | Pairs Sarvam AI semantic extraction (`<₹0.01`/deal) with a strict schema validator and automatic circuit breaker |
| **Deterministic 3-Point Audit Harness** | Catches missing materials, conflicting milestone math, and ambiguous IST deadlines aloud; auto-rebalances Step 02 edits and blocks locking until 3/3 checks pass |
| **Zero-API `stage0-fallback` Engine** | Full offline deterministic parser + IST calendar resolver + browser Web Speech fallback—parses, audits, and seals deals at `₹0` API cost when 3G or cloud APIs fail |
| **`Engine Proof` Live Telemetry Drawer** | Exposes active provider, latency, cost, canonical hash preimage, and a live **Simulate Offline (Zero-API Mode)** toggle for live verification |
| **On-Device Web Crypto SHA-256 Seal** | Canonical deal payload + raw ISO timestamp hashed client-side via `crypto.subtle`, with a live **₹1,000 Tamper Simulator** |
| **Free / Pro Receipt & UPI Exporter** | Native Canvas 1080×1350 bilingual WhatsApp PNG, PDF export, live editable `upi://pay` milestone QR, and Free (trade-sponsored) / Pro toggle with **unchanged SHA-256 hash** |

---

## 30-Second Judge Walkthrough

1. **Speak or tap a deal.** Tap any **Job-Site Demo** card or press the mic and speak in Telugu, Tenglish, Hindi, Hinglish, or English (e.g., *"2BHK painting, total 22,000, advance 5,000, Sunday"*).
2. **Hear the deterministic audit catch the loophole.** Zabaan flags missing materials ownership or math drift aloud in the deal's language and keeps **Lock** disabled until resolved.
3. **Fix & rebalance live.** Speak the missing detail or edit a milestone in Step 02 (e.g., *"Make advance 6,000"*)—watch the deterministic harness rebalance milestones cleanly and pass **3/3 checks**.
4. **Lock, verify, and prove non-wrapper depth.**
   - Tap **Verify Hash** (`crypto.subtle` recomputes SHA-256 on-device) and run **Simulate ₹1,000 Tamper** to trigger the cryptographic mismatch alert.
   - Toggle **Free (trade-sponsored) / Pro** on the locked card and confirm the **SHA-256 hash stays identical**.
   - Open **`Engine Proof`** → inspect live telemetry → flip **Simulate Offline Mode ON** → parse, audit, and seal a deal with **zero API calls**.
   - Generate a live **Milestone UPI QR**, **Share on WhatsApp**, or **Download Receipt Card (PNG)**.

---

## Architecture

```text
+--------------------------------------------------+
| Voice Capture (Indic Voice + Wispr-Ready)        |
| Sarvam AI + Zero-Key Web Speech Fallback         |
+------------------------+-------------------------+
                         |
                         v
+--------------------------------------------------+
| Neuro-Symbolic Semantic Extract                  |
| Sarvam 105B  ──(offline/failover)──>  Stage 0    |
+------------------------+-------------------------+
                         |
                         v
+--------------------------------------------------+
| Deterministic 3-Point Audit Harness              |
| Milestone Math · Materials Ownership · IST Dates |
+------------------------+-------------------------+
                         |
                         v
+--------------------------------------------------+
| On-Device Web Crypto SHA-256 Seal                |
| Canonical Payload + Timestamp + Tamper Verify    |
+------------------------+-------------------------+
                         |
                         v
+--------------------------------------------------+
| Milestone UPI QR · WhatsApp PNG / PDF Receipt    |
+--------------------------------------------------+
```

| Layer | Implementation |
| --- | --- |
| Voice & ASR | Sarvam AI (`te-IN` / `hi-IN` / `en-IN`), Wispr Flow dictation-ready input, browser Web Speech fallback |
| Live Waveform | Web Audio `AudioContext` + `AnalyserNode` with CSS fallback and automatic track release |
| Parsing & Audit | Hybrid Sarvam semantic extract + deterministic TypeScript rules engine & `stage0-fallback` |
| Cryptographic Proof | Canonical JSON payload + ISO timestamp → on-device SHA-256 (`crypto.subtle`) |
| Payments & Sharing | Standard `upi://pay` deep links + live QR (`qrcode.react`), WhatsApp share, Canvas PNG/PDF export |
| Persistence | Client-side `localStorage` (`Saved (N)` history with milestone status tracking) |
| Stack | React 19, TypeScript, Vite, TanStack Router, Tailwind CSS, Vitest |

---

## How Wispr Flow Powered the Build

Wispr Flow powered the creator's **voice-first dictation workflow during development** and remains natively supported for fast multi-accent dictation into Zabaan's parser. Architecture specs, prompt iterations, authentic Tenglish/Hinglish job-site phrasing (*"lopala"*, *"ayyaka"*, *"maadhi"*, *"garidhi"*), and off-script trade test cases were dictated at speaking speed directly into the IDE and Replit. Judges need **no Wispr Flow account or API key** to run Zabaan.

---

## Quickstart (Zero-Key Offline Boot Supported)

Zabaan boots cleanly with **zero API keys and zero `.env` setup**—if `SARVAM_API_KEY` is omitted, it automatically runs on browser Web Speech + the local `stage0-fallback` deterministic engine. Set `SARVAM_API_KEY` in your environment to enable cloud Sarvam Indic ASR/extraction.

### Option 1: Docker (One Command)

```sh
git clone [https://github.com/mnizam29091990-cmd/zabaan.git](https://github.com/mnizam29091990-cmd/zabaan.git) && cd zabaan && docker compose up --build
```

Open **http://localhost:3000** (use Chrome or Edge on `localhost` or HTTPS for live microphone access).

### Option 2: Local Development (Node.js 22+ & pnpm 10)

```sh
pnpm install
pnpm --filter @workspace/zabaan run dev       # dev server on http://localhost:3000
pnpm --filter @workspace/zabaan test          # full automated test suite
pnpm --filter @workspace/zabaan run build     # production build → artifacts/zabaan/dist/public
node artifacts/zabaan/server/serve.mjs        # serve production build on http://localhost:3000
```

---

## Verification

**468+ passing automated tests** covering open-trade parsing, bare-fare & single-payment deals, Step 02 milestone rebalancing, Telugu/Tenglish/Hindi/Hinglish normalization, voice-fix merging, lock-refusal guardrails, offline `stage0-fallback` parity, Free/Pro hash invariance, tamper detection, saved-deal persistence, UPI QR updates, and receipt export.

```sh
pnpm install
pnpm test
pnpm run typecheck
PORT=3000 BASE_PATH=/ pnpm run build
```
