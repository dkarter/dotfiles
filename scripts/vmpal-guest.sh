#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

[[ ${DOTFILES_VMPAL_GUEST:-} == 1 ]] || fail "run this through mise run vmpal:fresh-install"

target="${1:-}"
mode="${2:-core}"
case "$target:$(uname -s)" in
  macos:Darwin) ;;
  ubuntu:Linux) [[ -f /etc/debian_version ]] || fail "expected an Ubuntu guest" ;;
  omarchy:Linux) [[ -f /etc/arch-release ]] || fail "expected an Arch-based Omarchy guest" ;;
  *) fail "expected the selected guest OS, got $(uname -s) for '$target'" ;;
esac

cd "$(dirname "$0")/.."
repo="$(pwd -P)"
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:/opt/homebrew/bin:/opt/homebrew/sbin:$PATH"

# The archive omits credentials. Supply an empty source for the tracked mapping.
if [[ ! -e pgpass && ! -L pgpass ]]; then
  (umask 077 && touch pgpass)
fi

# Record metadata only. Skip the checkout and unrelated user files.
snapshot() {
  local path
  for path in .aliases .zshenv .zshrc .config/{mise,nvim} .cache/zsh/completions \
    .local/share/psql .local/bin/mise .local/share/mise/installs/bun \
    .local/share/zinit/zinit.git/zinit.zsh{,.zwc} .{agents,claude}/skills/skill-creator; do
    if [[ -L $HOME/$path ]]; then
      printf '%s -> %s\n' "$path" "$(readlink "$HOME/$path")"
    elif [[ -d $HOME/$path ]]; then
      printf '%s directory\n' "$path"
    elif [[ -f $HOME/$path ]]; then
      printf '%s file\n' "$path"
    else
      printf '%s absent\n' "$path"
    fi
  done
}

before=$(mktemp)
after=$(mktemp)
snapshot >"$before"
compare_state() {
  snapshot >"$after"
  diff -u "$before" "$after" || [[ $? == 1 ]]
}
trap compare_state EXIT

# A stock macOS image has a /usr/bin/git stub that opens the developer tools
# installer. Use GitHub Desktop's portable Git only in this disposable home.
prepare_git() {
  if [[ $target != macos ]] || xcode-select -p >/dev/null 2>&1; then return; fi
  local folder="$HOME/.local/dugite"
  local url=https://github.com/desktop/dugite-native/releases/download/v2.56.1-1
  local digest=50d3cc0c2370304a137f52083912607b458fd05b2e1fed323379a8d264b5582a
  mkdir -p "$folder"
  curl -fsSL "$url/dugite-native-v2.56.1-43cd244-macOS-arm64.tar.gz" -o "$folder/git.tar.gz"
  printf '%s  %s\n' "$digest" "$folder/git.tar.gz" | shasum -a 256 -c -
  tar -xzf "$folder/git.tar.gz" -C "$folder"
  export PATH="$folder/bin:$PATH"
  export GIT_EXEC_PATH="$folder/libexec/git-core"
  export GIT_TEMPLATE_DIR="$folder/share/git-core/templates"
}

case "$mode" in
  core)
    export CI=1 MISE_YES=1
    prepare_git
    ./installer/mise-setup.sh
    mise install --locked ripgrep shfmt shellcheck
    export MISE_AUTO_INSTALL=0
    mise tasks validate
    mise run nvim:plugin:security:check --help | grep -- '--max-plugins'
    mise __complete_word__ --shell zsh --line 'mise run vmpal:fresh-install --target ' | grep '^omarchy'
    mise run dot:create:dirs
    mise run dot:symlink
    mise run dot:skills:sync --generate-cli-skills false >/dev/null
    command -v zsh >/dev/null || fail "zsh must be available in the guest"
    mise run zinit:install
    mise run fonts:sync
    snapshot >"$after"
    # A second pass should keep the same links and already-installed tools.
    mise run dot:symlink
    mise run dot:skills:sync --generate-cli-skills false >/dev/null
    mise run zinit:install
    snapshot | diff -u "$after" -
    mise exec -- rg --version | sed -n '1p'
    mise exec -- shfmt --version
    mise exec -- shellcheck setup.sh installer/mise-setup.sh
    if [[ $target == macos ]]; then
      mise run mac:set:defaults
    fi
    ;;
  install)
    if [[ $target == macos ]] && ! command -v brew >/dev/null; then
      curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh | NONINTERACTIVE=1 /bin/bash
    fi
    ./installer/mise-setup.sh
    mise run install
    ;;
  setup)
    export NONINTERACTIVE=1
    ./setup.sh
    ;;
  *) fail "unknown install mode '$mode'" ;;
esac

assert_symlink() {
  local path="$1"
  local expected="$2"
  [[ -L $path && -e $path ]] || fail "expected a working symlink at $path"
  [[ "$(realpath "$path")" == "$repo/$expected" ]] || fail "expected $path to resolve to $repo/$expected"
}

for dir in .cache/zsh/completions .config .local/share/psql; do
  [[ -d "$HOME/$dir" ]] || fail "expected directory $HOME/$dir"
done
assert_symlink "$HOME/.zshrc" zshrc
assert_symlink "$HOME/.zshenv" zshenv
assert_symlink "$HOME/.config/nvim" config/nvim
assert_symlink "$HOME/.config/mise" config/mise
assert_symlink "$HOME/.pgpass" pgpass
assert_symlink "$HOME/.aliases" aliases
assert_symlink "$HOME/.agents/skills/skill-creator" agents/skills/skill-creator
assert_symlink "$HOME/.claude/skills/skill-creator" agents/skills/skill-creator
mise bootstrap dotfiles status --missing

font_dir="$HOME/.local/share/fonts"
if [[ $target == macos ]]; then font_dir="$HOME/Library/Fonts"; fi
for font in assets/fonts/AgentMonoNerdFont/*.ttf; do
  cmp "$font" "$font_dir/${font##*/}"
done

mise --version
mise exec bun -- bun -e 'console.log("Bun", Bun.version, "TypeScript OK" as string)'
git --version
zsh --version
[[ -s $HOME/.local/share/zinit/zinit.git/zinit.zsh.zwc ]] || fail "missing compiled zinit"
if [[ $target == macos ]]; then
  [[ "$(defaults -currentHost read com.apple.controlcenter.plist BatteryShowPercentage)" == 1 ]] \
    || fail "expected the menu bar battery percentage to be enabled"
fi
if [[ $mode == core ]]; then
  # Exercise .zshenv and zinit without downloading interactive plugins.
  zsh -c '
    [[ $path[1] == "$HOME/.bin" || $path[2] == "$HOME/.bin" ]] &&
      source "${XDG_DATA_HOME:-$HOME/.local/share}/zinit/zinit.git/zinit.zsh" &&
      (( $+functions[zinit] ))
  '
else
  mise ls --missing --json | mise exec bun -- bun -e '
    const missing = Object.keys(await Bun.stdin.json());
    if (missing.length) throw new Error("Missing tools: " + missing.join(", "));
  '
  for tool in nvim node rg hk bat gh starship yazi; do
    mise exec -- "$tool" --version | sed -n '1p'
  done
  mise exec -- elixir --version
  TERM=xterm-256color zsh -lic 'echo zsh-ok'
fi
trap - EXIT
compare_state
printf 'Dotfiles %s validation passed on %s.\n' "$mode" "$target"
