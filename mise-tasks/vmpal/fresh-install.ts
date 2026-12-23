#!/usr/bin/env bun
//MISE description="Validate a fresh dotfiles install in a disposable VMPal clone"
//USAGE flag "--target <target>" help="Guest OS to test" default="macos" {
//USAGE   choices "macos" "ubuntu" "omarchy" "all"
//USAGE }
//USAGE flag "--base <base>" help="Override the shut-down base VM for a single target"
//USAGE complete "base" run="bun mise-tasks/vmpal/fresh-install.ts --list-bases"
//USAGE flag "--mode <mode>" help="Install path (install and setup may need interactive prerequisites)" default="core" {
//USAGE   choices "core" "install" "setup"
//USAGE }

import { lstatSync, mkdtempSync, rmSync, rmdirSync, statfsSync } from 'node:fs';
import { constants, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const bases = {
  macos: 'macOS Base - Clone Me',
  ubuntu: 'Ubuntu 26.04 Base - Clone Me',
  omarchy: 'Omarchy x64 Base - Clone Me',
};
const targets = Object.keys(bases) as (keyof typeof bases)[];
const vmpalApp = '/Applications/VMPal.app/Contents/Helpers/VMPalMachine.app/Contents/MacOS/VMPalMachine';
const cli = Bun.which('vmpal') ? ['vmpal'] : [vmpalApp, '--cli'];

// Linux images can lack Git, curl or Zsh, and vmpal exec has no terminal
// for sudo. Install just the prerequisites, then drop privileges before
// extracting anything from the checkout or invoking any dotfiles code.
const prepareGuest = `
  if [ "$3" != core ]; then
    # Only in the isolated throwaway clone: emulate approving sudo at a terminal.
    user=$(id -nu 1000)
    # VMPal's non-login session does not start the user service manager.
    systemctl start user@1000.service
    rule=$(mktemp /etc/sudoers.d/dotfiles-XXXXXX)
    trap 'unlink "$rule"' EXIT
    printf '%s ALL=(ALL) NOPASSWD: ALL\\n' "$user" > "$rule"
    chmod 0440 "$rule"
    chown "$user" "$1"
    sudo -Hu "$user" /bin/sh -ec "$4" dotfiles-vmpal "$1" "$2" "$3"
    exit
  fi
  user=$(id -nu 1000)
  if [ "$2" = ubuntu ]; then
    export DEBIAN_FRONTEND=noninteractive
    # First-boot updates may still own APT's separate package-list lock.
    flock --fcntl -w 240 /var/lib/apt/lists/lock true
    apt-get update -qq
    apt-get -o DPkg::Lock::Timeout=240 install -y -qq --no-install-recommends ca-certificates curl git unzip zsh
  elif ! command -v zsh >/dev/null; then
    # The disposable image has no sync databases. Leave system upgrades to Omarchy.
    pacman -Sy --needed --noconfirm zsh
  fi
  chown "$user" "$1"
  exec runuser -u "$user" -- /bin/sh -ec "$4" dotfiles-vmpal "$1" "$2" "$3"
`;

type VM = { name: string; location: string; state: string; installed: boolean; agentControl: boolean };

function availableBases(): VM[] {
  const result = Bun.spawnSync([...cli, 'list', '--json'], { stderr: 'inherit' });
  if (!result.success) throw new Error('Cannot list VMPal machines');
  const { vms }: { vms: VM[] } = JSON.parse(result.stdout.toString());
  return vms.filter((vm) => vm.installed && vm.agentControl && vm.state === 'stopped');
}

function checkSpace(base: string) {
  const vm = availableBases().find((candidate) => candidate.name === base);
  if (!vm) throw new Error(`Expected a shut-down VMPal base with agent control: ${base}`);
  const { bsize, bavail } = statfsSync(vm.location);
  const free = (bsize * bavail) / 2 ** 30;
  console.log(`${free.toFixed(1)} GiB available on the VM volume`);
  if (free < 15) throw new Error('Less than 15 GiB available. Free space before running another clone.');
}

function parseOptions() {
  const { usage_target: target, usage_base: base, usage_mode: mode } = process.env;
  if (!target || !mode) throw new Error('Use mise run vmpal:fresh-install --help');
  const selected = target === 'all' ? targets : targets.filter((name) => name === target);
  if (base !== undefined && (!base.trim() || target === 'all')) {
    throw new Error('--base requires a non-empty VM name and a single target');
  }

  return { selected, base, mode };
}

function archivePaths(repo: string) {
  const result = Bun.spawnSync(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: repo });
  if (!result.success) throw new Error('Could not list files in the dotfiles checkout');

  const paths = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(result.stdout).split('\0');
  const localNames =
    /^(?:\.git|\.ssh|\.gnupg|\.aws|\.kube|\.netrc|\.npmrc|\.pypirc|\.?pgpass|\.?git-credentials|auth\.json|mcp-auth\.json|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?)$/i;
  const localPatterns = /^(?:\.env|\.?credentials|\.?secrets?)(?:\..*)?$|\.(?:local(?:\..*)?|pem|key|p12|pfx)$/i;
  const excluded = new Set([
    'betterleaks-report.json',
    'gitleaks-report.json',
    'config/opencode/service.json',
    'config/pi/agent/mcp.json',
  ]);

  return [...new Set(paths)].filter((path) => {
    const parts = path.split('/');
    // This is the shipped LaunchAgent's bundle ID, not a machine-local override.
    const isLocal = path !== 'macos/com.local.KeyRemapping.plist' && parts.some((part) => localPatterns.test(part));
    if (
      isLocal ||
      excluded.has(path) ||
      parts.some((part) => !part || part === '.' || part === '..' || localNames.test(part))
    ) {
      return false;
    }

    // A tracked directory can have been replaced by a symlink in the worktree.
    // Check each parent before looking up a child, and archive symlinks as links.
    let parent = repo;
    for (const part of parts.slice(0, -1)) {
      parent = join(parent, part);
      if (!lstatSync(parent, { throwIfNoEntry: false })?.isDirectory()) return false;
    }

    const entry = lstatSync(join(repo, path), { throwIfNoEntry: false });
    return entry?.isFile() || entry?.isSymbolicLink();
  });
}

