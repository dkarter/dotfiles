#!/usr/bin/env bun
//MISE description="Writes zsh completion files"
//MISE hide=true

import { $ } from 'bun';
import { mkdir, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const completions: Record<string, string[]> = {
  argocd: ['completion', 'zsh'],
  'ast-grep': ['completions', 'zsh'],
  aube: ['completion', 'zsh'],
  bat: ['--completion=zsh'],
  betterleaks: ['completion', 'zsh'],
  bun: [
    '--print',
    'await (await fetch("https://raw.githubusercontent.com/oven-sh/bun/refs/heads/main/completions/bun.zsh")).text()',
  ],
  colima: ['completion', 'zsh'],
  delta: ['--generate-completion', 'zsh'],
  dexter: ['completion', 'zsh'],
  dprint: ['completions', 'zsh'],
  erd: ['--completions', 'zsh'],
  fj: ['completion', 'zsh'],
  fnox: ['completion', 'zsh'],
  fx: ['--comp', 'zsh'],
  gh: ['completion', '-s', 'zsh'],
  ghtkn: ['completion', 'zsh'],
  gt: ['completion'], // Graphite CLI
  helm: ['completion', 'zsh'],
  herdr: ['completion', 'zsh'],
  hwt: ['completion', 'zsh'],
  ink: ['completion', 'zsh'],
  kubectl: ['completion', 'zsh'],
  hk: ['completion', 'zsh'],
  lnr: ['completion', 'zsh'],
  mise: ['completion', 'zsh'],
  mix: [],
  op: ['completion', 'zsh'],
  opencode: ['--completions', 'zsh'],
  openspec: ['completion', 'generate', 'zsh'],
  'pdf-redact': ['completion', 'zsh'],
  pitchfork: ['completion', 'zsh'],
  rg: ['--generate=complete-zsh'],
  starship: ['completions', 'zsh'],
  usage: ['--completions', 'zsh'],
  uv: ['generate-shell-completion', 'zsh'],
  varlock: ['complete', 'zsh'],
  vlm: ['--completions=zsh'],
};

const cacheDir = join(homedir(), '.cache/zsh/completions');
const mixCompletion = join(import.meta.dir, '../../scripts/mix-dynamic-completion.zsh');
await mkdir(cacheDir, { recursive: true });

// mise run supplies the active tool paths. A leftover shim alone does not
// guarantee the binary is installed.
const shims = join(process.env.MISE_DATA_DIR || join(homedir(), '.local/share/mise'), 'shims');
process.env.MISE_AUTO_INSTALL = '0';

for (const [app, args] of Object.entries(completions)) {
  process.stdout.write(`Generating completions for ${app}...`);
  const executable = Bun.which(app);
  if (!executable || (executable.startsWith(`${shims}/`) && (await $`mise which ${app}`.quiet().nothrow()).exitCode)) {
    console.log('SKIPPED (executable not found)');
    continue;
  }

  const command = app === 'mix' ? ['cat', mixCompletion] : [executable, ...args];
  const output = join(cacheDir, `_${app}`);
  const temporary = join(cacheDir, `.${app}.${crypto.randomUUID()}.tmp`);
  try {
    await $`${command} > ${temporary}`;
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log('DONE');
}
