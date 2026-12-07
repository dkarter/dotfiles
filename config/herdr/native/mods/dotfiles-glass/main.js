import { View, div } from 'gpui-kit';
import {
  appHome,
  checking,
  closeOverlay,
  focused,
  layout,
  notify,
  props,
  readTextFile,
  run,
  shared,
  writeTextFile,
} from 'herdr';
import { AgentBoard } from './agent-board.js';
import { pullRequestCard } from './pull-requests.js';

const glass = 'dotfiles-glass';
const tabs = 'dotfiles-glass-tabs';
const sidebar = 'dotfiles-glass-sidebar';
const black = '#000000';
const transparent = '#00000000';
const paneRadius = 11;
const sidebarBackground = '#ffffff0a';

function styleLayout(node) {
  if (node.id === 'tabs' && node.content?.mod === 'sheet-tabs') {
    node.content.mod = tabs;
  }
  if ((node.id === 'spaces' || node.id === 'sidebar-top') && node.content?.mod === 'sheet-side') {
    node.content.mod = sidebar;
  }
  if (node.id === 'sidebar') node.background = sidebarBackground;
  if (node.id === 'sheet') delete node.corners;
  if (node.id === 'sheet-left-margin') node.hidden = false;
  if (node.id === 'work') {
    const body = node.children.findIndex((child) => child.id === 'work-body');
    const size = node.children.find((child) => child.id === 'work-bottom')?.size;
    if (body > 0 && size && !node.children.some((child) => child.id === 'sheet-top-margin')) {
      node.children.splice(body, 0, { id: 'sheet-top-margin', type: 'row', children: [], size: { ...size } });
    }
  }
  if (node.content?.tab === 'active') {
    node.background = transparent;
    node.content.pane.background = transparent;
    node.content.pane.radius = paneRadius;
    node.content.pane.veil = 0;
    if (node.content.pane.header) node.content.pane.header.program_background = false;
  }
  for (const child of node.children ?? []) styleLayout(child);
}

