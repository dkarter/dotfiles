import { div, svg } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { closeOverlay, exec, home, openOverlay, props, settings, theme } from 'herdr';

const icon = 'mods/dotfiles-glass/pull-request.svg';
const queueIcon = 'mods/dotfiles-glass/merge-queue.svg';
const fields = 'number,title,url,state,isDraft,headRefName,reviewDecision,headRepository,updatedAt';
const refreshMs = 60_000;
const prUrl = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)$/;
const branchPullRequests = `
  query($owner: String!, $repo: String!, $branch: String!, $endCursor: String) {
    repository(owner: $owner, name: $repo) {
      pullRequests(first: 50, after: $endCursor, headRefName: $branch) {
        nodes {
          number title url state isDraft headRefName reviewDecision updatedAt
          headRepository { nameWithOwner }
          mergeQueueEntry { position }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;
let localGh;

export async function github(args, options = {}) {
  const target = { timeout: 8000, ...options };
  if (target.on) return exec('gh', args, target);
  try {
    return await exec((await localGh) || 'gh', args, target);
  } catch (error) {
    // Desktop launches may have mise but omit its shims and tool directories.
    localGh ??= exec('mise', ['which', 'gh'], { cwd: home(), timeout: 4000 })
      .then(({ code, stdout }) => (code === 0 ? stdout.trim() : ''))
      .catch(() => '');
    const binary = await localGh;
    if (!binary) {
      localGh = null;
      throw error;
    }
    return exec(binary, args, target);
  }
}

function pullRequestState(pr) {
  if (pr.state === 'OPEN') {
    if (pr.mergeQueueEntry) return 'queued';
    return pr.isDraft ? 'draft' : 'open';
  }
  return pr.state === 'MERGED' ? 'merged' : 'closed';
}

const appearances = {
  queued: ['Queued to merge', null, queueIcon],
  open: ['Open', 'ansi2', icon],
  draft: ['Draft', 'muted', icon],
  merged: ['Merged', 'ansi5', icon],
  closed: ['Closed', 'ansi1', icon],
};
const priority = Object.keys(appearances);

function appearance(pr, t) {
  const [label, color, glyph] = appearances[pullRequestState(pr)];
  return { label, color: color ? t[color] : settings().dark ? '#ffad66' : '#a34b00', glyph };
}

export function orderPullRequests(prs) {
  return [...prs].sort(
    (a, b) =>
      priority.indexOf(pullRequestState(a)) - priority.indexOf(pullRequestState(b)) ||
      (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  );
}

export function pullRequestChip(id, prs, t, activate) {
  if (!prs.length) return null;
  const primary = prs[0];
  const { label, color, glyph } = appearance(primary, t);
  // A mixed set of merged and closed PRs is only purple on the individual merged badges.
  const mixed =
    prs.length > 1 && pullRequestState(primary) === 'merged' && prs.some((pr) => pullRequestState(pr) !== 'merged');
  const summary = mixed ? 'Merged and closed' : label;
  const tint = mixed ? t.muted : color;
  const text = prs.length === 1 ? `#${primary.number}` : `${prs.length} PRs`;
  const detail = prs.map((pr) => `#${pr.number} ${appearance(pr, t).label} · ${pr.title}`).join('\n');
  return h_flex()
    .id(id)
    .h(22)
    .px(5)
    .gap(4)
    .flex_none()
    .rounded(4)
    .items_center()
    .text_size(11.5)
    .text_color(tint)
    .accessibility_label(`${text} · ${summary}`)
    .tooltip(detail)
    .when(Boolean(activate), (el) =>
      el
        .cursor_pointer()
        .hover((style) => style.bg(t.hover))
        .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
        .on_mouse_up('left', (_e, cx) => cx.stop_propagation())
        .on_click(activate),
    )
    .child(svg(glyph).size(13).text_color(tint))
    .child(text);
}

export class PullRequests {
  entries = new Map();
  refreshing = false;
  nextScan = 0;

  constructor({ related = false } = {}) {
    this.related = related;
  }

  refresh(locations, git, cx) {
    const now = Date.now();
    if (this.refreshing || now < this.nextScan) return;
    this.nextScan = now + 1000;
    const live = new Map(locations.map((location) => [location.key, location]));
    for (const key of this.entries.keys()) if (!live.has(key)) this.entries.delete(key);

    const due = [...live.values()]
      .filter(({ cwd, key }) => {
        const branch = git[key]?.branch;
        const entry = this.entries.get(key);
        return cwd && branch && branch !== '(detached)' && (entry?.branch !== branch || entry.expires <= now);
      })
      .slice(0, 4);
    if (due.length === 0) return;

    this.refreshing = true;
    cx.spawn(async (cx) => {
      try {
        await Promise.all(
          due.map(async ({ key, cwd, machine }) => {
            const branch = git[key].branch;
            const previous = this.entries.get(key);
            let prs = previous?.branch === branch ? previous.prs : [];
            try {
              prs = await this.lookup(cwd, machine, branch, prs);
            } catch {
              // Keep an existing badge through a temporary network or auth failure.
            }
            if (git[key]?.branch === branch) this.entries.set(key, { branch, prs, expires: Date.now() + refreshMs });
          }),
        );
        cx.notify();
      } finally {
        this.refreshing = false;
      }
    });
  }

