#!/usr/bin/env zsh
set -o pipefail

export HERDR_APP_HOME="$1"
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"
space="$2"
source_tab="$3"
source_pane="$4"
terminal="$5"
pane_name="$6"
deadline=$((SECONDS + 15))

fail() {
  print -u2 -r -- "$1"
  exit 1
}

terminal_pane() {
  herdr-app ls | jq -cr --arg terminal "$terminal" '
    first(.spaces[].tabs[].terminals[] | select(.terminal == $terminal) | .pane)
  '
}

wait_for_pane() {
  local expected="$1" pane
  while true; do
    pane="$(terminal_pane)" || return 1
    if [[ $pane == "$expected" ]]; then
      return 0
    fi
    ((SECONDS < deadline)) || return 1
    sleep 0.1
  done
}

command -v herdr-app >/dev/null || fail 'Could not find herdr-app.'
command -v jq >/dev/null || fail 'Could not find jq.'
[[ "$(terminal_pane)" == "$source_pane" ]] || fail 'The source pane changed. Try again.'

recovery="If $terminal is parked, select the source space and run terminal.keep with place tab."
# Keep only after park is applied, or Herdr will just focus the original pane.
herdr-app do terminal.park --terminal "$terminal" >/dev/null || fail "Could not park $terminal. $recovery"
wait_for_pane '' || fail "Timed out parking $terminal. $recovery"

current_space="$(herdr-app status | jq -er '.space')" || fail "Could not read the active space. $recovery"
if [[ $current_space != "$space" ]]; then
  herdr-app do space.select --id "$space" >/dev/null || fail "Could not select the source space. $recovery"
fi

destination="$(herdr-app do terminal.keep --terminal "$terminal" --place tab)" \
  || fail "Could not open a new tab. $recovery"
new_pane="$(jq -er '.pane' <<<"$destination")" || fail "Herdr did not return a destination pane. $recovery"
new_tab="$(jq -er '.tab' <<<"$destination")" || fail "Herdr did not return a destination tab. $recovery"
wait_for_pane "$new_pane" || fail "Timed out opening a new tab. $recovery"
if [[ $new_tab == "$source_tab" ]] || ! herdr-app ls | jq -e --arg space "$space" --arg tab "$new_tab" '
  any(.spaces[] | select(.id == $space) | .tabs[]; .id == $tab)
' >/dev/null; then
  fail "$terminal reopened in a different location than expected."
fi
if [[ -n $pane_name ]]; then
  args="$(jq -cn --arg pane "$new_pane" --arg name "$pane_name" '{pane: $pane, name: $name}')"
  herdr-app do pane.rename "$args" >/dev/null
fi
