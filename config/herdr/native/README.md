# Native Herdr shortcuts

Mise installs the mods and the `terminals-focus` layout under
`~/.config/herdr-app/`. It merges `keys.json` into the native app's keymap,
preserving keys not listed here. Select `terminals-focus` in the native app
for the cyan active-pane border.

Nothing is installed into the TUI's config or plugins. Neovim prefers the
TUI navigator when both the TUI and native terminal environments are present.

### Glass sidebar

Project badges show initials in the sidebar and the workspace switcher.
Worktrees sit underneath their project in the sidebar, with the
expand/collapse chevron at the right of the project row.

Edit [`project-icons.json`](mods/dotfiles-glass/project-icons.json) to give a
project a one- or two-character `label` (or an emoji), an `icon`, or a
`#rrggbb` `color` for the tile. Keys match the main Git checkout folder name,
ignoring case. For spaces outside Git, use the space name.

For a logo, save a transparent PNG or SVG in
[`project-icons/`](mods/dotfiles-glass/project-icons/) and set `icon` to its
filename. It replaces the initials and keeps the colored tile:

```json
{
  "whittle": { "icon": "whittle-snail.png", "color": "#1f3b2e" }
}
```

The open sidebar reloads the JSON when it changes. Commit the JSON and any
new icons to carry your choices to other machines with the dotfiles.

### Shortcuts

- Copy mode: move with `hjkl`, arrows, `w`/`b`/`e`, `W`/`B`/`E`, `g`/`G`,
  or `0`/`$`. Scroll half a page with `Ctrl+U`/`Ctrl+D` and a full page with
  Page Up/Down or `Ctrl+B`/`Ctrl+F`.
  Select with `v`, Space, or `V` (line). Copy with `y` or Enter, or leave
  without copying with Esc or `q`.
- Navigation: when a Vim editor is in the foreground, the shortcut goes to
  the editor. This repo's Neovim config moves to the next native pane when
  there is no split in that direction. Neovim uses the app's local socket
  to check focus and move to the next pane.
- Resize: moves the nearest weighted divider in the requested direction.
  This resizes native splits, even when Neovim is focused.
- `Cmd+Shift+O`: toggle the blurred background at 90% terminal opacity.
  On first use, Herdr makes a personal copy of the main layout for this setting.
  This layout gives the terminal and window chrome a shared background and
  keeps tab shapes visible without hovering.
- `Cmd+Shift+.`: open Vellum in the focused terminal's working directory.
  Enter inserts the selected `@path` at the cursor without submitting it.
- `Ctrl+Z`, then `Shift+I`: open a Vellum pane picker for the current tab.
  Enter inserts a command to read the selected pane's recent output at the
  cursor without submitting it.
- `Ctrl+Z`, then `U`: open the focused checkout's pull request, or its GitHub repository.
- `Cmd+U`: search web links visible in the current tab's terminal panes. Enter opens the selected link.
  Domains without a scheme open over HTTPS.
- `Cmd+O` or **Open dev directory**: fuzzy-find a folder in `~/dev`, `~/dev/forks`,
  or `~/dev/learning`. Enter opens it in a space or focuses its existing space.
- `Cmd+Shift+F`: find existing file paths visible in this tab. Enter opens the file in Neovim,
  including any line or range shown. `Ctrl+A` offers open, copy, and paste actions.
- `Cmd+Ctrl+S`: show or hide the sidebar, like `Cmd+B`.
- Click a PR number in Spaces to see its title and state, copy its link, or
  open it on GitHub.
- Agent icons in a space show live status. Click an icon to go to that agent.
- `Cmd+Shift+K` or **Toggle Agent Board** opens a separate view of agent
  activity and your open and draft PR counts. It shows opened and landed PRs
  today, yesterday, and last calendar week, plus a labeled seven-day chart
  and 28-day sparklines. Separate opened and merged averages count Monday
  through Thursday over the last 28 days. Press `s` to hide or show the
  cards. Click a card or press `1`–`9` to open its matching GitHub search.
  Use `h` / `l` for lanes, `j` / `k` for cards, `o` to open the agent,
  `p` for its PR, and `t` for its HWT ticket. Lanes show recently active
  agents first. The PR badge counts matching PRs from the same head branch
  and repository; `p` opens the highest-priority match (queued, then open).
  `Esc` returns to terminals.
  Use `f` to choose GitHub owners: `Space` marks a row, `a` adds an owner
  by name, and `Enter` applies and saves the selection. The board shows the
  last successful counts for that selection while refreshing.
- `Cmd+[` / `Cmd+]` select the previous or next workspace.
  `Cmd+Shift+N` opens a new space.
- `Cmd+L` toggles between the two most recently focused workspaces in Glass,
  `terminals-focus`, and the Agent Board. To refresh an existing Glass layout
  after installing this shortcut, toggle `Cmd+Shift+O` twice.
- `Ctrl+Z`, then `R` or **Rename space** in the command palette opens the
  rename dialog for the current space. `Shift+F2` also opens it.
- Use the chevron to fold a space's worktree branches. In the command palette,
  **Focus current space tree** toggles between the current tree and all spaces.
  **Collapse other space trees** (`Cmd+Alt+B`) leaves only the current tree expanded.
- `Cmd+P` or `Cmd+J` opens the workspace switcher, `Cmd+Alt+P` the agent switcher,
  and `Cmd+Shift+P` the command palette. Use `Ctrl+N` / `Ctrl+P` or the arrow
  keys in these menus. From a local checkout, **New worktree** and **New agent
  with prompt** use the same prompts as the TUI: choose whether to create or
  use a ticket and fuzzy-find the base branch. The **without ticket** commands
  skip the ticket choice. HWT opens the new native space, and the agent command
  starts the selected agent there with the prompt from Neovim.
- **Move pane to new tab** opens the focused terminal from a split in its own tab
  in the same workspace. The process keeps running.
