---
name: incremental-commits
description: Use when asked to split uncommitted work into a sequence of reviewable commits or plan that split.
---

1. Inspect staged, unstaged, and untracked changes. Preserve unrelated work and
   its staging. Ask if the scope is unclear.
2. Group by behavior in dependency order. Keep tests and docs with the change
   they explain. Keep one commit if splitting would leave a broken intermediate state.
3. For a plan, list proposed subjects and what each commit delivers, then stop.
4. When asked to commit, stage only relevant hunks. Check the entire staged
   diff before each commit. Stop if unrelated staged work would be included.
   Verify each step where practical and state what you couldn't verify.
5. Follow repository conventions and signing rules. Explain why in plain language.
   Cite only relevant benchmarks already run. Report hashes and remaining changes.
   Never rewrite history or push as part of this skill.
