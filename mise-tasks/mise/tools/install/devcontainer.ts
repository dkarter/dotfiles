#!/usr/bin/env bun
//MISE description="Installs mise tools for prebuilt devcontainer images"

import { statSync } from 'node:fs';
import { homedir } from 'node:os';

const inherit = { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' } as const;
const trust = Bun.spawnSync(['mise', 'trust', '--yes', '--silent'], inherit);
if (!trust.success) process.exit(trust.exitCode ?? 1);

if (statSync('/mise/installs', { throwIfNoEntry: false })?.isDirectory()) {
  console.log('Using preinstalled mise tools from /mise.');
  process.exit(0);
}

const env = { ...process.env };
if (process.arch === 'arm64') env.MISE_DISABLE_TOOLS = 'resvg,github:mazznoer/lolcrab';

for (const args of [['--cd', homedir()], []]) {
  const install = Bun.spawnSync(['mise', 'install', '--yes', ...args], { ...inherit, env });
  if (!install.success) process.exit(install.exitCode ?? 1);
}
