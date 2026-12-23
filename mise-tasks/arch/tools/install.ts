#!/usr/bin/env bun
//MISE description="Installs Arch Linux packages and configures keyd"

import { $ } from 'bun';

if (process.platform !== 'linux' || !Bun.which('pacman')) process.exit(0);

const pacmanPackages = [
  'base-devel',
  'bat',
  'curl',
  'figlet',
  'fop',
  'ghostty',
  'httpie',
  'keyd',
  'libxslt',
  'lsof',
  'ncurses',
  'postgresql-client',
  'tree',
  'unixodbc',
  'wget',
  'wxwidgets',
  'zsh',
];

await $`sudo pacman --noconfirm --needed -S ${pacmanPackages}`;
if (Bun.which('yay')) {
  await $`yay --noconfirm --needed -S pspg`;
}
await $`mise run arch:keyd:config`;
