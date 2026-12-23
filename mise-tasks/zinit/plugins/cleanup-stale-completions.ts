#!/usr/bin/env bun
//MISE description="Removes stale zinit completion symlinks"

import { existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

if (process.platform === 'win32') process.exit(0);

const dataHome = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
const directory = join(dataHome, 'zinit', 'completions');
if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) process.exit(0);

for (const entry of readdirSync(directory, { withFileTypes: true })) {
  if (!entry.isSymbolicLink() || !entry.name.startsWith('_')) continue;

  const path = join(directory, entry.name);
  if (!existsSync(path)) unlinkSync(path);
}
