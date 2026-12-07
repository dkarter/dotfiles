import { div, PathBuilder } from 'gpui-kit';
import { h_flex, Input, InputState, ScrollHandle, v_flex } from 'gpui-base';
import {
  agents,
  checking,
  layouts,
  nextCommand,
  notify,
  panes,
  run,
  setShared,
  shared,
  spaces,
  theme,
  window as herdrWindow,
} from 'herdr';
import {
  currentViewer,
  fetchStats,
  findOwner,
  isWorkday,
  landingPeriods,
  listOwners,
  normalizeOwners,
  ownersKey,
  ownerScope,
  readStats,
  saveStats,
  statsLinks,
} from './board-stats.js';
import { WorktreeTickets } from './board-tickets.js';
import { pullRequestChip, PullRequests } from './pull-requests.js';
import { agentGlyph } from './space-activity.js';

const lanes = [
  ['blocked', 'Needs you', 'blocked'],
  ['working', 'Working', 'working'],
  ['review', 'In review', 'ansi2'],
  ['idle', 'Idle / done', 'done'],
];
const statsHiddenKey = 'dotfiles-agent-board.stats-hidden';
const statKeys = [
  'open',
  'draft',
  'today',
  'yesterday',
  'lastWeek',
  'trend',
  'history',
  'averageMerged',
  'averageOpened',
];
const bindings = {
  h: 'left',
  arrowleft: 'left',
  left: 'left',
  j: 'down',
  arrowdown: 'down',
  down: 'down',
  k: 'up',
  arrowup: 'up',
  up: 'up',
  l: 'right',
  arrowright: 'right',
  right: 'right',
  o: 'agent',
  p: 'pr',
  t: 'ticket',
  f: 'filters',
  r: 'refresh',
  s: 'stats',
  a: 'add',
  enter: 'accept',
  escape: 'back',
  space: 'toggle',
  ' ': 'toggle',
  ...Object.fromEntries(statKeys.map((key, index) => [String(index + 1), `stat:${key}`])),
};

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

function laneFor(agent, prs) {
  if (agent.status === 'blocked' || agent.status === 'working') return agent.status;
  return prs.some((pr) => pr.state === 'OPEN' && !pr.isDraft) ? 'review' : 'idle';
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

function statsTile(t, label, link, minWidth) {
  return v_flex()
    .id(`board-stat-${label}`)
    .flex_1()
    .min_w(minWidth)
    .p(13)
    .gap(6)
    .rounded(8)
    .bg(t.surface)
    .when(Boolean(link), (el) =>
      el
        .cursor_pointer()
        .hover((style) => style.bg(t.hover))
        .accessibility_label(`${label}: view PRs on GitHub`)
        .tooltip(`${label}: view PRs on GitHub (${statKeys.indexOf(link.key) + 1})`)
        .on_click((_e, cx) => cx.open_url(link.url)),
    )
    .child(
      h_flex()
        .justify_between()
        .gap(4)
        .items_center()
        .child(div().text_size(11).text_color(t.muted).child(label))
        .when(Boolean(link), (el) => el.child(div().text_size(10).text_color(t.muted).child('↗'))),
    );
}

function statsDetail(t, text, color, url) {
  return div()
    .id(`board-stat-detail-${text}`)
    .text_size(10)
    .text_color(color)
    .when(Boolean(url), (el) =>
      el
        .cursor_pointer()
        .tooltip(`View ${text} on GitHub`)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          cx.open_url(url);
        }),
    )
    .child(text);
}

function metric(t, label, value, color, link, detail) {
  return statsTile(t, label, link, 120)
    .child(
      div()
        .text_size(25)
        .font_semibold()
        .text_color(color)
        .child(String(value ?? '—')),
    )
    .when(Boolean(detail), (el) => el.child(statsDetail(t, detail, link?.opened ? t.accent : t.muted, link?.opened)));
}

function chartLegend(t, link) {
  return h_flex()
    .gap(8)
    .child(statsDetail(t, 'Opened PRs', t.accent, link?.opened))
    .child(statsDetail(t, 'Merged PRs', t.ansi2, link?.url));
}

