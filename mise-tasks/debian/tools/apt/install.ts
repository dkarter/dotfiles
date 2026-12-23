#!/usr/bin/env bun
//MISE description="Installs the main set of apt packages"
//MISE hide=true

import { existsSync } from 'node:fs';
import { $ } from 'bun';

if (process.platform !== 'linux' || !existsSync('/etc/debian_version') || !Bun.which('apt')) process.exit(0);

const packages = [
  '1password-cli',
  'autoconf',
  'automake',
  'bison',
  'build-essential',
  'clangd',
  'cmake',
  'curl',
  'figlet',
  'fop',
  'git',
  'global',
  'inotify-tools',
  'libbz2-dev',
  'libclang-dev',
  'libdb-dev',
  'libffi-dev',
  'libgdbm-dev',
  'libgl1-mesa-dev',
  'libglu1-mesa-dev',
  'libgmp-dev',
  'liblzma-dev',
  'libmnl-dev',
  'libncurses-dev',
  'libpng-dev',
  'libreadline-dev',
  'libsqlite3-dev',
  'libssh-dev',
  'libssl-dev',
  'libterm-readkey-perl',
  'libxcb-shape0-dev',
  'libxcb-xfixes0-dev',
  'libxcb1-dev',
  'libxml2-dev',
  'libxml2-utils',
  'libxmlsec1-dev',
  'libyaml-dev',
  'm4',
  'default-jdk',
  'patch',
  'pkg-config',
  'postgresql-client',
  'squashfs-tools',
  'ssh-askpass',
  'tk-dev',
  'unixodbc-dev',
  'uuid-dev',
  'wx-common',
  'xsltproc',
  'xz-utils',
  'zlib1g-dev',
  'zsh',
];

await $`sudo apt update`;
await $`sudo apt -y install ${packages}`;
