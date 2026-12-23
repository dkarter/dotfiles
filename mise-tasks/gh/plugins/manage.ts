#!/usr/bin/env bun
//MISE description="Install or upgrade the configured GitHub CLI plugins"
//MISE hide=true
//USAGE arg "<action>" {
//USAGE   choices "install" "upgrade"
//USAGE }

import { $ } from 'bun';

const action = process.env.usage_action;
if (action !== 'install' && action !== 'upgrade') {
  console.error('Expected an action of install or upgrade');
  process.exit(1);
}

const plugins = ['dlvhdr/gh-dash', 'github/gh-stack', 'meiji163/gh-notify'];

if (!Bun.which('gh')) {
  console.log('Skipping GitHub CLI plugins (gh executable not found).');
  process.exit(0);
}
for (const plugin of plugins) {
  const result = await $`gh extension ${action} ${plugin}`.nothrow();
  if (result.exitCode === 4) {
    console.log('GitHub login required. Run gh auth login, then mise run gh:sync.');
    process.exit(0);
  }
  if (result.exitCode !== 0) process.exit(result.exitCode);
}