  async lookup(cwd, machine, branch, previous = []) {
    const args = ['pr', 'view', '--json', fields];
    const result = await github(args, { cwd, on: machine });
    if (result.code !== 0) {
      if (/no pull requests? found|none of the git remotes/i.test(result.stderr)) return [];
      throw new Error('GitHub pull request lookup failed');
    }
    const pr = JSON.parse(result.stdout);
    const match = prUrl.exec(pr.url);
    if (!match || pr.number !== Number(match[2]) || pr.headRefName !== branch) return [];
    const repo = match[1];
    const headRepo = pr.headRepository?.nameWithOwner?.toLowerCase();
    const primary = { ...pr, repo };
    if (!this.related || !headRepo) return [primary];
    const [owner, name] = repo.split('/');
    const related = await github(
      [
        'api',
        'graphql',
        '--hostname',
        'github.com',
        '--paginate',
        '--slurp',
        '-f',
        `query=${branchPullRequests}`,
        '-f',
        `owner=${owner}`,
        '-f',
        `repo=${name}`,
        '-f',
        `branch=${branch}`,
      ],
      { cwd, on: machine },
    ).catch(() => null);
    if (related?.code !== 0) return previous.length ? previous : [primary];
    const prs = new Map([[primary.number, primary]]);
    for (const page of JSON.parse(related.stdout)) {
      for (const item of page.data?.repository?.pullRequests?.nodes ?? []) {
        if (
          item.headRepository?.nameWithOwner?.toLowerCase() === headRepo &&
          item.headRefName === branch &&
          prUrl.exec(item.url)?.[1]?.toLowerCase() === repo.toLowerCase()
        ) {
          prs.set(item.number, { ...item, repo });
        }
      }
    }
    return orderPullRequests(prs.values());
  }

  list(key, branch) {
    const entry = this.entries.get(key);
    return entry?.branch === branch ? (entry?.prs ?? []) : [];
  }

  badge(key, branch, t) {
    const [pr] = this.list(key, branch);
    if (!pr) return null;
    return pullRequestChip(`pr-${key}`, [pr], t, () =>
      openOverlay({
        mod: 'dotfiles-glass',
        kind: 'popup',
        width: 320,
        height: 108,
        props: { pullRequest: pr },
      }),
    );
  }
}

export function pullRequestCard(pr) {
  const t = theme();
  if (!prUrl.test(pr.url)) return div();
  const { label, color, glyph } = appearance(pr, t);
  const review = { APPROVED: 'Approved', CHANGES_REQUESTED: 'Changes requested', REVIEW_REQUIRED: 'Review required' };
  const button = (id, title, action) =>
    div()
      .id(id)
      .px(7)
      .py(3)
      .rounded(4)
      .text_size(11)
      .text_color(t.muted)
      .hover((el) => el.bg(t.hover).text_color(t.foreground))
      .cursor_pointer()
      .on_click(action)
      .child(title);

  return v_flex()
    .size_full()
    .p(10)
    .gap(5)
    .bg(t.surface)
    .child(div().text_size(11).text_color(t.muted).child('Pull request'))
    .child(
      h_flex()
        .items_center()
        .gap(6)
        .child(svg(glyph).size(14).flex_none().text_color(color))
        .child(div().min_w(0).truncate().text_size(13).text_color(t.foreground).tooltip(pr.title).child(pr.title)),
    )
    .child(
      h_flex()
        .items_center()
        .gap(6)
        .text_size(11)
        .child(div().flex_none().text_color(color).child(`#${pr.number} · ${label}`))
        .child(
          div()
            .min_w(0)
            .truncate()
            .text_color(t.muted)
            .child([pr.repo, review[pr.reviewDecision]].filter(Boolean).join(' · ')),
        ),
    )
    .child(
      h_flex()
        .justify_end()
        .gap(4)
        .child(
          button('copy-pr', 'Copy link', (_e, cx) => {
            cx.write_to_clipboard(pr.url);
            if (props().overlay) closeOverlay(props().overlay);
          }),
        )
        .child(
          button('open-pr', 'Open on GitHub ↗', (_e, cx) => {
            cx.open_url(pr.url);
            if (props().overlay) closeOverlay(props().overlay);
          }),
        ),
    );
}
