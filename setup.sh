#!/bin/bash
set -eo pipefail
cd "$(dirname "$0")"

# DETECT OS
# Shamelessly copied from stackoverflow:
# https://stackoverflow.com/questions/394230/how-to-detect-the-os-from-a-bash-script
# =================================================================================
lowercase() {
  echo "$1" | sed "y/ABCDEFGHIJKLMNOPQRSTUVWXYZ/abcdefghijklmnopqrstuvwxyz/"
}

OS="$(lowercase "$(uname)")"
KERNEL="$(uname -r)"
MACH="$(uname -m)"

if [ "${OS}" = "darwin" ]; then
  OS='mac'
else
  OS="$(uname)"
  if [ "${OS}" = "Linux" ]; then
    if [ -f /etc/debian_version ]; then
      DISTRO_BASE='debian'
      if [ -f /etc/lsb-release ]; then
        DIST=$(grep '^DISTRIB_ID' </etc/lsb-release | awk -F= '{ print $2 }')
      fi
    elif [ -f /etc/arch-release ] || command -v pacman &>/dev/null; then
      DISTRO_BASE='arch'
      if [ -f /etc/os-release ]; then
        DIST=$(grep '^ID=' </etc/os-release | awk -F= '{ gsub(/"/, "", $2); print $2 }')
      fi
    fi
    if [ -f /etc/UnitedLinux-release ]; then
      DIST="${DIST}[$(tr "\n" ' ' </etc/UnitedLinux-release | sed s/VERSION.*//)]"
    fi
    OS="$(lowercase "$OS")"
    readonly OS
    readonly DIST
    readonly DISTRO_BASE
    readonly KERNEL
    readonly MACH
  fi

fi

echo
echo "==========================================="
echo "$OS"
echo "$DISTRO_BASE"
echo "$DIST"
echo "$KERNEL"
echo "$MACH"
echo "==========================================="
echo

if [[ $OS == 'mac' ]]; then
  echo 'macOS detected'
  export PATH="/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:$PATH"
  bash ./installer/mac-setup.sh
  # Pitchfork waits for Keychain approval before opening its supervisor socket.
  if [[ ! -f $HOME/.local/state/pitchfork/proxy/ca.pem ]]; then
    echo "When prompted, approve Pitchfork's local HTTPS certificate in Keychain."
    export PITCHFORK_IPC_CONNECT_ATTEMPTS=180
  fi
fi

if [[ $DISTRO_BASE == 'debian' ]]; then
  echo 'Debian-based Linux detected'
  bash ./installer/debian-setup.sh
fi

export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"
./installer/mise-setup.sh || exit 1

# Omarchy ships real config directories where mise needs to put links.
# Preserve them once, including any local changes, before the first apply.
if [[ -d /usr/share/omarchy || -d $HOME/.local/share/omarchy ]]; then
  export OMARCHY_PATH="${OMARCHY_PATH:-/usr/share/omarchy}"
  if [[ ! -d $OMARCHY_PATH ]]; then OMARCHY_PATH="$HOME/.local/share/omarchy"; fi
  export PATH="$OMARCHY_PATH/bin:$PATH"
  # Refresh the whole distribution before adding packages on a fresh image.
  if [[ ! -f /var/lib/pacman/sync/core.db ]]; then
    if [[ -t 0 ]]; then omarchy update; else omarchy update -y; fi
  fi
  backup=
  for source in config/[!.]* gitconfig; do
    target="$HOME/.$source"
    if [[ -e $target && ! -L $target ]]; then
      if [[ -z $backup ]]; then
        backup=$(mktemp -d "$HOME/dotfiles-backup.XXXXXX")
        mkdir -p "$backup/.config"
        echo "Saving existing Omarchy configuration in $backup"
      fi
      mv "$target" "$backup/.$source"
    fi
  done
fi

if [[ ${DEVPOD:-} == 'true' || ${DEVCONTAINER:-} == 'true' ]]; then
  exec mise run dot:install:devpod "$@"
else
  exec mise run install "$@"
fi
