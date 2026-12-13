---
name: Payment inference policy
description: User-approved inference policy for live deals, superseding the earlier no-inference behavior.
---
Live deals may infer balance from total and advance, total from advance and balance, and payments from a stated percentage. A single-price deal may use one completion milestone, with no zero-value advance card.

Exception for corrupted recognition: recover small fragmented totals such as ₹11 with ₹6,000 advance and ₹11,000 balance. Do not treat an overpayment alone as evidence of corruption. A ₹4,000 advance on a ₹3,000 quote must fail. Step 02 corrections must recalculate only auto-derived balances, not explicit amounts.

**Why:** The user requested usable real-world spoken deals without requiring every price component to be repeated, while preserving genuine explicit mismatches. They later allowed recovery of a native-script total incorrectly reduced to ₹11 despite ₹6,000 advance and ₹11,000 balance.

**How to apply:** Preserve explicit payments and flag their mismatches, with only the corrupted-total exception above. Later same-role corrections may replace earlier values. Clarifications must not erase the prior contractor, scope, or price information. Regression expectations that required all missing milestones to remain absent were intentionally superseded.
