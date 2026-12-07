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
  if (node.id === 'spaces' && node.content?.mod === 'sheet-side') {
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

  const modulePath = `${folder}/pull-requests.js`;
  const moduleSource = await readTextFile(`${home}/mods/${glass}/pull-requests.js`);
  if (!moduleSource) throw new Error('Could not read the pull request mod.');
  const installed = await readTextFile(modulePath);
  if (installed !== moduleSource) await writeTextFile(modulePath, moduleSource, installed);
  if (styled !== source) await writeTextFile(path, styled, source);
}

export default class Glass extends View {
  init(_props, cx) {
    const options = props();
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
    if (this.pullRequest) return pullRequestCard(this.pullRequest);
    return div().w(0).h(0);
  }
}