async function main() {
  if (Bun.argv[2] === '--list-bases') {
    for (const vm of availableBases()) console.log(vm.name);
    return 0;
  }
  const options = parseOptions();
  checkSpace(options.base ?? bases[options.selected[0]]);

  const repo = resolve(import.meta.dir, '../..');
  const temp = mkdtempSync(join(tmpdir(), 'dotfiles-vmpal-'));
  const archive = join(temp, 'dotfiles.tar.gz');
  const guestArchive = `/tmp/${basename(temp)}.tar.gz`;
  const guestCommand = `
    archive="$1"
    if [ "$2" = macos ] && [ "$3" != core ]; then
      # Stock macOS clones lack the VMPal administrator helper. Request
      # approval inside the clone, keeping the installer unprivileged.
      rule=$(osascript -e '
        set grant to (short user name of (system info)) & " ALL=(ALL) NOPASSWD: ALL"
        set createRule to "set -e; rule=$(mktemp /etc/sudoers.d/dotfiles-XXXXXX); "
        set writeRule to "echo " & quoted form of grant & " > $rule; chmod 0440 $rule; echo $rule"
        do shell script (createRule & writeRule) with administrator privileges
      ')
      trap 'sudo unlink "$rule"' EXIT
    fi
    if [ "$2" != macos ] && [ "$3" != core ]; then
      export XDG_RUNTIME_DIR="/run/user/$(id -u)"
    fi
    if [ "$3" = core ]; then
      # A clean home also avoids conflicts with Omarchy's default configuration.
      HOME=$(mktemp -d "$HOME/.dotfiles-fresh-install.XXXXXX")
      export HOME
      unset ZDOTDIR XDG_CACHE_HOME XDG_CONFIG_HOME XDG_DATA_HOME XDG_STATE_HOME
    fi
    mkdir "$HOME/dotfiles"
    cd "$HOME/dotfiles"
    umask 022
    tar -xpf "$archive"
    if [ "$2:$3" = macos:setup ]; then
      DOTFILES_VMPAL_GUEST=1 /bin/bash scripts/vmpal-ghostty.sh
      exit
    fi
    export DOTFILES_VMPAL_GUEST=1
    /bin/bash scripts/vmpal-guest.sh "$2" "$3"
  `;

  let child: ReturnType<typeof Bun.spawn> | undefined;
  let interrupted = 0;
  const interrupt = () => cancel('SIGINT');
  const terminate = () => cancel('SIGTERM');
  function cancel(signal: 'SIGINT' | 'SIGTERM') {
    if (interrupted) return;
    interrupted = 128 + constants.signals[signal];
    // Let VMPal finish its cancellation and delete the clone before exiting.
    child?.kill(signal);
  }
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);

  try {
    const paths = archivePaths(repo);
    const tar = Bun.spawnSync(
      [
        '/usr/bin/tar',
        '-czf',
        archive,
        '--no-recursion',
        '--no-mac-metadata',
        '--no-xattrs',
        '--no-acls',
        '--no-fflags',
        '--null',
        '-T',
        '-',
      ],
      {
        cwd: repo,
        env: { ...process.env, COPYFILE_DISABLE: '1' },
        stdin: Buffer.from(`${paths.join('\0')}\0`),
      },
    );
    if (!tar.success) throw new Error('Could not archive the dotfiles checkout');

    let result = 0;
    for (const target of options.selected) {
      if (interrupted) break;
      const base = options.base ?? bases[target];
      if (target !== options.selected[0]) checkSpace(base);
      console.log(`Testing ${target} (${options.mode}) in a clone of ${base}`);
      const admin = target !== 'macos';
      child = Bun.spawn(
        [
          ...cli,
          'run',
          base,
          '--isolated',
          ...(admin || options.mode === 'core' ? ['--in-background'] : []),
          ...(admin ? ['--admin'] : []),
          '--timeout',
          '1h',
          '--copy-in',
          `${archive}:${guestArchive}`,
          '--',
          '/bin/sh',
          '-ec',
          admin ? prepareGuest : guestCommand,
          'dotfiles-vmpal',
          guestArchive,
          target,
          options.mode,
          ...(admin ? [guestCommand] : []),
        ],
        { detached: true, stdout: 'inherit', stderr: 'inherit' },
      );
      const status = await child.exited;
      child = undefined;
      if (status !== 0) {
        console.error(`${target} validation failed (exit ${status})`);
        result ||= status;
      }
    }
    return interrupted || result;
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    rmSync(archive, { force: true });
    rmdirSync(temp);
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
