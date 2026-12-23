#!/usr/bin/env bun
//MISE description="Migrates mise to the standalone installation"
//MISE hide=true

import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

if (process.platform !== 'darwin' && process.platform !== 'linux') process.exit(0);

const standalone = join(homedir(), '.local', 'bin', 'mise');
const inherit = { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' } as const;

if (Bun.which('mise') !== standalone) {
  console.log('Migrating mise to the standalone mise.run installation...');
  const install = Bun.spawnSync(['bash', '-o', 'pipefail', '-c', 'curl -fsSL https://mise.run | sh'], inherit);
  if (!install.success) process.exit(install.exitCode ?? 1);
}

try {
  accessSync(standalone, constants.X_OK);
} catch {
  console.error(`Standalone mise is not executable: ${standalone}`);
  process.exit(1);
}

const brew = Bun.which('brew');
if (brew && Bun.spawnSync([brew, 'list', '--formula', 'mise'], { stdout: 'ignore', stderr: 'ignore' }).success) {
  const uninstall = Bun.spawnSync([brew, 'uninstall', 'mise'], inherit);
  if (!uninstall.success) process.exit(uninstall.exitCode ?? 1);
}
