import {
  appHome,
  exec,
  focused,
  home,
  notify,
  openOverlay,
  panes,
  readTextFile,
  run,
  setShared,
  shared,
  spaces,
} from 'herdr';

const repoPattern = /^[a-z0-9][a-z0-9-]*\/[a-z0-9_][\w.-]*$/i;
const prPattern = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)$/;
const focusKey = 'dotfiles.spaces.focus';
const foldKey = 'dotfiles.spaces.folded';
let ghBinary;

async function command(program, args, options) {
  const result = await exec(program, args, { timeout: 30_000, ...options });
  if (result.code !== 0) throw new Error(result.stderr.trim() || `${program} exited with status ${result.code}`);
  return result.stdout.trim();
}

async function gh(args, options) {
  if (options.on) return command('gh', args, options);
  if (!ghBinary) {
    try {
      await exec('gh', ['--version'], { cwd: home() });
      ghBinary = 'gh';
    } catch {
      ghBinary = await command('mise', ['which', 'gh'], { cwd: home() });
    }
  }
  return command(ghBinary, args, options);
}

function activeSpace() {
  return spaces().find((space) => space.id === focused()?.space);
}

function checkoutOptions() {
  const space = activeSpace();
  return { cwd: focused()?.cwd || space?.folder, on: space?.machine };
}

export async function pullRequestOrRepoUrl() {
  const options = checkoutOptions();
  if (!options.cwd) throw new Error('Focus a checkout first.');
  const branch = await command('git', ['branch', '--show-current'], options);
  if (branch) {
    try {
      const pr = JSON.parse(await gh(['pr', 'view', '--json', 'url,headRefName'], options));
      if (pr.headRefName === branch && pr.url) return pr.url;
    } catch (error) {
      if (!/no pull requests? found/i.test(String(error))) throw error;
    }
  }
  return gh(['repo', 'view', '--json', 'url', '--jq', '.url'], options);
}

function openHere(folder, machine, args = {}) {
  const activePanes = panes();
  const existing = spaces().find(
    (space) =>
      (space.machine ?? null) === (machine ?? null) &&
      (space.folder === folder ||
        activePanes.some((pane) => pane.cwd === folder && space.tabs.some((tab) => tab.id === pane.tab))),
  );
  if (existing && args.argv) run('tab.new', { ...args, space: existing.id, folder });
  else if (existing) run('space.select', { id: existing.id });
  else run('space.new', { ...args, folder, machine: machine ?? '' });
}