function trendChart(t, data, link) {
  const trend = data ?? landingPeriods().trend.map((date) => ({ date, opened: 0, landed: 0 }));
  const peak = Math.max(1, ...trend.flatMap(({ opened, landed }) => [opened, landed]));
  const bar = (date, series, value, color) =>
    div()
      .id(`${date}-${series}`)
      .w(5)
      .rounded(2)
      .bg(color)
      .h(Math.max(2, (27 * value) / peak))
      .transition('height', { duration: 220 });
  return statsTile(t, 'Last 7 days', link, 190)
    .child(
      h_flex()
        .justify_between()
        .items_end()
        .children(
          trend.map(({ date, opened, landed }) =>
            v_flex()
              .id(`trend-${date}`)
              .items_center()
              .gap(3)
              .tooltip(data ? `${date}: ${opened} opened, ${landed} landed` : 'No history loaded')
              .child(
                h_flex()
                  .h(28)
                  .items_end()
                  .gap(2)
                  .child(bar(date, 'opened', opened, data ? t.accent : t.border))
                  .child(bar(date, 'landed', landed, data ? t.ansi2 : t.border)),
              )
              .child(
                div()
                  .text_size(9)
                  .text_color(t.muted)
                  .child(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${date}T00:00:00`).getDay()]),
              ),
          ),
        ),
    )
    .child(data ? chartLegend(t, link) : div().text_size(10).text_color(t.muted).child('No history loaded'));
}

function historyChart(t, data, link) {
  const tile = statsTile(t, 'Last 28 days', link, 170);
  if (!data?.length) return tile.child(div().text_size(10).text_color(t.muted).child('No history loaded'));
  const peak = Math.max(1, ...data.flatMap(({ opened, landed }) => [opened, landed]));
  const step = Math.ceil(peak / 2);
  const ceiling = 2 * step;
  const line = (key, color) => {
    const points = data.map((day, index) => [
      `${2 + (96 * index) / (data.length - 1)}%`,
      `${92 - (84 * day[key]) / ceiling}%`,
    ]);
    const path = PathBuilder.stroke(1.5).add_polygon(points, false).build();
    return globalThis.window.paint_path(path, color).absolute().top(0).left(0).size_full();
  };
  return tile
    .child(div().text_size(9).text_color(t.muted).child('PRs / day'))
    .child(
      h_flex()
        .gap(5)
        .h(43)
        .items_stretch()
        .child(
          v_flex()
            .flex_none()
            .items_end()
            .justify_between()
            .text_size(9)
            .text_color(t.muted)
            .children([ceiling, step, 0].map((value) => div().child(String(value)))),
        )
        .child(
          div()
            .relative()
            .flex_1()
            .min_w(0)
            .child(div().absolute().left(0).right(0).top('50%').h(1).bg(t.border))
            .child(line('opened', t.accent))
            .child(line('landed', t.ansi2)),
        ),
    )
    .child(chartLegend(t, link));
}

function dailyAverage(history, key) {
  const workdays = history?.filter(({ date }) => isWorkday(date));
  if (!workdays?.length) return undefined;
  return (workdays.reduce((total, day) => total + day[key], 0) / workdays.length).toFixed(1);
}

function card(t, { agent, branch, prs, ticket }, selected, select) {
  const { address, program } = agent;
  const title = agent.pane_name || agent.title || agent.tab_name || prs[0]?.title || program.name;
  const metadata = [agent.space_name, branch].filter(Boolean).join(' · ');
  return v_flex()
    .id(`board-card-${address}`)
    .flex_none()
    .p(10)
    .gap(8)
    .rounded(10)
    .border_1()
    .border_color(selected ? t.accent : t.border)
    .bg(selected ? t.selected : t.raised)
    .on_click(select)
    .child(
      h_flex()
        .items_center()
        .gap(8)
        .child(
          h_flex()
            .size(26)
            .flex_none()
            .justify_center()
            .rounded(6)
            .bg(t.surface)
            .tooltip(program.name)
            .child(agentGlyph(program, t, 14)),
        )
        .child(
          v_flex()
            .min_w(0)
            .flex_1()
            .gap(2)
            .child(
              h_flex()
                .items_center()
                .gap(6)
                .child(
                  div()
                    .size(6)
                    .flex_none()
                    .rounded(3)
                    .bg(t[agent.status] ?? t.dim)
                    .tooltip(agent.status),
                )
                .child(
                  div()
                    .min_w(0)
                    .truncate()
                    .tooltip(title)
                    .text_size(13)
                    .font_semibold()
                    .text_color(t.foreground)
                    .child(title),
                ),
            )
            .child(div().truncate().tooltip(metadata).text_size(11).text_color(t.muted).child(metadata)),
        )
        .child(
          button(t, `go-${address}`, '↗', (_e, cx) => {
            cx.stop_propagation();
            returnToWork(address);
          })
            .flex_none()
            .accessibility_label('Open agent')
            .tooltip('Open agent (o)'),
        ),
    )
    .when(Boolean(prs.length || ticket), (el) =>
      el.child(
        h_flex()
          .items_center()
          .gap(6)
          .flex_wrap()
          .pl(34)
          .when(prs.length > 0, (row) =>
            row.child(pullRequestChip(`board-pr-${address}`, prs, t, (_e, cx) => cx.open_url(prs[0].url))),
          )
          .when(Boolean(ticket), (row) =>
            row.child(
              button(t, `ticket-${address}`, ticket.label, (_e, cx) => cx.open_url(ticket.url)).tooltip(
                'Open HWT ticket (t)',
              ),
            ),
          ),
      ),
    );
}

export class AgentBoard {
  constructor(cx) {
    this.handle = cx.focus_handle();
    this.horizontal = ScrollHandle.new();
    this.scrolls = lanes.map(() => ScrollHandle.new());
    this.ownerScroll = ScrollHandle.new();
    this.owners = normalizeOwners(shared(ownersKey));
    this.statsHidden = shared(statsHiddenKey) === true;
    this.pullRequests = new PullRequests({ related: true });
    this.tickets = new WorktreeTickets();
    this.request = 0;
    if (checking()) return;
    this.nextCounts = 0;
    cx.timer.after(100, (cx) => {
      this.handle.focus();
      if (!this.statsHidden) this.refreshCounts(cx);
      this.refreshCards(cx);
    });
    cx.timer.every(5000, (cx) => {
      if (!herdrWindow()?.visible) return;
      this.refreshCards(cx);
      if (!this.statsHidden && Date.now() >= this.nextCounts) this.refreshCounts(cx);
    });
    cx.spawn(async (cx) => {
      for (;;) this.dispatch(await nextCommand(), cx);
    });
  }

  refreshCards(cx) {
    const locations = agentsWithLocations();
    const git = Object.fromEntries(locations.map(({ key, branch }) => [key, { branch }]));
    this.pullRequests.refresh(locations, git, cx);
    this.tickets.refresh(locations, cx);
  }

  refreshCounts(cx) {
    if (this.loading) return;
    this.loading = true;
    this.nextCounts = Date.now() + 60_000;
    const owners = this.owners;
    const request = ++this.request;
    cx.spawn(async (cx) => {
      try {
        const viewer = await currentViewer();
        if (request !== this.request) return;
        if (viewer.name !== this.viewer?.name) {
          this.viewer = viewer;
          this.options = null;
        }
        this.counts = readStats(viewer, owners);
        cx.notify();
        const result = await fetchStats(viewer, owners);
        if (request === this.request) {
          saveStats(viewer, owners, result);
          this.counts = result;
          this.countError = false;
        }
      } catch (error) {
        if (request === this.request) this.countError = error.message;
      } finally {
        if (request === this.request) {
          this.loading = false;
          cx.notify();
        }
      }
    });
  }

  cards() {
    const cards = lanes.map(() => []);
    for (const { agent, branch, key } of agentsWithLocations()) {
      const prs = this.pullRequests.list(key, branch);
      const lane = lanes.findIndex(([kind]) => kind === laneFor(agent, prs));
      cards[lane].push({ agent, branch, prs, ticket: this.tickets.get(key) });
    }
    return cards.map((items) =>
      items.sort(({ agent: a }, { agent: b }) => b.seq - a.seq || (b.since ?? 0) - (a.since ?? 0)),
    );
  }

  position(cards) {
    if (this.selection?.address) {
      for (const [lane, items] of cards.entries()) {
        const row = items.findIndex(({ agent }) => agent.address === this.selection.address);
        if (row >= 0) return { lane, row };
      }
    }
    const lane =
      this.selection?.lane ??
      Math.max(
        0,
        cards.findIndex((items) => items.length),
      );
    return { lane, row: Math.max(0, Math.min(this.selection?.row ?? 0, cards[lane].length - 1)) };
  }

  select(cards, lane, row, cx) {
    const index = Math.max(0, Math.min(row, cards[lane].length - 1));
    this.selection = { lane, row: index, address: cards[lane][index]?.agent.address };
    this.horizontal.scroll_to_item(lane);
    if (cards[lane].length) this.scrolls[lane].scroll_to_item(index);
    cx.notify();
  }

  dispatch(action, cx) {
    if (action === 'focus') return this.handle.focus();
    if (this.filter) return this.filterAction(action, cx);
    if (action === 'stats') {
      this.statsHidden = !this.statsHidden;
      setShared(statsHiddenKey, this.statsHidden);
      if (!this.statsHidden && Date.now() >= this.nextCounts) this.refreshCounts(cx);
      return cx.notify();
    }
    if (action.startsWith('stat:')) {
      const url = !this.statsHidden && statsLinks(this.viewer, this.owners)[action.slice(5)];
      if (url) cx.open_url(url);
      return;
    }
    if (action === 'filters') return this.openFilters(cx);
    if (action === 'back') return returnToWork();
    if (action === 'refresh') {
      if (!this.statsHidden) this.refreshCounts(cx);
      this.refreshCards(cx);
      return cx.notify();
    }
    const cards = this.cards();
    const { lane, row } = this.position(cards);
    if (action === 'left' || action === 'right') {
      const next = Math.max(0, Math.min(lanes.length - 1, lane + (action === 'left' ? -1 : 1)));
      return this.select(cards, next, row, cx);
    }
    if (action === 'up' || action === 'down') return this.select(cards, lane, row + (action === 'up' ? -1 : 1), cx);
    const selected = cards[lane][row];
    if (!selected) return;
    if (action === 'agent' || action === 'accept') return returnToWork(selected.agent.address);
    if (action === 'pr' || action === 'ticket') {
      const link = (action === 'pr' ? selected.prs[0] : selected.ticket)?.url;
      if (link) cx.open_url(link);
      else
        notify({
          title: 'Agent board',
          body: action === 'pr' ? 'No PR for this branch.' : 'No HWT ticket link for this worktree.',
        });
    }
  }

  openFilters(cx) {
    if (this.filter) return;
    const filter = {
      selected: new Map(this.owners.map((owner) => [owner.name.toLowerCase(), owner])),
      initialOwners: this.owners,
      index: 0,
    };
    this.filter = filter;
    this.ownerScroll.scroll_to_item(0);
    this.handle.focus();
    if (this.options) return cx.notify();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const viewer = this.viewer ?? (await currentViewer());
        const options = await listOwners(viewer);
        if (this.filter !== filter) return;
        const focusedOwner = this.filterRows()[filter.index];
        this.options = normalizeOwners([...options, ...this.owners]);
        filter.index = Math.max(
          0,
          this.filterRows().findIndex((owner) => owner?.name === focusedOwner?.name),
        );
      } catch {
        if (this.filter === filter) filter.error = 'GitHub owners unavailable. Add an owner by name.';
      }
      cx.notify();
    });
  }

  filterRows() {
    return [null, ...normalizeOwners([...(this.options ?? []), ...this.filter.initialOwners])];
  }

  filterAction(action, cx) {
    const filter = this.filter;
    if (filter.input) {
      if (action === 'back') {
        filter.input.blur();
        filter.input.release();
        filter.input = null;
        this.handle.focus();
        cx.notify();
      }
      return;
    }
    const rows = this.filterRows();
    if (action === 'up' || action === 'down') {
      filter.index = (filter.index + (action === 'up' ? rows.length - 1 : 1)) % rows.length;
      this.ownerScroll.scroll_to_item(filter.index);
    } else if (action === 'toggle') {
      const owner = rows[filter.index];
      if (owner === undefined) return;
      if (owner === null) filter.selected.clear();
      else {
        const id = owner.name.toLowerCase();
        if (filter.selected.has(id)) filter.selected.delete(id);
        else if (filter.selected.size < 16) filter.selected.set(id, owner);
        else filter.error = 'Select up to 16 owners.';
      }
    } else if (action === 'add') {
      filter.input = InputState.new({ placeholder: 'GitHub username or organization' });
      filter.input.on('submit', (_e, cx) => this.addOwner(cx));
      filter.input.focus();
    } else if (action === 'back') {
      this.filter = null;
      this.handle.focus();
    } else if (action === 'accept' || action === 'apply') {
      const owners = normalizeOwners([...filter.selected.values()]);
      this.filter = null;
      this.handle.focus();
      if (ownerScope(owners) === ownerScope(this.owners)) return cx.notify();
      this.owners = owners;
      this.counts = this.viewer && readStats(this.viewer, owners);
      this.countError = false;
      this.loading = false;
      this.nextCounts = 0;
      setShared(ownersKey, owners);
      if (!this.statsHidden) this.refreshCounts(cx);
    }
    cx.notify();
  }

  addOwner(cx) {
    const filter = this.filter;
    const input = filter.input;
    const name = input.value().trim();
    if (!name || filter.adding) return;
    if (filter.selected.size >= 16) {
      filter.error = 'Select up to 16 owners.';
      return cx.notify();
    }
    filter.adding = true;
    cx.spawn(async (cx) => {
      try {
        const owner = await findOwner(name);
        if (this.filter !== filter || filter.input !== input) return;
        filter.selected.set(owner.name.toLowerCase(), owner);
        this.options = normalizeOwners([...(this.options ?? []), owner]);
        filter.error = '';
        this.filterAction('back', cx);
      } catch (error) {
        filter.error = String(error);
      } finally {
        filter.adding = false;
        cx.notify();
      }
    });
  }

  filterView(t) {
    const filter = this.filter;
    const rows = this.filterRows();
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(14)
      .gap(9)
      .rounded(9)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .child(div().text_size(16).font_semibold().text_color(t.foreground).child('GitHub owners'))
      .child(
        div().text_size(12).text_color(t.muted).child('Stats count your PRs in the selected owners’ repositories.'),
      )
      .when(Boolean(filter.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(filter.error)))
      .when(Boolean(filter.input), (el) =>
        el.child(
          Input.new(filter.input).h(34).px(8).rounded(5).border_1().border_color(t.accent).text_color(t.foreground),
        ),
      )
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .gap(3)
          .overflow_y_scrollbar()
          .track_scroll(this.ownerScroll)
          .children(
            rows.map((owner, index) => {
              const active = owner ? filter.selected.has(owner.name.toLowerCase()) : filter.selected.size === 0;
              return h_flex()
                .id(`board-owner-${owner?.name ?? 'all'}`)
                .h(32)
                .flex_none()
                .items_center()
                .gap(8)
                .px(8)
                .rounded(5)
                .when(index === filter.index, (el) => el.bg(t.selected))
                .hover((el) => el.bg(t.hover))
                .cursor_pointer()
                .on_click((_e, cx) => {
                  filter.index = index;
                  this.filterAction('toggle', cx);
                })
                .child(
                  div()
                    .w(15)
                    .text_color(active ? t.ansi2 : t.muted)
                    .child(active ? '✓' : '○'),
                )
                .child(
                  div()
                    .text_size(13)
                    .text_color(t.foreground)
                    .child(owner?.name ?? 'All repositories'),
                );
            }),
          ),
      )
      .child(
        h_flex()
          .gap(7)
          .child(button(t, 'board-owner-add', 'Add owner (a)', (_e, cx) => this.filterAction('add', cx)))
          .child(button(t, 'board-owner-apply', 'Apply (Enter)', (_e, cx) => this.filterAction('apply', cx)))
          .child(button(t, 'board-owner-cancel', 'Cancel (Esc)', (_e, cx) => this.filterAction('back', cx))),
      )
      .child(div().text_size(11).text_color(t.muted).child('j/k or ↑/↓ move · Space toggles the selected owner'));
  }

  statsView(t) {
    const stats = this.counts;
    const history = stats?.today?.date === landingPeriods().today ? stats : null;
    const links = statsLinks(this.viewer, this.owners);
    const link = (key) => (links[key] ? { key, url: links[key], opened: links.opened?.[key] } : null);
    const scope = this.owners.map(({ name }) => name).join(', ') || 'all repositories';
    const suffix = this.countError ? ` · ${this.countError}` : this.loading ? ' · refreshing' : '';
    const metricPeriod = (label, key) => {
      const value = history?.[key];
      return metric(
        t,
        label,
        value?.landed,
        t.ansi2,
        link(key),
        Number.isSafeInteger(value?.opened) ? `${value.opened} opened` : undefined,
      );
    };
    return v_flex()
      .gap(7)
      .flex_none()
      .child(
        div()
          .text_size(11)
          .text_color(t.muted)
          .when(Boolean(stats?.updatedAt), (el) =>
            el.tooltip(`Last updated: ${new Date(stats.updatedAt).toLocaleString()}`),
          )
          .child(`My GitHub PRs · ${scope}${suffix}`),
      )
      .child(
        div()
          .flex()
          .flex_row()
          .flex_wrap()
          .gap(9)
          .children([
            metric(t, 'Open PRs', stats?.open, t.foreground, link('open')),
            metric(t, 'Open drafts', stats?.draft, t.muted, link('draft')),
            metricPeriod('Landed today', 'today'),
            metricPeriod('Landed yesterday', 'yesterday'),
            metricPeriod('Landed last week', 'lastWeek'),
            trendChart(t, history?.trend, link('trend')),
            historyChart(t, history?.history, link('history')),
            metric(
              t,
              'Avg merged / workday',
              dailyAverage(history?.history, 'landed'),
              t.ansi2,
              link('averageMerged'),
              'Mon–Thu · Last 28 days',
            ),
            metric(
              t,
              'Avg opened / workday',
              dailyAverage(history?.history, 'opened'),
              t.accent,
              link('averageOpened'),
              'Mon–Thu · Last 28 days',
            ),
          ]),
      );
  }

  laneView(t, cards) {
    const selected = this.position(cards);
    return div()
      .flex()
      .flex_row()
      .items_stretch()
      .flex_1()
      .min_h(0)
      .gap(12)
      .overflow_x_scroll()
      .track_scroll(this.horizontal)
      .children(
        lanes.map(([key, name, color], lane) => {
          const items = cards[lane];
          const active = selected.lane === lane;
          return v_flex()
            .id(`board-lane-${key}`)
            .flex_1()
            .min_w(200)
            .min_h(0)
            .rounded(9)
            .border_1()
            .border_color(active ? t.accent : t.border)
            .bg(t.surface)
            .child(
              h_flex()
                .h(32)
                .flex_none()
                .items_center()
                .gap(7)
                .mx(7)
                .mt(7)
                .px(8)
                .rounded(6)
                .bg(t.raised)
                .child(div().size(6).rounded(3).bg(t[color]))
                .child(div().flex_1().text_size(12).font_semibold().text_color(t.foreground).child(name))
                .child(
                  div()
                    .px(6)
                    .py(2)
                    .rounded(4)
                    .bg(t.surface)
                    .text_size(11)
                    .text_color(t.muted)
                    .child(String(items.length)),
                ),
            )
            .child(
              v_flex()
                .flex_1()
                .min_h(0)
                .p(8)
                .gap(7)
                .overflow_y_scrollbar()
                .track_scroll(this.scrolls[lane])
                .when(!items.length, (el) => el.child(div().p(7).text_size(11).text_color(t.dim).child('No agents')))
                .children(
                  items.map((item, row) =>
                    card(t, item, active && row === selected.row, (_e, cx) => {
                      this.handle.focus();
                      this.select(cards, lane, row, cx);
                    }),
                  ),
                ),
            );
        }),
      );
  }

  render() {
    const t = theme();
    const root = v_flex()
      .id('agent-board-view')
      .track_focus(this.handle)
      .size_full()
      .p(16)
      .gap(12)
      .bg(t.canvas)
      .on_key_down((event, cx) => {
        if (event.modifiers.platform || event.modifiers.alt || event.modifiers.control) return;
        const action = bindings[event.key.toLowerCase()];
        if (!action || (this.filter?.input && action !== 'back')) return;
        cx.stop_propagation();
        this.dispatch(action, cx);
      })
      .child(
        h_flex()
          .justify_between()
          .items_center()
          .child(div().text_size(19).font_semibold().text_color(t.foreground).child('Agent board'))
          .child(
            h_flex()
              .gap(6)
              .child(
                button(t, 'board-stats', this.statsHidden ? 'Show stats (s)' : 'Hide stats (s)', (_e, cx) =>
                  this.dispatch('stats', cx),
                ),
              )
              .child(button(t, 'board-filters', 'PR filters (f)', (_e, cx) => this.openFilters(cx)))
              .child(button(t, 'board-back', 'Back to terminals', () => returnToWork())),
          ),
      );
    if (this.filter) return root.child(this.filterView(t));
    return root
      .when(!this.statsHidden, (el) => el.child(this.statsView(t)))
      .child(this.laneView(t, this.cards()))
      .child(
        div()
          .text_size(11)
          .text_color(t.muted)
          .child(
            `h/l lanes · j/k cards · o agent · p PR · t ticket · f filters · s stats${this.statsHidden ? '' : ' · 1–9 open stats'} · r refresh · Esc back`,
          ),
      );
  }
}
