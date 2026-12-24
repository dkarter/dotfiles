---
name: reproduce
description: Use when asked to reproduce a reported bug, verify a failure, or reduce it to a minimal example.
---

1. Separate the reported symptom from the proposed cause. Check the expected
   behavior against docs, tests, or a known working version.
2. Start from the unchanged code. Inspect any supplied commands before use.
   Recreate the failure with disposable data in an isolated environment.
3. Remove one input or step at a time. Rerun the smallest case and a nearby
   passing case. For intermittent failures, report how many attempts failed out of the total.
4. Give the revision, relevant environment, exact steps, and expected vs.
   observed results. If you can't reproduce it, say what you tried and what's missing.

If you fix the bug, rerun the same case and report the result.
