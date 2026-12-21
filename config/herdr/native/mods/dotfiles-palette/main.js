import { View, div, image, svg } from 'gpui-kit';
import { h_flex, Input, InputState, ScrollHandle, v_flex } from 'gpui-base';
import {
  agents,
  checking,
  closeOverlay,
  focused,
  keys,
  knownAgents,
  nextCommand,
  notify,
  panes,
  props,
  readTextFile,
  run,
  shared,
  spaces,
  theme,
  window,
} from 'herdr';
import {
  collapseOtherTrees,
  devDirectoryRows,
  launchAgent,
  openWorktreeWorkflow,
  paletteActions,
  pullRequestOrRepoUrl,
  reviewActions,
} from './actions.js';
import { visibleLinks } from './links.js';
import { parseProjectIcons, projectBadge, projectBadgeFill, projectIconsPath } from './project-badge.js';
import { fileActions, visibleFileRows } from './visible-files.js';

const modes = {
  commands: 'Command palette',
  'dev-directories': 'Open dev directory',
  spaces: 'Switch workspace',
  agents: 'Switch agent',
  links: 'Visible URLs',
  'visible-files': 'Visible Files',
  project: 'Choose a project agent',
  'prompt-agent': 'Choose an agent',
  'prompt-agent-no-ticket': 'Choose an agent',
  reviewer: 'Review changes with…',
  'review-scope': 'Choose the review scope',
  'review-branch': 'Review branch with…',
};

function directoryMatch(query, label) {
  const path = label.toLowerCase();
  if (path.split('/').at(-1) === query) return 0;
  const substring = path.indexOf(query);
  if (substring >= 0) return substring + 1;

  let end = 0;
  for (const char of query) {
    const index = path.indexOf(char, end);
    if (index === -1) return Infinity;
    end = index + char.length;
  }
  return path.length + end;
}

