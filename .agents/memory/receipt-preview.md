---
name: Receipt preview boundaries
description: Trade provenance and cryptographic constraints for partner offers.
---
Only target partner offers using explicit structured trade information. Never infer from the transcript or scope. Use general for local fallback without an explicit category.

**Why:** The user requires that ambiguous phrases such as “auto-pay for cabinet repair” cannot select transport, even if a local parser infers it. The user also requires byte-identical SHA-256 seals across tiers.

**How to apply:** Treat tier and sponsor as presentation only, outside the canonical payload. Keep the preview in memory, defaulting to Free.
