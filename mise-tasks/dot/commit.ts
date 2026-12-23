#!/usr/bin/env bun
//MISE description="Commit only the selected tool's generated files"
//MISE hide=true
//USAGE arg "<tool>" {
//USAGE   choices "mise" "nvim" "yazi"
//USAGE }

// mise.lock records digests of these sidecars; they must travel together.
const changes = {
  mise: {
    message: 'chore(mise): update lockfiles',
    paths: [
      'mise.lock',
      'config/mise/mise.lock',
      'config/mise/mise.extra.lock',
      'config/mise/mise.pdq.lock',
      '.mise/locks/',
      'config/mise/.mise/locks/',
      'config/mise/locks/',
    ],
  },
  nvim: { message: 'chore(nvim): update plugins', paths: ['config/nvim/lazy-lock.json'] },
  yazi: { message: 'chore(yazi): update plugins', paths: ['config/yazi/package.toml'] },
};

const tool = process.env.usage_tool as keyof typeof changes;
const { paths, message } = changes[tool];
const status = Bun.spawnSync(['git', 'status', '--porcelain', '--', ...paths], {
  stderr: 'inherit',
});
if (!status.success) process.exit(status.exitCode ?? 1);
if (status.stdout.length === 0) {
  console.log(`No changes for ${tool}`);
  process.exit(0);
}

for (const command of [
  ['git', 'add', '--', ...paths],
  ['git', 'commit', '-m', message, '--', ...paths],
]) {
  const result = Bun.spawnSync(command, { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' });
  if (!result.success) process.exit(result.exitCode ?? 1);
}