function shortcut(row, bindings, mac) {
  if (!row.binding) return [];
  const matches = bindings.filter((binding) => binding.action === row.binding);
  const value =
    matches.find((binding) => binding.keys === row.preferredKey)?.keys ??
    matches.find((binding) => !binding.keys.includes(' '))?.keys ??
    matches[0]?.keys;
  if (!value) return [];
  const modifiers = mac
    ? { cmd: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧' }
    : { cmd: 'Super+', ctrl: 'Ctrl+', alt: 'Alt+', shift: 'Shift+' };
  const glyphs = { left: '←', right: '→', up: '↑', down: '↓', enter: '↵', escape: 'Esc' };
  return value.split(/\s+/).map((stroke) => {
    let prefix = '';
    let name = stroke;
    for (let match; (match = /^(cmd|ctrl|alt|shift)-/.exec(name)); name = name.slice(match[0].length)) {
      prefix += modifiers[match[1]];
    }
    return prefix + (glyphs[name] ?? name.toUpperCase());
  });
}

export default class Palette extends View {
  init(_props, cx) {
    const action = props()?.action;
    if (action === 'collapse-other-trees' || action === 'pr-or-repo') {
      this.actionOnly = true;
      if (checking()) return;
      if (action === 'collapse-other-trees') {
        collapseOtherTrees();
        this.dismiss();
      } else {
        cx.spawn(async (cx) => {
          try {
            const url = await pullRequestOrRepoUrl();
            if (!this.closed) cx.open_url(url);
          } catch (error) {
            if (!this.closed) notify({ title: 'Open PR or repository', body: String(error), level: 'error' });
          } finally {
            if (!this.closed) this.dismiss();
          }
        });
      }
      return;
    }
    this.mode = props()?.mode || 'commands';
    this.visibleRows = [];
    this.commandRows = paletteActions();
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: 'Search…' });
    this.at = 0;
    this.input.on('change', (_e, cx) => {
      this.at = 0;
      this.error = '';
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
    this.input.on('submit', (_e, cx) => this.choose(this.rows()[this.at], cx));
    if (checking()) return;
    this.input.focus();
    cx.timer.after(100, () => this.input.focus());
    this.loadAgents(cx);
    this.loadVisibleRows(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === 'next') this.move(1, cx);
        if (command === 'prev') this.move(-1, cx);
        if (command === 'accept') this.choose(this.rows()[this.at], cx);
        if (command === 'file-actions') this.showFileActions(cx);
      }
    });
  }

  dismiss() {
    if (props()?.overlay) closeOverlay(props().overlay);
  }

  close() {
    this.closed = true;
  }

  loadAgents(cx) {
    if (!['project', 'prompt-agent', 'prompt-agent-no-ticket'].includes(this.mode) || this.programs) return;
    const machine = spaces().find((space) => space.id === focused()?.space)?.machine;
    if (this.mode === 'prompt-agent' && machine) {
      this.error = 'Open a local repository to use the HWT worktree workflow.';
      return;
    }
    cx.spawn(async (cx) => {
      try {
        this.programs = (await knownAgents({ on: this.mode === 'project' ? null : machine })).filter(
          (agent) => agent.installed,
        );
        if (!this.programs.length) this.error = 'No installed agents on this machine.';
      } catch {
        this.error = 'Could not load installed agents.';
      }
      cx.notify();
    });
  }

  loadVisibleRows(cx) {
    if (this.mode === 'spaces') {
      // The picker needs one local read per opening, even when Glass isn't the active layout.
      cx.spawn(async (cx) => {
        try {
          this.projectIcons = parseProjectIcons(await readTextFile(projectIconsPath()));
          if (!this.closed) cx.notify();
        } catch (error) {
          console.warn(`Herdr project icons: ${error}`);
        }
      });
      return;
    }
    const sources = {
      'dev-directories': devDirectoryRows,
      links: visibleLinks,
      'visible-files': () => visibleFileRows(this.fileOrigin),
    };
    if (!Object.hasOwn(sources, this.mode)) return;
    if (this.mode === 'visible-files') this.fileOrigin = focused();
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        this.visibleRows = await sources[this.mode]();
      } catch (error) {
        this.loadError = String(error);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  rows() {
    if (this.prompt) return [];
    if (this.mode === 'dev-directories') {
      const query = this.input.value().trim().toLowerCase();
      if (!query) return this.visibleRows;
      return this.visibleRows
        .map((row) => ({ row, score: directoryMatch(query, row.label) }))
        .filter(({ score }) => Number.isFinite(score))
        .sort((a, b) => a.score - b.score)
        .map(({ row }) => row);
    }
    let rows = this.commandRows;
    const allowed = shared('dotfiles.spaces.focus') && shared('dotfiles.spaces.visible');
    const included = (id) => !allowed || allowed.includes(id);
    if (this.fileSelection) rows = fileActions(this.fileSelection, this.fileOrigin);
    else if (this.mode === 'links' || this.mode === 'visible-files') rows = this.visibleRows;
    else if (this.mode === 'spaces') {
      const workspaces = spaces();
      const spaceByTab = new Map(workspaces.flatMap((space) => space.tabs.map(({ id }) => [id, space.id])));
      const foldersBySpace = new Map();
      for (const { tab, cwd } of panes()) {
        const space = spaceByTab.get(tab);
        if (space && cwd && !foldersBySpace.has(space)) foldersBySpace.set(space, cwd);
      }
      const roots = shared('dotfiles.spaces.roots');
      const projects = shared('dotfiles.spaces.projects');
      const colors = shared('space.colors');
      rows = workspaces
        .filter((space) => included(space.id))
        .map((space) => {
          const cwd = foldersBySpace.get(space.id);
          const repo = cwd ? projects?.[JSON.stringify([space.machine ?? null, cwd])] : undefined;
          const project = repo ?? space.name;
          const iconFolder = space.named && !repo ? cwd : undefined;
          const folderName = iconFolder
            ?.split(/[\\/]+/)
            .filter(Boolean)
            .at(-1);
          const icons = this.projectIcons;
          const override = icons?.get(folderName?.toLowerCase()) ?? icons?.get(project.toLowerCase());
          const root = repo ? roots?.[space.id] : undefined;
          return {
            label: space.name,
            hint: space.branch || space.machine || '',
            projectBadge: { project, name: space.name, override, color: colors?.[root] ?? colors?.[space.id] },
            go: () => run('space.select', { id: space.id }),
          };
        });
    } else if (this.mode === 'agents') {
      rows = agents()
        .filter((agent) => included(agent.space))
        .map((agent) => ({
          label: agent.pane_name || agent.title || agent.program.name,
          hint: `${agent.space_name} · ${agent.status}`,
          program: agent.program,
          status: agent.status,
          go: () => run('agent.focus', { terminal: agent.address }),
        }));
    } else if (this.mode === 'review-scope') {
      rows = [
        { label: 'Working tree changes', mode: 'reviewer' },
        { label: 'Branch vs PR base or default branch', mode: 'review-branch' },
      ];
    } else if (['reviewer', 'review-branch'].includes(this.mode)) rows = reviewActions(this.mode === 'review-branch');
    else if (['project', 'prompt-agent', 'prompt-agent-no-ticket'].includes(this.mode)) {
      const project = this.mode === 'project';
      const remote = spaces().find((space) => space.id === focused()?.space)?.machine;
      rows = (this.programs ?? []).map((agent) =>
        project || remote
          ? {
              label: agent.name,
              program: agent,
              input: project ? 'Project folder under ~/dev' : 'Worktree branch',
              go: (value, cx) =>
                this.ask(
                  {
                    label: `Start ${agent.name}`,
                    input: 'Prompt to send the agent',
                    go: (task) => launchAgent(agent, value, task, project),
                  },
                  cx,
                ),
              next: true,
            }
          : {
              label: agent.name,
              program: agent,
              go: () => openWorktreeWorkflow(this.mode === 'prompt-agent', agent),
            },
      );
    }
    const query = this.input.value().trim().toLowerCase().split(/\s+/);
    return rows.filter((row) => query.every((word) => `${row.label} ${row.hint ?? ''}`.toLowerCase().includes(word)));
  }

  move(delta, cx) {
    const length = this.rows().length;
    if (!length) return;
    this.at = (Math.min(this.at, length - 1) + delta + length) % length;
    this.scroll.scroll_to_item(this.at);
    cx.notify();
  }

  showFileActions(cx) {
    if (this.mode !== 'visible-files' || this.busy || this.fileSelection) return;
    const row = this.rows()[this.at];
    if (!row) return;
    this.fileSelection = row;
    this.fileQuery = this.input.value();
    this.at = 0;
    this.input.set_value('');
    cx.notify();
  }

  escape(cx) {
    if (!this.fileSelection) {
      this.dismiss();
      return;
    }
    this.fileSelection = null;
    this.input.set_value(this.fileQuery);
    cx.notify();
  }

  ask(row, cx) {
    this.input.set_value('');
    this.prompt = row;
    this.input.focus();
    cx.notify();
  }

  choose(row, cx) {
    if (this.busy) return;
    if (!this.prompt && !row) return;
    if (this.prompt) {
      const value = this.input.value().trim();
      if (!value) return;
      if (this.prompt.next) this.prompt.go(value, cx);
      else this.perform(this.prompt, value, cx);
      return;
    }
    if (row.unavailable) {
      this.error = row.unavailable;
      cx.notify();
      return;
    }
    if (row.mode) {
      this.mode = row.mode;
      this.input.set_value('');
      this.at = 0;
      this.loadAgents(cx);
      this.loadVisibleRows(cx);
      cx.notify();
    } else if (row.input) this.ask(row, cx);
    else this.perform(row, undefined, cx);
  }

  perform(row, value, cx) {
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        await row.go(value, cx);
        this.dismiss();
      } catch (error) {
        this.error = String(error);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  render() {
    if (this.actionOnly) return div().size(0);
    const t = theme();
    const rows = this.rows();
    const error = this.error || this.loadError;
    const selected = Math.min(this.at, rows.length - 1);
    const bindings = this.mode === 'commands' ? keys().filter((binding) => binding.section === 'global') : [];
    const mac = window()?.platform === 'macos';
    return v_flex()
      .id('dotfiles-palette')
      .track_focus(this.handle)
      .size_full()
      .min_h(0)
      .p(14)
      .gap(8)
      .bg(t.popover)
      .on_key_down((e, cx) => {
        const { key } = e;
        if (key === 'escape') this.escape(cx);
        else if (key === 'down' || (key === 'n' && e.modifiers.control)) this.move(1, cx);
        else if (key === 'up' || (key === 'p' && e.modifiers.control)) this.move(-1, cx);
        else return;
        cx.stop_propagation();
      })
      .child(
        div()
          .text_size(16)
          .font_semibold()
          .text_color(t.foreground)
          .child(this.prompt?.label || this.fileSelection?.label || modes[this.mode]),
      )
      .child(Input.new(this.input).h(32).border_1().border_color(t.border).rounded(6).px(8).text_color(t.foreground))
      .when(Boolean(this.prompt), (el) => el.child(div().text_size(12).text_color(t.muted).child(this.prompt.input)))
      .when(Boolean(error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(error)))
      .when(this.mode === 'dev-directories' && !this.busy && !error && !rows.length, (el) =>
        el.child(
          div()
            .text_size(12)
            .text_color(t.muted)
            .child(this.visibleRows.length ? 'No matching directories.' : 'No directories found in ~/dev.'),
        ),
      )
      .when(this.mode === 'links' && !this.busy && !error && !this.visibleRows.length, (el) =>
        el.child(div().text_size(12).text_color(t.muted).child('No links are visible in this tab.')),
      )
      .when(this.mode === 'visible-files' && !this.busy && !error && !this.visibleRows.length, (el) =>
        el.child(div().text_size(12).text_color(t.muted).child('No existing file paths are visible in this tab.')),
      )
      .when(this.busy, (el) => el.child(div().text_size(12).text_color(t.muted).child('Working…')))
      .when(!this.prompt, (el) =>
        el.child(
          v_flex()
            .flex_1()
            .min_h(0)
            .track_scroll(this.scroll)
            .overflow_y_scrollbar()
            .children(
              rows.map((row, index) => {
                const caps = shortcut(row, bindings, mac);
                return h_flex()
                  .id(`palette-row-${index}`)
                  .h(28)
                  .flex_none()
                  .items_center()
                  .gap(7)
                  .px(8)
                  .rounded(5)
                  .cursor_pointer()
                  .when(Boolean(row.unavailable), (el) => el.tooltip(row.unavailable))
                  .when(index === selected, (el) => el.bg(t.selected))
                  .hover((el) => el.bg(t.hover))
                  .on_click((_e, cx) => this.choose(row, cx))
                  .when(Boolean(row.projectBadge), (el) =>
                    el.child(projectBadge({ ...row.projectBadge, fill: projectBadgeFill(t, row.projectBadge.color) })),
                  )
                  .when(!row.projectBadge && Boolean(row.program?.icon), (el) =>
                    el.child(
                      row.program.tint
                        ? svg(row.program.icon).size(13).text_color(t.foreground)
                        : image(row.program.icon).size(13),
                    ),
                  )
                  .when(!row.projectBadge && !row.program?.icon, (el) =>
                    el.child(
                      svg(`mods/workspace-chrome/${row.icon || 'terminal'}.svg`)
                        .size(13)
                        .flex_none()
                        .text_color(t.dim),
                    ),
                  )
                  .child(
                    div()
                      .min_w(0)
                      .flex_1()
                      .truncate()
                      .text_size(12)
                      .text_color(row.unavailable ? t.dim : t.foreground)
                      .child(row.label),
                  )
                  .when(Boolean(row.hint), (el) =>
                    el.child(
                      div()
                        .text_size(11)
                        .text_color(t[row.status] ?? t.muted)
                        .child(row.hint),
                    ),
                  )
                  .when(caps.length > 0, (el) =>
                    el.child(
                      h_flex()
                        .gap(4)
                        .flex_none()
                        .children(
                          caps.map((key) =>
                            div()
                              .flex_none()
                              .px(5)
                              .py(2)
                              .rounded(4)
                              .bg(t.raised)
                              .text_size(11)
                              .text_color(t.muted)
                              .child(key),
                          ),
                        ),
                    ),
                  );
              }),
            ),
        ),
      )
      .child(
        div()
          .text_size(11)
          .text_color(t.dim)
          .child(
            this.mode === 'visible-files' && !this.fileSelection
              ? '↑ / ↓ select · Enter open in Neovim · Ctrl-A file actions · Esc close'
              : 'Ctrl-N / Ctrl-P or ↑ / ↓ · Enter select · Esc close',
          ),
      );
  }
}
