---
name: Payment inference policy
description: User-approved inference policy for live deals, superseding the earlier no-inference behavior.
---
Live deals may infer balance from total and advance, total from advance and balance, and payments from a stated percentage. A single-price deal may use one completion milestone, with no zero-value advance card.

**Why:** The user requested usable real-world spoken deals instead of requiring every price component to be repeated. They explicitly prohibited auto-correcting a mismatch when all amounts were spoken.

**How to apply:** Preserve explicit payments and flag their mismatches. Later same-role corrections may replace earlier values. Clarifications must not erase the prior contractor, scope, or price information. Regression expectations that required all missing milestones to remain absent were intentionally superseded.
