#!/usr/bin/env bun
//MISE description="Installs Herdr plugins"

import { $ } from 'bun';

const plugins = {
  'gh-pr': 'wyattjoh/herdr-plugin-gh-pr',
  'hwt.worktrees': 'dkarter/hwt/plugins/herdr',
};

for (const [id, repo] of Object.entries(plugins)) {
  const result = await $`herdr plugin list --plugin ${id} --json`.json();
  if (result.result.plugins.length === 0) {
    await $`herdr plugin install ${repo} --yes > /dev/null`;
  }
}
