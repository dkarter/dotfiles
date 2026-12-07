import { div, image, svg } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { agents, checking, home, layouts, panes, run, setShared, shared, spaces, theme, window } from 'herdr';
import { github, PullRequests } from './pull-requests.js';

const countCache = 'dotfiles-agent-board.pr-counts';
const lanes = [
  ['blocked', 'Needs you', 'blocked'],
  ['working', 'Working', 'working'],
  ['review', 'In review', 'ansi2'],
  ['idle', 'Idle / done', 'done'],
];

function returnToWork(terminal) {
  const previous = shared('dotfiles-agent-board.previous-layout');
  run('layout.switch', { name: layouts().includes(previous) ? previous : 'main' });
  if (terminal) run('agent.focus', { terminal });
}

function agentsWithLocations() {
  const byPane = new Map(panes().map((pane) => [pane.pane, pane]));
  const bySpace = new Map(spaces().map((space) => [space.id, space]));
  return agents().map((agent) => {
    const pane = byPane.get(agent.pane);
    const space = bySpace.get(agent.space);
    const machine = space?.machine ?? null;
    const cwd = pane?.cwd ?? space?.folder;
    const branch = pane?.branch ?? space?.branch;
    return { agent, cwd, machine, branch, key: JSON.stringify([machine, cwd]) };
  });
}

function laneFor(agent, pr) {
  if (agent.status === 'blocked' || agent.status === 'working') return agent.status;
  return pr?.state === 'OPEN' && !pr.isDraft ? 'review' : 'idle';
}

async function githubValue(endpoint, ...args) {
  const result = await github(['api', endpoint, '--hostname', 'github.com', ...args], { cwd: home() });
  if (result.code !== 0) throw new Error('GitHub is unavailable');
  return result.stdout.trim();
}

async function prCounts() {
  const login = await githubValue('user', '--jq', '.login');
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(login)) throw new Error('GitHub account unavailable');
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const start = midnight.toISOString().replace('.000Z', 'Z');
  const queries = ['is:open', 'is:open draft:true', `is:merged merged:>=${start}`];
  return Promise.all(
    queries.map(async (query) => {
      const value = await githubValue(
        'search/issues',
        '-X',
        'GET',
        '-f',
        `q=is:pr author:${login} ${query}`,
        '-f',
        'per_page=1',
        '--jq',
        'if .incomplete_results then null else .total_count end',
      );
      if (!/^\d+$/.test(value)) throw new Error('Incomplete GitHub results');
      return Number(value);
    }),
  );
}

function button(t, id, text, action) {
  return div()
    .id(id)
    .px(9)
    .py(5)
    .rounded(5)
    .bg(t.raised)
    .text_size(12)
    .text_color(t.foreground)
    .hover((el) => el.bg(t.hover))
    .cursor_pointer()
    .on_click(action)
    .child(text);
}

function metric(t, label, value, color) {
  return v_flex()
    .flex_1()
    .min_w(120)
    .p(13)
    .gap(6)
    .rounded(8)
    .bg(t.surface)
    .child(div().text_size(11).text_color(t.muted).child(label))
    .child(
      div()
        .text_size(25)
        .font_semibold()
        .text_color(color)
        .child(String(value ?? '—')),
    );
}

function card(t, color, agent, branch, pr) {
  const title = pr?.title || agent.pane_name || agent.title || agent.tab_name || agent.program.name;
  const icon = agent.program.icon;
  const metadata = [agent.space_name, branch, agent.program.name].filter(Boolean).join(' · ');
  return h_flex()
    .items_stretch()
    .rounded(7)
    .overflow_hidden()
    .bg(t.surface)
    .child(div().w(3).flex_none().bg(color))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .p(10)
        .gap(6)
        .child(div().truncate().tooltip(metadata).text_size(11).text_color(t.muted).child(metadata))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .when(Boolean(icon), (el) =>
              el.child(
                icon &&
                  (agent.program.tint
                    ? svg(icon).size(13).flex_none().text_color(color)
                    : image(icon).size(13).flex_none()),
              ),
            )
            .child(div().min_w(0).truncate().tooltip(title).text_size(13).text_color(t.foreground).child(title)),
        )
        .child(
          h_flex()
            .gap(6)
            .child(button(t, `go-${agent.address}`, 'Go to agent', () => returnToWork(agent.address)))
            .when(Boolean(pr), (el) =>
              el.child(
                button(t, `link-${agent.address}`, `#${pr?.number}${pr?.isDraft ? ' · Draft' : ''}`, (_e, cx) =>
                  cx.open_url(pr.url),
                ),
              ),
            ),
        ),
    );
}

