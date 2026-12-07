import { appHome, exec, notify, panes, readTextFile, run, terminals } from 'herdr';
import { screenRows, terminalInfo, visiblePanes } from './visible-panes.js';

async function helper(name) {
  const source = await readTextFile(`${appHome()}/helpers/${name}`);
  if (!source) throw new Error(`Could not read ${name}.`);
  return source;
}

function machine(terminal) {
  return terminal.includes('/') ? terminal.split('/')[0] : null;
}

function output(result, error) {
  if (result.code !== 0) throw new Error(result.stderr.trim() || error);
  return result.stdout;
}

async function python(source, args, on) {
  return JSON.parse(output(await exec('python3', ['-c', source, ...args], { on }), 'Visible file lookup failed.'));
}

export async function visibleFileRows(origin) {
  const visible = visiblePanes(origin);
  if (!visible.length) return [];
  const screens = await Promise.allSettled(
    visible.map(async (pane) => {
      const info = terminalInfo(pane.terminal);
      const [rows, details] = await Promise.all([screenRows(pane, info), info]);
      const cwd =
        details?.foreground?.cwd || (pane.terminal === pane.pane.terminal ? pane.pane.cwd : null) || details?.cwd;
      if (!rows.length || !cwd || !details?.cols) return null;
      const text = rows
        .map((row) =>
          row.cells
            .map((cell) => cell.text || ' ')
            .join('')
            .trimEnd(),
        )
        .join('\n');
      return {
        on: machine(pane.terminal),
        data: JSON.stringify({ text, cwd, width: details.cols, title: pane.title }),
      };
    }),
  );
  const batches = new Map();
  for (const screen of screens) {
    if (screen.status !== 'fulfilled' || !screen.value) continue;
    const { on, data } = screen.value;
    if (!batches.has(on)) batches.set(on, []);
    const groups = batches.get(on);
    const last = groups.at(-1);
    // Keep ordinary screens in one command per machine without growing argv unbounded.
    if (!last || last.length + data.length > 32_000) groups.push({ length: data.length, screens: [data] });
    else {
      last.length += data.length;
      last.screens.push(data);
    }
  }
  if (!batches.size) {
    const failed = screens.find((item) => item.status === 'rejected');
    if (failed) throw failed.reason;
    return [];
  }
  const scanner = await helper('herdr-visible-files');
  const scan = [...batches].flatMap(([on, groups]) =>
    groups.map(async ({ screens }) => ({ on, files: await python(scanner, ['--screens', ...screens], on) })),
  );
  const sources = await Promise.allSettled(scan);
  const succeeded = sources.filter((item) => item.status === 'fulfilled');
  const failures = [...screens, ...sources].filter((item) => item.status === 'rejected');
  if (!succeeded.length && failures.length) throw failures[0].reason;
  if (failures.length)
    notify({ title: 'Visible Files', body: 'Some terminal panes could not be scanned.', level: 'warning' });
  const seen = new Set();
  const result = [];
  for (const {
    value: { on, files },
  } of succeeded) {
    for (const file of files) {
      const key = JSON.stringify([on, file.reference]);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ label: file.display_path, hint: file.pane_title, file, go: () => openFile(origin, file, on) });
    }
  }
  return result;
}

async function terminalInput(action, terminal, text) {
  if (!terminal) throw new Error('The originating terminal is no longer available.');
  const on = machine(terminal);
  const path = `${appHome()}/mods/dotfiles-file-picker/pick.py`;
  const source = on ? await readTextFile(path) : null;
  if (on && !source) throw new Error('Could not read the terminal input helper.');
  output(
    await exec('python3', [...(source ? ['-c', source] : [path]), action, terminal.split('/').at(-1), text], { on }),
    'Could not insert text in the terminal.',
  );
}

async function openFile(origin, file, on) {
  const { path, display_path: reference } = file;
  const { edit, location, folder } = await python(
    await helper('herdr-open-visible-file'),
    ['--commands', path, reference],
    on,
  );
  const tab = panes().filter((pane) => pane.tab === origin?.tab && pane.terminal && machine(pane.terminal) === on);
  const editors = new Set(
    terminals()
      .filter((terminal) => {
        const program = terminal.foreground?.name ?? terminal.program?.key;
        return program === 'nvim' || program === 'neovim';
      })
      .map((terminal) => terminal.address),
  );
  const active = origin?.shown ?? origin?.terminal;
  const editor =
    active && machine(active) === on && editors.has(active)
      ? active
      : tab.find((pane) => editors.has(pane.terminal))?.terminal;
  if (editor) {
    await terminalInput('--edit', editor, edit);
    run('pane.focus', { terminal: editor });
  } else {
    const anchor = tab.find((pane) => pane.pane === origin?.pane) ?? tab[0];
    if (!anchor) throw new Error('No terminal pane on the file’s machine is available to split.');
    const nvim = output(
      await exec('sh', ['-lc', 'command -v nvim || mise which nvim'], { cwd: folder, on }),
      'Could not find Neovim.',
    ).trim();
    const argv = ['sh', '-c', 'cd "$1" && shift && exec "$@"', 'sh', folder, nvim];
    if (location) argv.push(`+${location}`);
    argv.push('--', path);
    run('pane.split', { pane: anchor.pane, direction: 'right', argv });
  }
}

export function fileActions(row, origin) {
  return [
    { label: 'Open in Neovim', go: row.go },
    { label: 'Copy file path', go: (_value, cx) => cx.write_to_clipboard(row.file.path) },
    {
      label: 'Paste path into originating pane',
      go: () => terminalInput('--insert', origin?.shown ?? origin?.terminal, row.file.path),
    },
  ];
}
