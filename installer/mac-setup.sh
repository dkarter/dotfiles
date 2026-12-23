#!/bin/bash
set -eo pipefail

if [ "$(hidutil property --get 'UserKeyMapping')" == '(null)' ]; then
  echo 'Remapping macOS modifiers...'
  # remap CapsLock to Escape (now)
  ./scripts/remap_macos_modifiers.sh

  # remap CapsLock to Escape (survives system restarts)
  # this was generated using https://hidutil-generator.netlify.app/
  PLIST_TARGET="$HOME/Library/LaunchAgents/com.local.KeyRemapping.plist"

  if [ ! -f "$PLIST_TARGET" ]; then
    mkdir -p "$HOME/Library/LaunchAgents"
    cp ./macos/com.local.KeyRemapping.plist "$PLIST_TARGET"
  fi
fi

# install homebrew
if ! command -v brew &>/dev/null; then
  echo 'Homebrew not installed, installing...'
  installer=$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)
  /bin/bash -c "$installer"
fi

echo 'Setting up App Shortcuts...'

# ^ for Control, @ for Command, $ for shift
set_app_shortcut() {
  defaults write "$1" NSUserKeyEquivalents -dict-add "$2" "$3"
}

# WezTerm bundle identifier
# got it using `mdls -name kMDItemCFBundleIdentifier -r /Applications/WezTerm.app`
app_id='com.github.wez.wezterm'

# these can be set on the UI and then read to replicate using the following
# command: `defaults read com.github.wez.wezterm NSUserKeyEquivalents`

# Disable default shortcuts for tabs in wezterm
set_app_shortcut "$app_id" 'Activate the tab to the left' '\0'
set_app_shortcut "$app_id" 'Activate the tab to the right' '\0'

echo 'Getting brew packages...'
brew bundle

# NOTE: check this page if getting an error from xcodebuild:
# https://stackoverflow.com/questions/17980759/xcode-select-active-developer-directory-error
if [[ ! -x $HOME/.bin/unicornleap ]]; then
  if [[ $(xcode-select -p) == *.app/Contents/Developer ]]; then
    mkdir -p ~/dev/forks ~/.bin
    if [[ ! -d ~/dev/forks/unicornleap ]]; then
      git clone --depth=1 https://github.com/jgdavey/unicornleap.git ~/dev/forks/unicornleap
    fi
    (cd ~/dev/forks/unicornleap && make && make images && cp build/unicornleap ~/.bin/)
  else
    echo 'Optional: install and select full Xcode, then rerun installer/mac-setup.sh for unicornleap.'
  fi
fi

# Install TerminalVim
if [[ ! -d "/Applications/TerminalVim.app" ]]; then
  echo 'Installing TerminalVim app'
  cp -r ./iterm/TerminalVim.app /Applications/TerminalVim.app
fi

if [[ ! -d "/Applications/BTop.app" ]]; then
  echo 'Installing BTop app'
  cp -r ./iterm/BTop.app /Applications/BTop.app
fi

# A new copy is not yet discoverable by name in Launch Services.
lsregister=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
"$lsregister" /Applications/TerminalVim.app
terminal_vim_id=$(plutil -extract CFBundleIdentifier raw /Applications/TerminalVim.app/Contents/Info.plist)
for ext in md txt js jsx ts tsx json lua rb ex exs eex heex yaml yml plist; do
  echo "Setting TerminalVim as handler for .$ext"
  # Launch Services rejects some dynamically generated types (e.g. .jsx).
  if ! message=$(duti -s "$terminal_vim_id" ".$ext" editor 2>&1); then
    echo "$message" >&2
    case "$message" in
      *"handler for dyn."*"(error -50)"*) echo "Leaving .$ext unchanged." >&2 ;;
      *) exit 1 ;;
    esac
  fi
done
