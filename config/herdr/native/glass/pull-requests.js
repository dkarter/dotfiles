import { div, svg } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { closeOverlay, exec, home, openOverlay, props, theme } from 'herdr';

const icon = 'mods/dotfiles-glass/pull-request.svg';
const fields = 'number,title,url,state,isDraft,headRefName,baseRefName,reviewDecision';
const refreshMs = 60_000;
const prUrl = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)$/;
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

function appearance(pr, t) {
  if (pr.state === 'MERGED') return ['Merged', t.ansi5];
  if (pr.state === 'CLOSED') return ['Closed', t.ansi1];
  if (pr.isDraft) return ['Draft', t.muted];
  return ['Open', t.ansi2];
}

export class PullRequests {
  entries = new Map();
  refreshing = false;
  nextScan = 0;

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
            let pr = previous?.branch === branch ? previous.pr : null;
            try {
              pr = await this.lookup(cwd, machine, branch);
            } catch {
              // Keep an existing badge through a temporary network or auth failure.
            }
            if (git[key]?.branch === branch) this.entries.set(key, { branch, pr, expires: Date.now() + refreshMs });
          }),
        );
        cx.notify();
      } finally {
        this.refreshing = false;
      }
    });
  }

  async lookup(cwd, machine, branch) {
    const args = ['pr', 'view', '--json', fields];
    const result = await github(args, { cwd, on: machine });
    if (result.code !== 0) {
      if (/no pull requests? found|none of the git remotes/i.test(result.stderr)) return null;
      throw new Error('GitHub pull request lookup failed');
    }
    const pr = JSON.parse(result.stdout);
    const match = prUrl.exec(pr.url);
    if (!match || pr.number !== Number(match[2]) || pr.headRefName !== branch) return null;
    return { ...pr, repo: match[1] };
  }

  get(key, branch) {
    const entry = this.entries.get(key);
    return entry?.branch === branch ? entry?.pr : null;
  }

  badge(key, branch, t) {
    const pr = this.get(key, branch);
    if (!pr) return null;
    const [state, color] = appearance(pr, t);
    const label = `Pull request #${pr.number} · ${state}`;
    return h_flex()
      .id(`pr-${key}`)
      .h(22)
      .px(4)
      .gap(3)
      .flex_none()
      .items_center()
      .rounded(4)
      .text_size(11.5)
      .text_color(color)
      .cursor_pointer()
      .hover((el) => el.bg(t.raised))
      .accessibility_label(label)
      .tooltip(`${label}: ${pr.title}`)
      .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
      .on_mouse_up('left', (_e, cx) => cx.stop_propagation())
      .on_click(() =>
        openOverlay({
          mod: 'dotfiles-glass',
          kind: 'popup',
          width: 320,
          height: 108,
          props: { pullRequest: pr },
        }),
      )
      .child(svg(icon).size(13))
      .child(`#${pr.number}`);
  }
}

export function pullRequestCard(pr) {
  const t = theme();
  if (!prUrl.test(pr.url)) return div();
  const [state, color] = appearance(pr, t);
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
        .child(svg(icon).size(14).flex_none().text_color(color))
        .child(div().min_w(0).truncate().text_size(13).text_color(t.foreground).tooltip(pr.title).child(pr.title)),
    )
    .child(
      h_flex()
        .items_center()
        .gap(6)
        .text_size(11)
        .child(div().flex_none().text_color(color).child(`#${pr.number} · ${state}`))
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
