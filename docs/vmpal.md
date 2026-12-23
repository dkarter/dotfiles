# Test a fresh install with VMPal

Run from the checkout on the Mac. The `vmpal` alias uses the CLI in the app
bundle. The mise task also works in a shell that has no aliases.

```sh
vmpal list
mise run vmpal:fresh-install --target all
mise run vmpal:fresh-install --target all --mode setup
mise run vmpal:fresh-install --target omarchy
mise run vmpal:fresh-install --target ubuntu --base 'Ubuntu 26.04 Base - Clone Me'
```

| Target            | Shut-down base               | VMPal system                      |
| ----------------- | ---------------------------- | --------------------------------- |
| `macos` (default) | macOS Base - Clone Me        | macOS on Apple silicon            |
| `ubuntu`          | Ubuntu 26.04 Base - Clone Me | `download:ubuntu` (terminal only) |
| `omarchy`         | Omarchy x64 Base - Clone Me  | `download:omarchyIntel`           |

If a base is missing, create it in VMPal with agent control enabled. Wait for
installation to finish and shut it down. Use the base only for cloning. Never
run setup in it. A running VM can still be in the installer.

Check the VM window if progress stalls. VMPal can show `installing` even
after a guest crash, and guest commands may be unavailable until the first
successful boot. On this Mac the Ubuntu 24.04 desktop installer failed at
55%, and Omarchy 4.5.0 on Arm panicked at 97% (`Attempted to kill init`).
Reducing the CPU count and disabling GPU acceleration did not fix the panic.

Ubuntu Server 26.04 and Omarchy x64 both passed the core checks. On Linux
the clone installs prerequisites as root, then switches to the first user
(UID 1000) before extracting the checkout. Ubuntu can still hold the APT
lists lock when VMPal reports ready. Omarchy ships without pacman sync
databases and with an older system mise. The disposable clone refreshes the
package lists for Zsh. Leave system upgrades to `omarchy update`.

Ubuntu Server 26.04 ARM64 and Omarchy x64 passed `--mode setup`. The harness starts
the systemd user manager and sets `XDG_RUNTIME_DIR` because VMPal runs
commands outside a login session. Pitchfork needs that session to enable
its service. The full check starts Elixir to verify the locked Erlang build.
Yazi's optional `resvg` preview tool has no Linux ARM binary.
On fresh Omarchy images, refreshing only the package lists caused OpenSSL
dependency conflicts. Setup runs `omarchy update` before adding packages
when the sync database is absent. Allow time for migrations.

`--target all` runs one clone at a time. The task checks free space on the
VM volume before each clone and stops below 15 GiB. This is a safety margin;
a full install can use more. Check `df -h` first. `vmpal run --isolated`
copies a temporary archive, runs the guest checks, and deletes the clone even
on failure. On cancellation, let cleanup finish. If interrupted twice, check
`vmpal list` for the **exact run ID** before removing a leftover test clone.

## Coverage

- `--mode core` (default) tests the bootstrap and selected tasks in a clean
  guest home. It checks task discovery, CLI flags, links, skills, fonts, Zinit,
  and macOS defaults. It runs the locked Bun, ripgrep, shfmt, and ShellCheck
  binaries. The guest prints a before/after diff of selected paths and checks
  all configured dotfiles with `mise bootstrap dotfiles status --missing`.
- `--mode install` bootstraps mise and Bun, then runs `mise run install`.
- `--mode setup` runs `./setup.sh`, including the OS installer. Both full
  modes check for missing tools and start key programs. Use this mode to
  verify first-run setup. It uses the stock home directory and the default
  tool profile unless you select another. On macOS, `--mode setup` opens
  Ghostty in the clone and mirrors the output to the host. The harness
  installs a checksum-verified copy in a temporary directory so Homebrew
  still tests installing Ghostty into `/Applications`. Press Enter
  at the profile picker for the defaults. VMPal's command runner has no
  terminal for password prompts, so the harness
  grants the clone's user passwordless sudo for the test. Linux uses
  `--admin`. On macOS, approve the administrator prompt in the clone's
  window. The stock image lacks the VMPal administrator helper. The
  installer runs as the logged-in user. The rule is removed on exit and
  VMPal deletes the clone. Only run trusted checkouts.

The archive includes tracked files and nonignored additions so a new executable
can be tested before staging. Review `git status --short` first. Keep local
credentials out of the checkout. The guest uses an empty `pgpass` fixture.

On a stock macOS image `/usr/bin/git` can launch the developer tools installer.
The core check uses a checksum-pinned portable Git in the clone when Command
Line Tools are absent. Keep `MISE_AUTO_INSTALL=0` for core verification after
the explicit tool installs so checks cannot silently install missing tools.
