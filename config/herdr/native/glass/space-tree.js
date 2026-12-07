import { div, svg } from 'gpui-kit';
import { shared, setShared } from 'herdr';

const toggleSize = 17;
const treeLineWidth = 34;

export const focusKey = 'dotfiles.spaces.focus';
export const foldKey = 'dotfiles.spaces.folded';
export const rootsKey = 'dotfiles.spaces.roots';
export const visibleKey = 'dotfiles.spaces.visible';

function publish(key, value) {
  if (JSON.stringify(shared(key)) !== JSON.stringify(value)) setShared(key, value);
}

export function visibleRows(rows) {
  const roots = Object.fromEntries(rows.map(({ w, parent }) => [w.id, parent ?? w.id]));
  const focused = shared(focusKey);
  const root = roots[focused];
  const folded = new Set(shared(foldKey) ?? []);
  const inScope = rows.filter(({ w }) => !root || roots[w.id] === root);
  const visible = inScope.filter(({ parent }) => !parent || !folded.has(parent));
  publish(rootsKey, roots);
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
    .size(toggleSize)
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
  if (!row.children) return div().size(toggleSize).flex_none();
  const id = row.w.id;
  const folded = (shared(foldKey) ?? []).includes(id);
  return treeButton(
    `space-tree-${id}`,
    folded ? 'Expand worktrees' : 'Collapse worktrees',
    () => toggleTree(id),
    t,
  ).child(svg(`mods/workspace-chrome/chevron-${folded ? 'right' : 'down'}.svg`).size(11));
}

export function treeLines(row, t) {
  const icon = row.last ? 'tree-end' : 'tree-branch';
  return div()
    .absolute()
    .left(16)
    .top(0)
    .bottom(0)
    .w(treeLineWidth)
    .overflow_hidden()
    .child(
      svg(`mods/dotfiles-glass/${icon}.svg`)
        .absolute()
        .top(0)
        .left(0)
        .w(treeLineWidth)
        .h(50)
        .text_color(t.dim)
        .opacity(0.55),
    );
}
