#!/bin/bash
set -euo pipefail
[[ ${DOTFILES_VMPAL_GUEST:-} == 1 ]] || exit 1

# Keep /Applications clean so brew bundle still installs its own Ghostty.
work=$(mktemp -d "$HOME/.vmpal-ghostty.XXXXXX")
cd "$work"
curl -fsSL https://release.files.ghostty.org/1.4.0/Ghostty.dmg -o Ghostty.dmg
echo '3a02075dbd24318d778426af41dee5507d53ecc4578ede96912ec9ce6d18d3e8  Ghostty.dmg' | shasum -a 256 -c -
hdiutil attach -readonly -nobrowse -mountpoint "$work/image" Ghostty.dmg
ditto image/Ghostty.app Ghostty.app
hdiutil detach "$work/image"

# Give setup a real terminal. Mirror output and propagate its exit status.
mkfifo output status
cat >setup <<'COMMAND'
#!/bin/bash
set -e
work=$(dirname "$0")
trap 'echo $? > "$work/status"' EXIT
cd "$HOME/dotfiles"
export DOTFILES_VMPAL_GUEST=1
script -qF "$work/output" /bin/bash scripts/vmpal-guest.sh macos setup
COMMAND
chmod 700 setup
open -n "$work/Ghostty.app" --args -e "$work/setup"
cat output
read -r code <status
exit "$code"
