#!/usr/bin/env bun
//MISE description="Installs the first available wxGTK development package"
//MISE hide=true
//MISE skip_if="dpkg-query -W -f='${Status}' libwxgtk3.2-dev 2>/dev/null | grep -q 'ok installed' || dpkg-query -W -f='${Status}' libwxgtk3.0-gtk3-dev 2>/dev/null | grep -q 'ok installed'"

import { existsSync } from 'node:fs';
import { $ } from 'bun';

if (process.platform !== 'linux' || !existsSync('/etc/debian_version')) process.exit(0);

if (!Bun.which('apt')) {
  console.error('This task requires apt package manager');
  process.exit(1);
}

for (const name of ['libwxgtk3.2-dev', 'libwxgtk3.0-gtk3-dev']) {
  const result = await $`apt-cache show ${name}`.quiet().nothrow();
  if (result.exitCode === 0) {
    await $`sudo apt install -y ${name}`;
    process.exit(0);
  }
}

console.error('No compatible wxGTK development package found');
process.exit(1);
