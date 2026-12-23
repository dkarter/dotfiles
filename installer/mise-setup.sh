#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH"
# Omarchy can ship an older system mise. Sync updates the standalone binary.
if [[ ! -x "$HOME/.local/bin/mise" ]]; then
  curl -fsSL https://mise.run | sh
fi

# The first platform tasks use Bun before we link the global mise config.
mise trust --yes ./mise.toml
mise install --locked bun
