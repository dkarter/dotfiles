#!/usr/bin/env bun
//MISE description="Merges the release PR"
//MISE alias=["github:release"]

import { $ } from 'bun';

const prNumber = (
  await $`gh pr list --state open --label "autorelease: pending" --author "@me" --json number --jq '.[0].number'`.text()
).trim();
if (!prNumber) {
  console.log('No release PR found');
  process.exit(1);
}

console.log(`Merging release PR #${prNumber}`);
await $`gh pr merge ${prNumber} --auto --squash --delete-branch`;
