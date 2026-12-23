#!/usr/bin/env bun
//MISE description="Reloads completion cache"
//MISE alias=["c:cache:reload", "completions:cache:reload"]

import { $ } from 'bun';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const cacheHome = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
const dataHome = process.env.XDG_DATA_HOME || join(homedir(), '.local/share');
const dumpDir = join(cacheHome, 'zsh');
const dump = join(dumpDir, 'zcompdump');

process.stdout.write('Reloading completions cache...');
await mkdir(dumpDir, { recursive: true });
await $`sh -c 'rm -f "$1"*' _ ${dump}`;
await $`ZCOMPDUMP=${dump} zsh -c '
  fpath=(
    "$HOME/.cache/zsh/completions"
    "$1/zinit/completions"
    "$1/zinit/plugins/zsh-users---zsh-completions/src"
    /usr/local/share/zsh/site-functions
    /opt/homebrew/share/zsh/site-functions
    $fpath
  )
  autoload -Uz compinit
  compinit -d "$ZCOMPDUMP"
' _ ${dataHome}`;
console.log('DONE');