export async function devDirectoryRows() {
  const root = `${home()}/dev`;
  // Use the same depth and search roots as the Television dev-dirs channel.
  const output = await command(
    'sh',
    [
      '-c',
      'PATH="$PATH:$HOME/.local/share/mise/shims"; export PATH; exec fd "$@"',
      'fd',
      '-t',
      'd',
      '--max-depth',
      '1',
      '-0',
      '.',
      root,
      `${root}/forks`,
      `${root}/learning`,
    ],
    { cwd: home() },
  );
  return output
    .split('\0')
    .filter(Boolean)
    .map((path) => {
      const folder = path.replace(/\/$/, '');
      return {
        label: folder.slice(root.length + 1),
        icon: 'folder',
        go: async () => {
          const result = await exec('pwd', ['-P'], { cwd: folder });
          if (result.code !== 0) throw new Error(result.stderr.trim() || `Could not open ${folder}.`);
          openHere(result.stdout.replace(/\n$/, ''), null);
        },
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

async function worktree(action) {
  const space = activeSpace();
  if (!space) throw new Error('Select a space first.');
  const cloned = await readTextFile(`${appHome()}/mods/dotfiles-worktree/main.js`);
  openOverlay({
    mod: cloned ? 'dotfiles-worktree' : 'worktree',
    kind: 'dialog',
    width: 560,
    height: action === 'open' ? 480 : 310,
    props: { space: space.id, folder: focused()?.cwd || space.folder, action },
  });
}

export function openWorktreeWorkflow(allowTicket, agent) {
  const space = activeSpace();
  const { cwd, on } = checkoutOptions();
  if (!space || !cwd) throw new Error('Open a repository first.');
  if (on) throw new Error('Open a local repository to use the HWT worktree workflow.');

  const app = appHome();
  const argv = ['zsh', `${app}/mods/dotfiles-palette/worktree-workflow.zsh`, app, String(allowTicket)];
  if (agent) argv.push(JSON.stringify(agent.run));
  run('tab.new', { space: space.id, folder: cwd, name: 'New worktree', argv });
}

function githubRepo(url) {
  return url.match(
    /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[/:])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i,
  )?.[1];
}

async function openRepository(repository, fork) {
  if (!repoPattern.test(repository)) throw new Error('Enter an owner/repository such as dkarter/hwt.');
  const root = `${home()}/dev${fork ? '/forks' : ''}`;
  const [, name] = repository.split('/');
  const folder = `${root}/${name}`;
  await command('mkdir', ['-p', root], { cwd: home() });
  const target = fork ? `${await gh(['api', 'user', '--jq', '.login'], { cwd: root })}/${name}` : repository;
  const exists = await exec('git', ['-C', folder, 'rev-parse', '--show-toplevel'], { cwd: home() });
  if (exists.code === 0 && exists.stdout.trim() === folder) {
    const origin = await command('git', ['remote', 'get-url', '--', 'origin'], { cwd: folder });
    if (githubRepo(origin)?.toLowerCase() !== target.toLowerCase())
      throw new Error(`${folder} is already used by another repository.`);
  } else {
    if (fork) await gh(['repo', 'fork', repository, '--clone=false', '--remote=false'], { cwd: root });
    await gh(['repo', 'clone', target, folder], { cwd: root, timeout: 120_000 });
  }
  openHere(folder, null);
}

async function worktreePath(branch, options) {
  const normalized = await command('git', ['check-ref-format', '--branch', branch], options);
  if (normalized !== branch || branch.startsWith('-')) throw new Error('Enter a literal branch name.');
  const top = await command('git', ['rev-parse', '--show-toplevel'], options);
  const output = await command('git', ['worktree', 'list', '--porcelain', '-z'], options);
  const checkouts = output.split('\0\0').map((record) => record.split('\0'));
  const existing = checkouts.find((record) => record.includes(`branch refs/heads/${branch}`));
  if (existing) return { folder: existing[0].slice(9), exists: true };

  const primary = checkouts[0]?.[0]?.slice(9) || top;
  const settings = JSON.parse((await readTextFile(`${appHome()}/settings.json`)) || '{}');
  const targetHome = options.on ? await command('pwd', [], { on: options.on }) : home();
  const configured = settings.worktrees?.directory || '~/.herdr/worktrees';
  const root = configured === '~' ? targetHome : configured.replace(/^~\//, `${targetHome}/`);
  const slug = branch.replace(/[^A-Za-z0-9._-]/g, '-');
  return { folder: `${root}/${primary.split('/').at(-1)}/${slug}`, exists: false };
}

async function checkoutWorktree(selector, review = false) {
  const options = checkoutOptions();
  const locator = prPattern.exec(selector);
  if (locator && !options.on) {
    const candidate = `${home()}/dev/${locator[1].split('/')[1]}`;
    const checkout = await exec('git', ['-C', candidate, 'rev-parse', '--show-toplevel'], { cwd: home() });
    if (checkout.code === 0) options.cwd = checkout.stdout.trim();
  }
  if (!options.cwd) throw new Error('Open a repository first.');

  let branch = selector;
  let ref = `refs/remotes/origin/${branch}`;
  let reviewBaseRef;
  const isPr = locator || /^\d+$/.test(selector) || review;
  if (isPr) {
    const pr = JSON.parse(
      await gh(['pr', 'view', '--json', 'number,headRefName,headRefOid,baseRefName,url', '--', selector], options),
    );
    const repo = prPattern.exec(pr.url)?.[1];
    if (!repo || !/^[a-f0-9]{40}$/i.test(pr.headRefOid) || !Number.isInteger(pr.number))
      throw new Error('GitHub returned invalid PR details.');
    branch = pr.headRefName;
    const remotes = (await command('git', ['remote'], options)).split('\n').filter(Boolean);
    const matching = [];
    for (const remote of remotes) {
      const url = await command('git', ['remote', 'get-url', '--', remote], options);
      const path = githubRepo(url);
      if (path?.toLowerCase() === repo.toLowerCase()) matching.push(remote);
    }
    if (!matching.length) throw new Error(`Open a checkout with a remote for ${repo} first.`);
    const target = `refs/dotfiles-native/pr/${repo}/${pr.number}`;
    await command('git', ['fetch', '--no-tags', '--', matching[0], `+refs/pull/${pr.number}/head:${target}`], options);
    ref = await command('git', ['rev-parse', target], options);
    if (ref !== pr.headRefOid) throw new Error('The PR head changed. Try again.');
    if (review) {
      const base = await command('git', ['check-ref-format', '--branch', pr.baseRefName], options);
      const baseTarget = `${target}-base`;
      await command('git', ['fetch', '--no-tags', '--', matching[0], `+refs/heads/${base}:${baseTarget}`], options);
      reviewBaseRef = await command('git', ['merge-base', baseTarget, ref], options);
    }
  }

  const { folder, exists } = await worktreePath(branch, options);
  if (!exists) {
    const local = await exec('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], options);
    if (local.code === 0) {
      if (isPr && (await command('git', ['rev-parse', `refs/heads/${branch}`], options)) !== ref) {
        throw new Error(`Local branch ${branch} differs from the PR head.`);
      }
      await command('git', ['worktree', 'add', '--', folder, branch], options);
    } else {
      if (!isPr) {
        await command('git', ['fetch', '--no-tags', 'origin', `+refs/heads/${branch}:${ref}`], options);
      }
      await command('git', ['worktree', 'add', '-b', branch, '--', folder, ref], options);
    }
  }
  if (isPr && (await command('git', ['rev-parse', 'HEAD'], { ...options, cwd: folder })) !== ref) {
    throw new Error('The existing worktree is at a different commit. It was not changed.');
  }
  openHere(folder, options.on, review ? { argv: ['tuicr', '--no-update-check', '-r', `${reviewBaseRef}..HEAD`] } : {});
}

function movePaneToNewTab() {
  const origin = focused();
  const allPanes = panes();
  const pane = allPanes.find((pane) => pane.pane === origin?.pane);
  if (!pane?.terminal || pane.terminal !== origin.terminal) throw new Error('Focus a terminal pane first.');
  if (!allPanes.some((other) => other.tab === pane.tab && other.pane !== pane.pane)) {
    throw new Error('This pane already has its own tab.');
  }

  const app = appHome();
  // The helper must finish reattaching the terminal even if the palette closes.
  return command(
    'zsh',
    [
      `${app}/mods/dotfiles-palette/move-pane.zsh`,
      app,
      origin.space,
      pane.tab,
      pane.pane,
      pane.terminal,
      pane.name ?? '',
    ],
    { cwd: home(), timeout: 20_000 },
  );
}

const unavailable = (label, reason, icon = 'branch') => ({ label, icon, unavailable: reason });
const direct = (label, id, args, icon) => ({
  label,
  icon,
  binding: args ? `${id}:${Object.values(args).join(':')}` : id,
  go: () => run(id, args),
});

function rootId() {
  const id = focused()?.space;
  return shared('dotfiles.spaces.roots')?.[id] ?? id;
}

export function collapseOtherTrees() {
  const current = rootId();
  if (!current) return;
  const roots = shared('dotfiles.spaces.roots') ?? {};
  const folded = new Set();
  for (const [id, root] of Object.entries(roots)) {
    if (id !== root && root !== current) folded.add(root);
  }
  setShared(foldKey, [...folded]);
}

export function paletteActions() {
  return [
    { label: 'Open Project agent', mode: 'project', icon: 'terminal' },
    { ...direct('New workspace', 'space.new', undefined, 'folder-plus'), preferredKey: 'cmd-shift-n' },
    { ...direct('Rename space', 'space.rename', undefined, 'square-pen'), preferredKey: 'ctrl-z r' },
    {
      label: 'Reload Herdr config',
      icon: 'settings',
      go: () => notify({ title: 'Herdr config', body: 'Native Herdr reloads layout and key files as they change.' }),
    },
    direct('Split pane right', 'pane.split', { direction: 'right' }, 'panel-right'),
    direct('Split pane below', 'pane.split', { direction: 'down' }, 'panel-bottom'),
    { label: 'Move pane to new tab', icon: 'terminal', go: movePaneToNewTab },
    unavailable(
      'Move pane to workspace',
      'Native Herdr has no command to move a live pane into another space.',
      'terminal',
    ),
    {
      label: 'Kill current pane',
      icon: 'x',
      binding: 'pane.close',
      input: 'Type close to confirm',
      go: (value) => {
        if (value !== 'close') throw new Error('Type close to confirm.');
        const pane = focused()?.pane;
        if (!pane) throw new Error('No pane is focused.');
        run('pane.close', { pane });
      },
    },
    {
      label: 'Open dev directory',
      icon: 'folder',
      mode: 'dev-directories',
      binding: 'mod.open:dotfiles-dev-directory-picker',
    },
    { label: 'Open workspace repo', icon: 'folder', go: () => gh(['browse'], checkoutOptions()) },
    {
      label: 'Checkout GitHub repo',
      icon: 'folder-plus',
      input: 'owner/repository',
      go: (value) => openRepository(value, false),
    },
    {
      label: 'Fork GitHub repo',
      icon: 'git-branch',
      input: 'owner/repository to fork and clone',
      go: (value) => openRepository(value, true),
    },
    { label: 'New worktree', icon: 'branch', go: () => openWorktreeWorkflow(true) },
    {
      label: 'New worktree without ticket',
      icon: 'branch',
      go: () => (checkoutOptions().on ? worktree('new') : openWorktreeWorkflow(false)),
    },
    { label: 'Open existing worktree', icon: 'folder', go: () => worktree('open') },
    {
      label: 'Checkout PR or branch',
      icon: 'git-branch',
      input: 'PR URL, number, or branch',
      go: (value) => checkoutWorktree(value),
    },
    { label: 'Review current changes (tuicr / Hunk / CodeDiff)', icon: 'git-compare', mode: 'review-scope' },
    {
      label: 'Review pull request',
      icon: 'git-compare',
      input: 'PR URL, number, or branch',
      go: (value) => checkoutWorktree(value, true),
    },
    { label: 'New agent with prompt', icon: 'terminal', mode: 'prompt-agent' },
    { label: 'New agent with prompt without ticket', icon: 'terminal', mode: 'prompt-agent-no-ticket' },
    { label: 'Delete current worktree', icon: 'x', go: () => worktree('remove') },
    {
      label: 'Focus current space tree',
      icon: 'sidebar',
      go: () => {
        const id = rootId();
        if (!id) return;
        if (shared(focusKey) === id) {
          setShared(focusKey, null);
          return;
        }
        const folded = new Set(shared(foldKey) ?? []);
        if (folded.delete(id)) setShared(foldKey, [...folded]);
        setShared(focusKey, id);
      },
    },
    { label: 'Show all spaces', icon: 'layers', go: () => setShared(focusKey, null) },
    {
      label: 'Toggle current space tree',
      icon: 'chevron-down',
      go: () => {
        const id = rootId();
        if (!id) return;
        const folded = new Set(shared(foldKey) ?? []);
        if (folded.has(id)) folded.delete(id);
        else folded.add(id);
        setShared(foldKey, [...folded]);
      },
    },
    {
      label: 'Collapse other space trees',
      icon: 'chevron-right',
      binding: 'mod.open:dotfiles-collapse-other-trees',
      go: collapseOtherTrees,
    },
    direct('Toggle Agent Board', 'mod.open', { name: 'dotfiles-agent-board' }, 'layers'),
    direct('Native Herdr commands', 'app.palette', undefined, 'search'),
    { label: 'Switch workspace', mode: 'spaces', icon: 'folder', binding: 'mod.open:dotfiles-workspace-picker' },
    { label: 'Switch agent', mode: 'agents', icon: 'terminal', binding: 'mod.open:dotfiles-agent-picker' },
  ];
}

async function reviewBase(options) {
  const remoteHead = await exec('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], options);
  let name = remoteHead.stdout.trim().replace(/^origin\//, '') || 'main';
  try {
    name = (await gh(['pr', 'view', '--json', 'baseRefName', '--jq', '.baseRefName'], options)) || name;
  } catch {
    // Unpublished branches use the repository's default branch.
  }
  for (const ref of [`refs/remotes/origin/${name}`, `refs/heads/${name}`]) {
    const base = await exec('git', ['merge-base', ref, 'HEAD'], options);
    if (base.code === 0) return base.stdout.trim();
  }
  throw new Error(`No local ref for ${name}. Fetch the base branch first.`);
}

export function reviewActions(compareBranch) {
  return [
    ['tuicr', (base) => ['tuicr', '--no-update-check', '--working-tree', ...(base ? ['-r', `${base}..HEAD`] : [])]],
    ['Hunk', (base) => ['hunk', 'diff', ...(base ? [base] : [])]],
    ['CodeDiff (Neovim)', (base) => ['nvim', base ? `+CodeDiff ${base}` : '+CodeDiff']],
  ].map(([label, argv]) => ({
    label,
    go: async () => {
      const options = checkoutOptions();
      const folder = await command('git', ['rev-parse', '--show-toplevel'], options);
      const base = compareBranch ? await reviewBase(options) : null;
      run('tab.new', { name: `Review · ${label}`, folder, argv: argv(base) });
    },
  }));
}

export async function launchAgent(agent, branch, task, project = false) {
  const options = checkoutOptions();
  if (project) {
    if (!/^[\w.-]+$/.test(branch) || branch === '.' || branch === '..') throw new Error('Enter a project folder name.');
    const folder = `${home()}/dev/${branch}`;
    await command('pwd', [], { cwd: folder });
    openHere(folder, null, { argv: agent.run, task });
    return;
  }
  const { folder, exists } = await worktreePath(branch, options);
  if (!exists) {
    const local = await exec('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], options);
    const args = local.code === 0 ? ['--', folder, branch] : ['-b', branch, '--', folder, 'HEAD'];
    await command('git', ['worktree', 'add', ...args], options);
  }
  openHere(folder, options.on, { argv: agent.run, task });
}
