---
name: handoff
description: Compact the current conversation into a handoff document for another agent to pick up.
argument-hint: 'What will the next session be used for?'
---

Write a handoff document summarising the current conversation so a fresh agent can continue the work. Save to ./.plans/ in the current workspace which is an untracked directory.

Lead with the next task, what counts as done, and how to verify it. Give a trusted
agent the real constraints and leave implementation choices open. Include a "suggested skills" section.

Do not duplicate content already captured in other artifacts (PRDs, plans, ADRs, issues, commits, diffs). Reference them by path or URL instead.

If the user passed arguments, treat them as a description of what the next session will focus on and tailor the doc accordingly.
