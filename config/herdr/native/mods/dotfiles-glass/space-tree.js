import { div, svg } from 'gpui-kit';
import { shared, setShared } from 'herdr';

export const focusKey = 'dotfiles.spaces.focus';
export const foldKey = 'dotfiles.spaces.folded';
export const rootsKey = 'dotfiles.spaces.roots';
export const visibleKey = 'dotfiles.spaces.visible';

function publish(key, value) {
  if (JSON.stringify(shared(key)) !== JSON.stringify(value)) setShared(key, value);
}

export function visibleRows(rows) {
  const roots = {};
  const projects = {};
  for (const { w, parent, key, g } of rows) {
    roots[w.id] = parent ?? w.id;
    if (g) projects[key] = g.name;
  }
  const focused = shared(focusKey);
  const root = roots[focused];
  const folded = new Set(shared(foldKey) ?? []);
  const inScope = rows.filter(({ w }) => !root || roots[w.id] === root);
  const visible = inScope
    .filter(({ parent }) => !parent || !folded.has(parent))
    .map((row) => (row.children ? { ...row, folded: folded.has(row.w.id) } : row));
  publish(rootsKey, roots);
  publish('dotfiles.spaces.projects', projects);
  publish(
    visibleKey,
    visible.map(({ w }) => w.id),
  );
  return visible;
}

export function toggleTree(id) {
  const folded = new Set(shared(foldKey) ?? []);
  if (folded.has(id)) folded.delete(id);
  else folded.add(id);
  setShared(foldKey, [...folded]);
}

function treeButton(id, title, action, t) {
  return div()
    .id(id)
    .size(18)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(3)
    .text_color(t.muted)
    .hover((el) => el.bg(t.raised))
    .cursor_pointer()
    .tooltip(title)
    .accessibility_label(title)
    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
    .on_mouse_up('left', (_e, cx) => cx.stop_propagation())
    .on_click(action);
}

export function treeToggle(row, t) {
  const id = row.w.id;
  return treeButton(
    `space-tree-${id}`,
    row.folded ? 'Expand worktrees' : 'Collapse worktrees',
    () => toggleTree(id),
    t,
  ).child(svg(`mods/workspace-chrome/chevron-${row.folded ? 'right' : 'down'}.svg`).size(11));
}
