---
name: herdr
description: 'Inspect or control Herdr native desktop or the Herdr TUI. Use when the user explicitly mentions Herdr or asks to work with its spaces, workspaces, tabs, panes, terminals, or agents. Do not use just because a task could benefit from a background terminal or delegation.'
---

# Herdr

Choose the interface that hosts the current session. Check only the Herdr
identity variables (`HERDR_ENV` and `HC_TERMINAL_ID`).

- **TUI:** If `HERDR_ENV=1`, load [the TUI reference](references/tui.md) and
  use `herdr`. A TUI pane can inherit `HC_TERMINAL_ID` if the TUI itself runs
  inside a core terminal.
- **Native desktop:** If `HC_TERMINAL_ID` is set and the TUI marker is absent,
  run `hc --skill` and follow the installed guide. Use `hc` for terminals and
  programs. For window layout, spaces, tabs, or panes, also run
  `herdr-app --skill`. Match the terminal address against `herdr-app ls` when
  you need its native pane or space ID. A core terminal can also be headless.
  For a native app configuration task, read the app's generated `AGENTS.md`
  and its sibling `AGENTS.local.md`, if present.

If neither identity is available, do not assume the session is inside Herdr.
For an explicitly requested read-only TUI workspace lookup from an external
client, use the `herdr-workspace-context` skill. Never spoof Herdr identity.
