#!/usr/bin/env zsh
source "${0:A:h}/../../../plugins/command-palette/commands/lib"

export HERDR_APP_HOME="$1"
allow_ticket="$2"
agent_argv="${3:-}"

close_workflow() {
  local tab
  tab="$(herdr-app ls | jq -er --arg terminal "$HC_TERMINAL_ID" \
    '.spaces[].tabs[] | select(any(.terminals[]; .terminal == $terminal)).id')"
  herdr-app do tab.close --id "$tab" >/dev/null
}

repo_root="$(repo_root_for_cwd "$PWD")"
if [[ -z $repo_root ]]; then
  print -u2 'Not in a git repository.'
  exit 1
fi

if ! prompt_worktree "$repo_root" "$allow_ticket"; then
  close_workflow
  exit 0
fi

base_branch="$(select_base_branch "$PWD")"
if [[ -z $base_branch ]]; then
  close_workflow
  exit 0
fi

if [[ -n $agent_argv ]]; then
  prompt_file="$(mktemp -t herdr-command-prompt)"
  trap 'rm -f -- "$prompt_file"' EXIT
  nvim "+startinsert" "+set ft=markdown" "$prompt_file"
  prompt_text="$(<"$prompt_file")"
  rm -f -- "$prompt_file"
  trap - EXIT
  if [[ -z ${prompt_text//[[:space:]]/} ]]; then
    close_workflow
    exit 0
  fi
fi

created="$(create_worktree "$repo_root" "$worktree_input" "$base_branch" "$worktree_ticket" native)"
if [[ -n $agent_argv ]]; then
  args="$(jq -ce --argjson argv "$agent_argv" --arg task "$prompt_text" '
    select((.workspace_id | length) > 0 and (.path | length) > 0)
    | {space: .workspace_id, folder: .path, argv: $argv, task: $task}
  ' <<<"$created")"
  herdr-app do tab.new "$args"
fi

close_workflow
