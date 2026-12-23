#!/usr/bin/env bun
//MISE description="Set up Touch ID and Apple Watch authentication for sudo"
//MISE raw=true

if (process.platform !== 'darwin') {
  process.exit(0);
}

function run(command: string[]) {
  const result = Bun.spawnSync(command, {
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (!result.success) {
    process.exit(result.exitCode || 1);
  }
}

const pamDirectory = '/usr/local/lib/pam';
const watchModule = `${pamDirectory}/pam_watchid.so`;
const sudoLocal = '/etc/pam.d/sudo_local';
const sufficientRule = '^[[:space:]]*auth[[:space:]]+sufficient[[:space:]]+';
const moduleEnd = '([[:space:]]|$)';
const watchPattern = `${sufficientRule}${pamDirectory}/pam_watchid\\.so${moduleEnd}`;
const touchPattern = `${sufficientRule}pam_tid\\.so${moduleEnd}`;

run(['sudo-touchid', '--with-reattach']);
run(['sudo', 'install', '-d', '-o', 'root', '-g', 'wheel', '-m', '755', pamDirectory]);

const prefix = Bun.spawnSync(['brew', '--prefix', 'pam-watchid'], {
  stdout: 'pipe',
  stderr: 'inherit',
});
if (!prefix.success) {
  process.exit(prefix.exitCode || 1);
}
const sourceModule = `${prefix.stdout.toString().trimEnd()}/lib/pam/pam_watchid.so`;
run(['sudo', 'install', '-o', 'root', '-g', 'wheel', '-m', '444', sourceModule, watchModule]);

function hasRule(pattern: string) {
  return Bun.spawnSync(['grep', '-Eq', pattern, sudoLocal], { stderr: 'inherit' }).success;
}

if (!hasRule(watchPattern)) {
  if (!hasRule(touchPattern)) {
    console.error(`Unable to find the active pam_tid.so rule in ${sudoLocal}`);
    process.exit(1);
  }

  const appendWatchRule = `/${touchPattern}/a\\\nauth       sufficient     ${watchModule}\n`;
  run(['sudo', 'sed', '-E', '-i', '', appendWatchRule, sudoLocal]);
}

run(['grep', '-Eq', watchPattern, sudoLocal]);
