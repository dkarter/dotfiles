#!/usr/bin/env bun
//MISE description="Registers repo-managed Herdr plugins"
//MISE hide=true

import { $ } from 'bun';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

const plugins = {
  'dotfiles.agent-icons': 'agent-icons',
  'dotfiles.command-palette': 'command-palette',
  'dotfiles.last-workspace': 'last-workspace',
  'dotfiles.seamless-navigation': 'seamless-navigation',
};
const pluginDir = join(import.meta.dir, '../../../config/herdr/plugins');

for (const [id, directory] of Object.entries(plugins)) {
  const path = await realpath(join(pluginDir, directory));
  await $`herdr plugin unlink ${id}`.quiet().nothrow();
  await $`herdr plugin link ${path} > /dev/null`;
}
