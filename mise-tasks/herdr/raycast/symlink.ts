#!/usr/bin/env bun
//MISE description="Makes the mise-managed Herdr binary discoverable by Raycast"

import { $ } from 'bun';
import { lstatSync, readlinkSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

if (process.platform !== 'darwin') process.exit(0);

const binDir = join(homedir(), '.local/bin');
const destination = join(binDir, 'herdr');
const target = join(homedir(), '.local/share/mise/shims/herdr');
await mkdir(binDir, { recursive: true });
const existing = lstatSync(destination, { throwIfNoEntry: false });
if (existing) {
  if (!existing.isSymbolicLink()) {
    console.error(`${destination} exists and is not a symlink; refusing to replace it`);
    process.exit(1);
  }
  if (readlinkSync(destination) === target) process.exit(0);
}

await $`ln -sfn ${target} ${destination}`;