async function installTabs() {
  const path = `${appHome()}/mods/${tabs}/main.js`;
  let source = await readTextFile(path);
  if (source === null) {
    run('mod.clone', { name: 'sheet-tabs', as: tabs });
    source = await readTextFile(path);
  }
  const outline = '.when(c.active, el => el.border_1().border_color(t.input).font_medium()';
  const active =
    /(?:\.bg\(c\.active \? t\.selected : t\.hover\)\n\s*)?\.when\(c\.active, el => el\.(?:bg\(sheetColor \?\? t\.background\)\.)?font_medium\(\)/;
  if (!source) throw new Error('Could not read the native tab styles.');
  const styled = source
    .replace('.rounded_t(9)', '.rounded(7)')
    .replace(active, outline)
    .replace(
      /\.when\(!(?:programSheet|c\.active), el => el\.hover\(s => s\.bg\(t\.(?:hover|selected)\)\)\)/,
      '.when(!c.active, el => el.hover(s => s.bg(t.hover)))',
    )
    .replace('      const programSheet = c.active && sheetColor;\n', '');
  const noFeet = styled
    .replace(/^    const foot = .*;\n/m, '')
    .replace(
      /\.child\(tab\)\n\s*\.when\(c\.active && !compact, el => el\.child\(foot\("left"\)\.left\(0\)\)\)\n\s*\.when\(c\.active && !compact, el => el\.child\(foot\("right"\)\.right\(0\)\)\);/,
      '.child(tab);',
    );
  const stableTabs = noFeet
    .replace(
      /    \/\/ With the sidebar gone[^\n]*\n    const leftMargin[^\n]*\n    if \(leftMargin[^\n]*\n      run\(sidebar\?\.hidden[^\n]*\n/,
      '',
    )
    .replace('const squeeze = c.active && narrowTab;', 'const squeeze = narrowTab;')
    .replace(
      /\.when\(c\.active, el => el\.border_1\(\)\.border_color\(t\.input\)\.font_medium\(\)\s*\.when\(Number\.isFinite\(tabWidth\), tab => tab\.max_w\(Math\.max\(0, tabWidth - \(compact \? 0 : 18\)\)\)\.tooltip\(name\)\)\)/,
      '.border_1().border_color(c.active ? t.input : "#00000000")\n        .when(Number.isFinite(tabWidth), el => el.max_w(Math.max(0, tabWidth)).tooltip(name))',
    )
    .replace(
      '.when(c.active && !squeeze, el => el.child(div().id(`close-${c.id}`).flex_none()',
      '.when(!squeeze, el => el.child(div().id(`close-${c.id}`).size(12).flex_none()\n          .when(!c.active, el => el.invisible())',
    )
    .replace('        .when(c.active && !compact, el => el.px(9))\n', '');
  if (!stableTabs.includes('.border_color(c.active ? t.input : "#00000000")')) {
    throw new Error('Could not find the native tab styles.');
  }
  if (stableTabs !== source) await writeTextFile(path, stableTabs, source);
}

async function installSidebar(cx) {
  const home = appHome();
  const folder = `${home}/mods/${sidebar}`;
  const path = `${folder}/spaces.js`;
  let source = await readTextFile(path);
  if (source === null) {
    run('mod.clone', { name: 'sheet-side', as: sidebar });
    // Commands sent from mods apply on the app's next turn.
    await cx.sleep(100);
    source = await readTextFile(path);
  }
  if (!source) throw new Error('Could not read the native Spaces sidebar.');

  const patches = [
    ['import { div, svg } from "gpui-kit";', '$&\nimport { PullRequests } from "./pull-requests.js";'],
    ['    this.persist = persist;', '$&\n    this.pullRequests = new PullRequests();'],
    [
      '    const due = this.due(now, sp, panes(), ms);',
      '    const ps = panes();\n    const due = this.due(now, sp, ps, ms);\n    this.pullRequests.refresh(spaceLocations(sp, ps).locations, this.git, cx);',
    ],
    ['return { w, i, g: this.git[key] ?? null };', 'return { w, i, key, g: this.git[key] ?? null };'],
    [
      'row({ w, i, g, tree }, t, fill, fromIndex, sp) {',
      'row({ w, i, key, g, tree }, t, fill, fromIndex, sp) {\n    const prBadge = this.pullRequests.badge(key, g?.branch, t);',
    ],
    ['.h(tree ? 28 : 30)', '.h(prBadge ? 44 : tree ? 28 : 30)'],
    [
      '          .child(g ? this.gitTail(g, tree, w.name, t) : div().flex_1()),\n      );',
      `          .when(!prBadge && Boolean(g), el => el.child(this.gitTail(g, tree, w.name, t))),
      )
      .when(Boolean(prBadge), el => el.child(h_flex().pl(tree ? 44 : letters ? 27 : 24).gap(4).items_center()
        .child(this.gitTail(g, tree, w.name, t).justify_start())
        .child(prBadge)));`,
    ],
  ];
  let styled = source;
  if (!source.includes('import { PullRequests }')) {
    for (const [before, after] of patches) {
      if (!styled.includes(before)) throw new Error(`Could not update the native Spaces sidebar: ${before}`);
      styled = styled.replace(before, after);
    }
  }
  styled = styled
    .replace('gitTail(g, tree, name, t) {', 'gitTail(g, tree, name, t, wide = false) {')
    .replace(
      'div().min_w(0).max_w(110).truncate().tooltip(where)',
      'div().min_w(0).when(!wide, el => el.max_w(110)).truncate().tooltip(where)',
    )
    .replace(
      '.h(prBadge ? 44 : tree ? 28 : 30)',
      '.h(prBadge ? 50 : tree ? 28 : 30)\n      .when(Boolean(prBadge), el => el.mt(3).mb(3).gap(3))',
    )
    .replace(
      '.pl(tree ? 44 : letters ? 27 : 24).gap(4).items_center()',
      '.pl(tree ? 44 : letters ? 27 : 24).gap(8).items_center()',
    )
    .replace(
      'this.gitTail(g, tree, w.name, t).justify_start()',
      'this.gitTail(g, tree, w.name, t, true).justify_start()',
    );

  if (!styled.includes('import { spaceAgentIcons }')) {
    const activityPatches = [
      [
        'import { PullRequests } from "./pull-requests.js";',
        '$&\nimport { spaceAgentIcons } from "./space-activity.js";',
      ],
      ['import { spaces, machines, panes,', 'import { agents, spaces, machines, panes,'],
      [
        'const rows = this.ordered(sp, ms);',
        `$&
    const bySpace = new Map();
    for (const agent of agents()) {
      if (!bySpace.has(agent.space)) bySpace.set(agent.space, []);
      bySpace.get(agent.space).push(agent);
    }`,
      ],
      ['this.row(r, t, fill, fromIndex, sp)', 'this.row(r, t, fill, fromIndex, sp, bySpace.get(r.w.id))'],
      [
        'row({ w, i, key, g, tree }, t, fill, fromIndex, sp) {',
        'row({ w, i, key, g, tree }, t, fill, fromIndex, sp, activity) {\n    const icons = spaceAgentIcons(activity, t);',
      ],
      [
        'const prBadge = this.pullRequests.badge(key, g?.branch, t);',
        '$&\n    const details = prBadge || (g && icons);',
      ],
      ['prBadge ? 50 : tree ? 28 : 30', 'details ? 50 : tree ? 28 : 30'],
      ['.when(Boolean(prBadge), el => el.mt(3).mb(3).gap(3))', '.when(Boolean(details), el => el.mt(3).mb(3).gap(3))'],
      [
        '.when(!prBadge && Boolean(g), el => el.child(this.gitTail(g, tree, w.name, t))),',
        `.when(!details && Boolean(g), el => el.child(this.gitTail(g, tree, w.name, t)))
          .when(Boolean(icons), el => el.child(div().flex_1()).child(icons)),`,
      ],
      ['.when(Boolean(prBadge), el => el.child(h_flex().pl', '.when(Boolean(details), el => el.child(h_flex().pl'],
      ['.child(prBadge)));', '.when(Boolean(prBadge), row => row.child(prBadge))));'],
    ];
    for (const [before, after] of activityPatches) {
      if (!styled.includes(before)) throw new Error(`Could not add space agent icons: ${before}`);
      styled = styled.replace(before, after);
    }
  }

  if (!styled.includes('import { visibleRows,')) {
    const treePatches = [
      [
        'import { spaceAgentIcons } from "./space-activity.js";',
        '$&\nimport { visibleRows, treeToggle, treeLines, focusKey } from "./space-tree.js";',
      ],
      [
        `out.push({ ...r, tree: false });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      for (const k of worktrees.get(r.g.repo) ?? []) out.push(k);`,
        `const children = !r.g || r.g.linked || placed.has(r.g.repo) ? [] : worktrees.get(r.g.repo) ?? [];
      out.push({ ...r, tree: false, children: children.length });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      children.forEach((child, index) => out.push({ ...child, parent: r.w.id, last: index === children.length - 1 }));`,
      ],
      ['const rows = this.ordered(sp, ms);', 'const rows = visibleRows(this.ordered(sp, ms));'],
      [
        'const machineNames = [null, ...remote];',
        'const machineNames = [null, ...remote].filter(m => !shared(focusKey) || !rows.length || rows.some(r => (r.w.machine ?? null) === m));',
      ],
      [
        'row({ w, i, key, g, tree }, t, fill, fromIndex, sp, activity) {',
        'row(row, t, fill, fromIndex, sp, activity) {\n    const { w, i, key, g, tree } = row;',
      ],
      [
        '.when(Boolean(details), el => el.mt(3).mb(3).gap(3))',
        '.when(Boolean(details), el => el.gap(3))\n      .when(!tree && Boolean(details), el => el.mt(3).mb(3))',
      ],
      [
        '.on_mouse_down("right", () => this.menu(w))\n      .child(',
        '.on_mouse_down("right", () => this.menu(w))\n      .when(Boolean(tree), el => el.child(treeLines(row, t)))\n      .child(',
      ],
      [
        '.when(!tree && letters, el => el.child(letterMark',
        '.when(Boolean(row.children), el => el.child(treeToggle(row, t)))\n          .when(!tree && letters, el => el.child(letterMark',
      ],
    ];
    for (const [before, after] of treePatches) {
      if (!styled.includes(before)) throw new Error(`Could not add Spaces hierarchy: ${before}`);
      styled = styled.replace(before, after);
    }
  }

  // Bring existing sidebar clones forward and align the space tree gutter.
  styled = styled
    .replace('treeToggle, treeFocus, treeLines', 'treeToggle, treeLines')
    .replace(
      '.when(Boolean(icons) || !tree, el => el.child(div().flex_1()))\n          .when(Boolean(icons), el => el.child(icons))\n          .when(!tree, el => el.child(treeFocus(row, t))),',
      '.when(Boolean(icons), el => el.child(div().flex_1()).child(icons)),',
    )
    .replace(
      '.when(Boolean(row.children), el => el.child(treeToggle(row, t)))',
      '.when(!tree, el => el.child(treeToggle(row, t)))',
    )
    .replace(
      /el\.pl\(\d+\)\.child\(svg\("mods\/workspace-chrome\/branch\.svg"\)/,
      'el.pl(45).child(svg("mods/workspace-chrome/branch.svg")',
    )
    // Align details with the names: 45 + 13 + 9 for worktrees, or 17 + 9 plus the original root offset.
    .replace(/\.pl\(tree \? (?:44|47|49) : letters \? 27 : 24\)\.gap\(8\)/, '.pl(tree ? 67 : letters ? 53 : 50).gap(8)')
    // Let Git text truncate before it pushes the row beyond a narrow sidebar.
    .replace('.min_w(where ? SIDE_MIN : 0)', '.min_w(0)');

  for (const name of ['pull-requests.js', 'space-activity.js', 'space-tree.js']) {
    const modulePath = `${folder}/${name}`;
    const moduleSource = await readTextFile(`${home}/mods/${glass}/${name}`);
    if (!moduleSource) throw new Error(`Could not read ${name}`);
    const installed = await readTextFile(modulePath);
    if (installed !== moduleSource) await writeTextFile(modulePath, moduleSource, installed);
  }
  const mainPath = `${folder}/main.js`;
  const main = await readTextFile(mainPath);
  const palette = main
    ?.replace('b.action === "app.palette"', 'b.action === "mod.open:dotfiles-palette"')
    .replace('run("app.palette")', 'run("mod.open", { name: "dotfiles-palette" })');
  if (main && palette !== main) await writeTextFile(mainPath, palette, main);

  const menusPath = `${folder}/menus.js`;
  const menus = await readTextFile(menusPath);
  const navigation = menus
    ?.replace(
      'else if (e.key === "up" || e.key === "down") {',
      'else if (e.key === "up" || e.key === "down" || (e.modifiers.control && (e.key === "n" || e.key === "p"))) {',
    )
    .replace('e.key === "down" ? 1 : menu.length - 1', '(e.key === "down" || e.key === "n") ? 1 : menu.length - 1')
    .replace('mod: "worktree",', 'mod: "dotfiles-worktree",');
  if (menus && navigation !== menus) await writeTextFile(menusPath, navigation, menus);
  if (styled !== source) await writeTextFile(path, styled, source);
}

async function installWorktreePicker(cx) {
  const name = 'dotfiles-worktree';
  const path = `${appHome()}/mods/${name}/main.js`;
  let source = await readTextFile(path);
  if (source === null) {
    run('mod.clone', { name: 'worktree', as: name });
    await cx.sleep(100);
    source = await readTextFile(path);
  }
  if (!source) throw new Error('Could not read the native worktree picker.');
  const styled = source
    .replace(
      '(e.key === "down" || e.key === "up") && n',
      '(e.key === "down" || e.key === "up" || (e.modifiers.control && (e.key === "n" || e.key === "p"))) && n',
    )
    .replace('e.key === "down" ? 1 : n - 1', '(e.key === "down" || e.key === "n") ? 1 : n - 1');
  if (styled !== source) await writeTextFile(path, styled, source);
}

export default class Glass extends View {
  init(_props, cx) {
    const options = props();
    if (options?.agentBoard) {
      this.agentBoard = new AgentBoard(cx);
      return;
    }
    if (options?.pullRequest) {
      this.pullRequest = options.pullRequest;
      return;
    }
    if (checking()) return;
    const { overlay } = options;
    const pane = focused()?.pane;
    cx.spawn(async (cx) => {
      try {
        const current = shared('layout');
        const path = `${appHome()}/layouts/${glass}.json`;
        const source = await readTextFile(path);
        await installTabs();
        await installSidebar(cx);
        await installWorktreePicker(cx);
        const tree =
          source !== null
            ? JSON.parse(source)
            : current === 'main'
              ? layout()
              : JSON.parse(await readTextFile(`${appHome()}/layouts/main.json`));
        const blurred = current !== glass || !tree.window_blur;
        tree.title = 'Herdr (glass)';
        tree.window_blur = blurred;
        // Paint once at the window: the tab strip, pane headers, and terminal share the same fill.
        tree.background = blurred ? `${black}e6` : black;
        tree.terminal_opacity = 0;
        tree.colors = { ...tree.colors, background: transparent, canvas: transparent, chrome: transparent };
        styleLayout(tree);
        const gaps = tree.options?.pane_gaps;
        if (gaps) {
          gaps.default = '8';
          for (const changes of Object.values(gaps.set ?? {})) {
            changes.sheet.background = transparent;
            changes.main.background = transparent;
            changes.main.content.pane.corners = null;
          }
        }
        const styled = `${JSON.stringify(tree, null, 2)}\n`;
        if (styled !== source) await writeTextFile(path, styled, source);
        if (current !== glass) {
          run('layout.switch', { name: glass });
          if (pane) run('pane.focus', { pane });
        }
      } catch (error) {
        notify({ title: 'Herdr background', body: String(error), level: 'error' });
      } finally {
        closeOverlay(overlay);
      }
    });
  }

  render() {
    if (this.agentBoard) return this.agentBoard.render();
    if (this.pullRequest) return pullRequestCard(this.pullRequest);
    return div().w(0).h(0);
  }
}
