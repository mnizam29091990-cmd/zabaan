# Zabaan · మాట · ज़बान

**Voice-first bilingual micro-contracts for India's informal workforce: speak a job deal in Telugu or Hinglish, and Zabaan audits it, locks it with a SHA-256 proof, and tracks UPI milestone payments, all on-device.**

Built for the **Scaler × Wispr Flow "India Runs on Voice"** hackathon.

**Live demo:** https://zabaanapp.replit.app/

---

## Docker Quickstart: one command

```sh
git clone https://github.com/mnizam29091990-cmd/zabaan.git && cd zabaan && docker compose up --build
```

Then open **http://localhost:3000**.

- **Zero API keys.** No LLM or payment gateway keys; voice uses the browser's speech provider.
- **Zero `.env` setup.** No environment variables are required.
- **Zero login, zero backend, zero database.** Everything runs in the browser; deals are stored in `localStorage`.

Works on Linux, Windows and macOS (Intel and Apple Silicon) with Docker Desktop or Docker Engine + Compose v2.

> Live microphone input uses the browser's built-in Web Speech API. Use **Chrome or Edge** on `localhost` (or HTTPS). Microphone access is blocked on plain `http://` LAN IPs. The 1-tap demos work everywhere.

---

## 30-second judge walkthrough

1. **Speak or tap.** On the home screen, tap anywhere on a full-width **Job-Site Demo** card (e.g. *Vijayawada painting*). A one-second transcript/waveform preview opens the audit without waiting for speech playback. **More demos** cycles between Vijayawada/Guntur and Hyderabad/Warangal. You can also press the mic and say a deal in Telugu-English or Hinglish (e.g. *"Ramesh garu, 2BHK painting, total 22,000, advance 5,000"*).
2. **Watch the audit catch the loophole.** The deterministic rules engine flags what's missing, such as who supplies materials or milestones that don't add up to the total. It reads the gap back to you in your language. **Lock stays disabled.**
3. **Fix it with your voice.** Tap **Play 5-Sec Voice Fix**, or say the missing term. The audit turns **3/3 passed**.
4. **Lock and prove it.** Tap **Both Parties Confirm**. On the Zabaan card:
   - The lock time is shown in readable IST.
   - Press **Verify Hash** to recompute SHA-256 on-device via `crypto.subtle` and see `✓ Cryptographically verified on-device (0 bytes altered)`.
   - Open **Copy Hash & Verify** (the hash chip) or **Zero-Key Engine Inspector**, then **Simulate ₹1,000 Tamper**. The red mismatch warning compares two real SHA-256 digests; **Restore Original** returns to the verified state without changing the saved record.
   - Press **Pay ₹… via UPI** on a milestone to get a **live UPI QR code**. Edit the UPI ID to your own, and the QR updates instantly. You can **Copy UPI ID**, **Open UPI App** on mobile, or **Mark Milestone Paid**.
   - Press **Share on WhatsApp** for the bilingual receipt with timestamp and hash.
   - **Download Receipt Card (PNG)** exports a 1080×1350 bilingual image, rendered locally with native Canvas.
   - Use the top-bar **Saved (N)** pill to reopen deals after a refresh, see paid/pending milestones, or delete a saved copy with confirmation.

---

## What's under the hood

```text
+---------------------------+
| Voice Capture             |
| Web Speech + Web Audio    |
+-------------+-------------+
              |
              v
+---------------------------+
| Deterministic Bilingual   |
| Parser                    |
+-------------+-------------+
              |
              v
+---------------------------+
| 3-Point Loophole Engine   |
| Money / Materials / Date  |
+-------------+-------------+
              |
              v
+---------------------------+
| Web Crypto SHA-256        |
| Immutable payload + time  |
+-------------+-------------+
              |
              v
+------------------------------------+
| Milestone UPI QR                   |
| + WhatsApp / Canvas PNG Receipt    |
+------------------------------------+
```

| Piece | How |
| --- | --- |
| Voice capture | Browser Web Speech API (`te-IN` / `hi-IN`), with a text fallback |
| Live waveform | Web Audio `AudioContext` + `AnalyserNode`; CSS fallback if mic access is unavailable. All visualizer tracks are released on Stop |
| Deal parsing + audit | Deterministic TypeScript rules engine with no LLM: same words always give the same result |
| Proof | Canonical payload (raw ISO timestamp included) → SHA-256 via Web Crypto |
| Payments | Standard `upi://pay` deep links + client-side QR (`qrcode.react`). Payment status is self-reported, not bank-verified |
| Storage | `localStorage` only |
| Stack | React 19, Vite, TanStack Router, Tailwind CSS, Vitest |

## How Wispr Flow Powered the Build

Wispr Flow was the creator's **voice-first dictation workflow during development**, not a runtime API or SDK dependency. Architecture specifications, prompt iterations, natural Tenglish/Hinglish job-site phrasing (such as “lopala”, “ayyaka”, “maadhi”, “garidhi” and comma-led contractor names), and real-world test scenarios were dictated directly into the IDE and Replit. This helped test and refine the deterministic parser and loophole checks at speaking speed. Judges need no Wispr Flow account or key to run Zabaan.

## Verification

**382 passing tests**, covering shared compact dialogs, demo switching and timer-driven previews, native Telugu/Hindi normalization, currency parsing and exclusions, milestone inference and explicit mismatches, voice-fix merging, inline audit edits, TTS fallback, mic lifecycle, tamper detection, saved-deal persistence/deletion, receipts, and UPI behavior.

From the repository root:

```sh
pnpm install
pnpm test
pnpm run typecheck
PORT=3000 BASE_PATH=/ pnpm run build
```

The root build checks all workspace packages. The port/base-path values above are defaults for the separate design-preview workspace; they are not API keys or `.env` setup. To build only Zabaan, with no environment configuration:

```sh
cd artifacts/zabaan
pnpm test
pnpm run build
```

## Development without Docker

Requires Node.js 22+ and pnpm 10 (`corepack enable`).

```sh
pnpm install
pnpm --filter @workspace/zabaan run dev       # dev server on http://localhost:3000
pnpm --filter @workspace/zabaan test          # unit + flow tests
pnpm --filter @workspace/zabaan run build     # production build → artifacts/zabaan/dist/public
node artifacts/zabaan/server/serve.mjs        # serve the build on http://localhost:3000
```

The app lives in `artifacts/zabaan` inside a pnpm workspace.
