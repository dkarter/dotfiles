import { div, svg } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { readTextFile, run, spaces, watchFolder } from 'herdr';
import {
  leadingEmoji,
  parseProjectIcons,
  projectBadge,
  projectBadgeSize as iconSize,
  projectIconsFolder,
  projectIconsPath,
} from './project-badge.js';
import { spaceAgentIcons } from './space-activity.js';
import { treeToggle } from './space-tree.js';

const rowPadding = 8;
const titleGap = 8;
const worktreeIndent = 12;
const branchSize = 12;
const projectHeight = 32;
const worktreeHeight = 26;
const treeAxis = rowPadding + iconSize / 2;

export function watchProjectIcons(cx, update) {
  const folder = projectIconsFolder();
  const path = projectIconsPath();
  cx.spawn(async (cx) => {
    let previous, watchError;
    for (;;) {
      const changes = watchFolder(folder).then(
        (paths) => {
          watchError = undefined;
          return paths;
        },
        (error) => {
          const message = String(error);
          if (message !== watchError) console.warn(`Herdr project icon watcher: ${message}`);
          watchError = message;
          return null;
        },
      );
      try {
        const source = await readTextFile(path);
        if (source !== previous) {
          previous = source;
          update(parseProjectIcons(source));
          cx.notify();
        }
      } catch (error) {
        console.warn(`Herdr project icons: ${error}`);
      }
      const paths = await changes;
      if (paths === null) await cx.sleep(15_000);
      else if (paths.length === 0) return;
    }
  });
}

function badgeFor(row, fill, projects) {
  const project = row.g?.name ?? row.w.name;
  const override = projects.get(project.toLowerCase());
  return projectBadge({
    project: row.tree ? row.w.name : project,
    name: row.w.name,
    override: row.tree ? { color: override?.color } : override,
    fill,
  });
}

function treeLines(row, t) {
  // Match the SVG view boxes so the one-pixel stems line up.
  const jointHeight = worktreeHeight / 2 + 1;
  // Meet the previous row's stem without a gap from fractional pixel rounding.
  const jointTop = -0.5;
  const branchLeft = rowPadding + worktreeIndent + (iconSize - branchSize) / 2;
  const width = branchLeft - treeAxis;
  const joint = row.last ? 'tree-elbow' : 'tree-junction';
  return div()
    .absolute()
    .left(treeAxis)
    .top(0)
    .bottom(0)
    .w(width)
    .when(!row.last, (el) => el.child(div().absolute().left(0).top(jointHeight).bottom(0).w(1).bg(t.border)))
    .child(
      svg(`mods/dotfiles-glass/${joint}.svg`)
        .absolute()
        .left(0)
        .top(jointTop)
        .w(width)
        .h(row.last ? jointHeight : jointHeight - jointTop)
        .text_color(t.border),
    );
}

function gitTail({ g, tree, w }, name, t) {
  if (!g) return null;
  const fullName = w.name.toLowerCase();
  const title = name.toLowerCase();
  const same = (value) => [fullName, title].includes(value.toLowerCase());
  const ref = g.branch ?? 'detached';
  const branch = same(ref) || ref === 'master' || ref === 'main' ? '' : ref;
  const repo = tree || same(g.name) ? '' : g.name;
  const where = [repo, branch].filter(Boolean).join(' · ');
  if (!where && !g.ahead && !g.behind) return null;

  return h_flex()
    .flex_1()
    .min_w(0)
    .gap(5)
    .justify_start()
    .items_center()
    .text_size(11.5)
    .text_color(t.dim)
    .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().tooltip(where).child(where)))
    .when(g.ahead > 0, (el) => el.child(div().flex_none().child(`↑${g.ahead}`)))
    .when(g.behind > 0, (el) => el.child(div().flex_none().child(`↓${g.behind}`)));
}

