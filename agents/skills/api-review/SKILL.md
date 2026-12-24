---
name: api-review
description: Use when asked to review API design, naming, or inline developer documentation across a diff.
---

Read changed interfaces alongside real callers and neighboring APIs.

- Try the common call first. Flag confusing arguments, surprising defaults,
  ambiguous return values, and breaks to existing callers.
- Check names against language idioms and local conventions.
- Check that inline docs explain what callers need to know, especially errors,
  side effects, and constraints. Skip comments that repeat the signature.

Show the affected call and a simpler alternative for each issue. Edit only
when requested. Flag breaking changes before applying them.