export class AgentBoard {
  constructor(cx) {
    if (checking()) return;
    const cached = shared(countCache);
    if (Array.isArray(cached?.counts) && cached.counts.length === 3 && cached.counts.every(Number.isSafeInteger)) {
      this.counts = cached.counts;
      this.countsAt = cached.updatedAt;
    }
    this.pullRequests = new PullRequests();
    this.nextCounts = 0;
    cx.timer.after(100, (cx) => {
      this.refreshCounts(cx);
      this.refreshCards(cx);
    });
    cx.timer.every(5000, (cx) => {
      if (!window()?.visible) return;
      this.refreshCards(cx);
      if (Date.now() >= this.nextCounts) this.refreshCounts(cx);
    });
  }

  refreshCards(cx) {
    const locations = agentsWithLocations();
    const git = Object.fromEntries(locations.map(({ key, branch }) => [key, { branch }]));
    this.pullRequests.refresh(locations, git, cx);
  }

  refreshCounts(cx) {
    if (this.loading) return;
    this.loading = true;
    this.nextCounts = Date.now() + 60_000;
    cx.spawn(async (cx) => {
      try {
        this.counts = await prCounts();
        this.countsAt = Date.now();
        setShared(countCache, { counts: this.counts, updatedAt: this.countsAt });
        this.countError = false;
      } catch {
        this.countError = true;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const cards = new Map(lanes.map(([lane]) => [lane, []]));
    for (const { agent, key, branch } of agentsWithLocations()) {
      const pr = this.pullRequests?.get(key, branch);
      cards.get(laneFor(agent, pr)).push({ agent, branch, pr });
    }
    const [open, draft, landed] = this.counts ?? [];

    return v_flex()
      .size_full()
      .p(16)
      .gap(14)
      .bg(t.canvas)
      .child(
        h_flex()
          .justify_between()
          .items_center()
          .child(div().text_size(19).font_semibold().text_color(t.foreground).child('Agent board'))
          .child(button(t, 'board-back', 'Back to terminals', () => returnToWork())),
      )
      .child(
        div()
          .text_size(11)
          .text_color(t.muted)
          .when(Boolean(this.countsAt), (el) => el.tooltip(`Last updated: ${new Date(this.countsAt).toLocaleString()}`))
          .child(
            this.countError
              ? 'My GitHub PRs · refresh unavailable'
              : this.counts
                ? 'My GitHub PRs · all repositories'
                : 'My GitHub PRs · loading',
          ),
      )
      .child(
        div()
          .flex()
          .flex_row()
          .gap(9)
          .overflow_x_scroll()
          .children([
            metric(t, 'Landed today', landed, t.ansi2),
            metric(t, 'Open PRs', open, t.foreground),
            metric(t, 'Open drafts', draft, t.muted),
            metric(t, 'Agents needing you', cards.get('blocked').length, t.blocked),
            metric(t, 'Agents working', cards.get('working').length, t.working),
          ]),
      )
      .child(
        div()
          .flex()
          .flex_row()
          .items_stretch()
          .flex_1()
          .min_h(0)
          .gap(10)
          .overflow_x_scroll()
          .children(
            lanes.map(([key, title, color]) => {
              const items = cards.get(key);
              return v_flex()
                .flex_1()
                .min_w(180)
                .min_h(0)
                .gap(7)
                .child(div().text_size(12).font_semibold().text_color(t[color]).child(`${title} · ${items.length}`))
                .child(
                  v_flex()
                    .flex_1()
                    .min_h(0)
                    .gap(7)
                    .overflow_y_scrollbar()
                    .children(items.map(({ agent, branch, pr }) => card(t, t[color], agent, branch, pr))),
                );
            }),
          ),
      );
  }
}