export function renderSpaceRow(list, row, t, fill, fromIndex, allSpaces, activity) {
  const { w, i, key, g, tree } = row;
  const emoji = leadingEmoji.exec(w.name)?.[0];
  const title = emoji ? w.name.slice(emoji.length).trimStart() || w.name : w.name;
  const name = tree ? w.name : title;
  const agents = spaceAgentIcons(activity, t);
  const pr = list.pullRequests.badge(key, g?.branch, t);
  const hasWorktrees = Boolean(row.children);
  const expanded = hasWorktrees && !row.folded;
  const tail = gitTail(row, title, t);
  const inlineAgent = activity?.length === 1 && !tail && !pr;
  const details = Boolean(tail || pr || (agents && !inlineAgent));
  const indent = tree ? worktreeIndent : 0;

  return v_flex()
    .id(`space-${w.id}`)
    .relative()
    .flex_none()
    .px(rowPadding)
    .rounded(7)
    .when(w.active, (el) => el.bg(t.selected))
    .when(!w.active, (el) => el.hover((style) => style.bg(t.hover)))
    .when(list.pressed === w.id && list.over !== w.id, (el) => el.opacity(0.5))
    .when(list.pressed !== null && list.over === w.id && list.pressed !== w.id, (el) =>
      el.child(
        div()
          .absolute()
          .left(0)
          .right(0)
          .h(2)
          .bg(t.accent)
          .when(fromIndex < i, (line) => line.bottom(0))
          .when(fromIndex > i, (line) => line.top(0)),
      ),
    )
    .on_mouse_down('left', () => {
      list.pressed = w.id;
      list.over = w.id;
    })
    .on_mouse_move((_e, cx) => {
      if (list.pressed === null) return;
      const source = allSpaces.find((space) => space.id === list.pressed);
      const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
      if (list.over === over) return;
      list.over = over;
      cx.notify();
    })
    .on_mouse_up('left', (_e, cx) => {
      const { pressed, over } = list;
      list.pressed = list.over = null;
      if (pressed !== null && over === w.id && pressed !== w.id) {
        const index = spaces().findIndex((space) => space.id === w.id);
        if (index !== -1) run('space.move', { id: pressed, index: index + 1 });
      } else if (pressed === w.id) {
        run('space.select', { id: w.id });
      }
      cx.notify();
    })
    .on_mouse_down('right', () => list.menu(w))
    .when(expanded, (el) =>
      el.child(
        div()
          .absolute()
          .left(treeAxis)
          .top((projectHeight + iconSize) / 2)
          .bottom(0)
          .w(1)
          .bg(t.border),
      ),
    )
    .when(tree, (el) => el.child(treeLines(row, t)))
    .child(
      h_flex()
        .h(tree ? worktreeHeight : projectHeight)
        .flex_none()
        .items_center()
        .pl(indent)
        .gap(titleGap)
        .child(
          tree
            ? h_flex()
                .w(iconSize)
                .flex_none()
                .justify_center()
                .child(svg('mods/workspace-chrome/branch.svg').size(branchSize).text_color(t.dim))
            : badgeFor(row, fill, list.projectIcons),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .tooltip(name)
            .text_color(w.active ? t.foreground : t.muted)
            .when(!tree, (text) => text.font_medium())
            .child(name),
        )
        .when(inlineAgent, (el) => el.child(agents))
        .when(hasWorktrees, (el) => el.child(treeToggle(row, t))),
    )
    .when(details, (el) =>
      el.child(
        h_flex()
          .pl(indent + iconSize + titleGap)
          .pb(4)
          .gap(4)
          .flex_wrap()
          .items_center()
          .justify_end()
          .when(Boolean(tail || pr), (line) =>
            line.child(
              h_flex()
                .flex_1()
                .min_w(pr ? 50 : 22)
                .gap(6)
                .items_center()
                .when(Boolean(tail), (group) => group.child(tail))
                .when(Boolean(pr), (group) => group.child(pr)),
            ),
          )
          .when(Boolean(agents), (line) => line.child(agents)),
      ),
    );
}

export function renderCompactSpace(list, row, t, fill) {
  const { w } = row;
  const attention = w.status === 'blocked' || w.status === 'done';
  return h_flex()
    .flex_none()
    .justify_center()
    .child(
      h_flex()
        .id(`space-${w.id}`)
        .relative()
        .w(32)
        .h(28)
        .rounded(6)
        .justify_center()
        .items_center()
        .when(w.active, (el) => el.bg(t.selected))
        .when(!w.active, (el) => el.hover((style) => style.bg(t.hover)))
        .on_click(() => run('space.select', { id: w.id }))
        .on_mouse_down('right', () => list.menu(w))
        .tooltip(w.name)
        .child(badgeFor(row, fill, list.projectIcons))
        .child(
          div()
            .absolute()
            .right(2)
            .text_size(10)
            .text_color(t[w.status] ?? t.unknown)
            .child(attention ? '●' : '·'),
        ),
    );
}
