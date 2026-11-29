---
name: Payment inference policy
description: User-approved inference policy for live deals, superseding the earlier no-inference behavior.
---
Live deals may infer balance from total and advance, total from advance and balance, and payments from a stated percentage. A single-price deal may use one completion milestone, with no zero-value advance card.

Exception for corrupted recognition: when valid large advance and balance amounts are present but a captured total is smaller than either milestone, the user permits discarding that total and inferring their sum. A genuinely spoken conflicting total at least as large as the larger milestone must still remain visible as a mismatch.

**Why:** The user requested usable real-world spoken deals without requiring every price component to be repeated, while preserving genuine explicit mismatches. They later allowed recovery of a native-script total incorrectly reduced to ₹11 despite ₹6,000 advance and ₹11,000 balance.

**How to apply:** Preserve explicit payments and flag their mismatches, with only the corrupted-total exception above. Later same-role corrections may replace earlier values. Clarifications must not erase the prior contractor, scope, or price information. Regression expectations that required all missing milestones to remain absent were intentionally superseded.
