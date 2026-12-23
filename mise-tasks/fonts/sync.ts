#!/usr/bin/env bun
//MISE description="Installs/updates the custom Nerd Font"

import { $ } from 'bun';
import { mkdir } from 'node:fs/promises';
import { homedir, release } from 'node:os';
import { join } from 'node:path';

const { platform } = process;
if (platform !== 'darwin' && platform !== 'linux') process.exit(0);
// WSL cannot install fonts into the Windows host.
if (release().includes('microsoft')) process.exit(0);

const sourceDir = join(import.meta.dir, '../../assets/fonts/AgentMonoNerdFont');
const fontDir = join(homedir(), platform === 'darwin' ? 'Library/Fonts' : '.local/share/fonts');
await mkdir(fontDir, { recursive: true });

const filenames = [
  'AgentMonoNerdFont-Regular.ttf',
  'AgentMonoNerdFont-Italic.ttf',
  'AgentMonoNerdFont-Bold.ttf',
  'AgentMonoNerdFont-BoldItalic.ttf',
];

let changed = false;
for (const filename of filenames) {
  const source = join(sourceDir, filename);
  const destination = join(fontDir, filename);
  const comparison = await $`test -f ${destination} && cmp -s ${source} ${destination}`.quiet().nothrow();
  if (comparison.exitCode !== 0) {
    console.log(`Installing ${filename}...`);
    await $`install -m 0644 ${source} ${destination}`;
    changed = true;
  }
}

if (changed && platform === 'linux' && Bun.which('fc-cache')) {
  await $`fc-cache -f ${fontDir}`;
}
