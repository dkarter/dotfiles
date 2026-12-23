#!/usr/bin/env bun
//MISE description="Install Zinit if missing"
//MISE skip_if='test "$usage_force" != true && test -d "${XDG_DATA_HOME:-$HOME/.local/share}/zinit/zinit.git"'
//USAGE flag "-f --force" help="Move the existing checkout to Trash and reinstall"

import { lstatSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { $ } from 'bun';

if (process.platform === 'win32') process.exit(0);

const dataHome = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
const zinitDir = join(dataHome, 'zinit');
const checkout = join(zinitDir, 'zinit.git');

mkdirSync(zinitDir, { recursive: true });
if (lstatSync(checkout, { throwIfNoEntry: false })) {
  await $`trash -- ${checkout}`;
}
await $`git clone https://github.com/zdharma-continuum/zinit.git ${checkout}`;
await $`mise run zinit:compile`;
