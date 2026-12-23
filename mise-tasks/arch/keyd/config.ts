#!/usr/bin/env bun
//MISE description="Configures keyd and starts it when systemd is running"

import { statSync } from 'node:fs';
import { $ } from 'bun';

if (process.platform !== 'linux' || !Bun.which('pacman')) process.exit(0);

const config = `[ids]
*

[main]
# CapsLock acts as Escape on tap, Control on hold
capslock = overload(control, esc)

# esc = pause  # disabled - broken in keyd v2.6.0
`;

console.log('Setting up keyd remaps...');
await $`sudo tee /etc/keyd/default.conf < ${Buffer.from(config)}`.quiet();
if (statSync('/run/systemd/system', { throwIfNoEntry: false })?.isDirectory()) {
  await $`sudo systemctl enable --now keyd`;
} else {
  console.log('Skipping keyd service start (systemd is not running).');
}
console.log('done');
