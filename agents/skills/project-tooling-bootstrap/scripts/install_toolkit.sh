#!/usr/bin/env bash
set -euo pipefail

TARGET_DIR="."
FORCE="false"
WITH_RENOVATE="false"
WITH_FNOX="false"
WITH_JACTIONLINT="false"
PROFILE=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --force)
      FORCE="true"
      shift
      ;;
    --go)
      PROFILE="go"
      shift
      ;;
    --with-renovate)
      WITH_RENOVATE="true"
      shift
      ;;
    --with-fnox)
      WITH_FNOX="true"
      shift
      ;;
    --with-jactionlint)
      WITH_JACTIONLINT="true"
      shift
      ;;
    -h | --help)
      cat <<'EOF'
Usage: bash scripts/install_toolkit.sh [target-dir] [--go] [--with-fnox] [--with-jactionlint] [--with-renovate] [--force]

Default: Mise, hk, and Betterleaks only.
  --go             Add native Go formatting, vet, race tests, and build tasks
  --with-fnox      Add fnox only for projects needing secret-backed commands
  --with-jactionlint
                   Add jactionlint and shellcheck for GitHub Actions workflows
  --with-renovate  Copy renovate.json
  --force          Overwrite differing template files
EOF
      exit 0
      ;;
    --*)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
    *)
      TARGET_DIR="$1"
      shift
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMPLATE_DIR="$(cd "$SCRIPT_DIR/../assets/template" && pwd)"
TARGET_DIR="$(cd "$TARGET_DIR" && pwd)"

copy_template() {
  local relative_path="$1"
  local source="$TEMPLATE_DIR/${PROFILE:+$PROFILE/}$relative_path"
  local destination="$TARGET_DIR/$relative_path"
  if [[ ! -f $source ]]; then
    source="$TEMPLATE_DIR/$relative_path"
  fi
  if [[ ! -f $source ]]; then
    echo "Template not found: $relative_path" >&2
    exit 1
  fi
  if [[ -e $destination || -L $destination ]]; then
    if cmp -s "$source" "$destination"; then
      echo "ok    $relative_path"
      return
    fi
    if [[ $FORCE != "true" ]]; then
      echo "skip  $relative_path (exists and differs)"
      return
    fi
    if [[ -L $destination ]]; then
      echo "Refusing to overwrite symlink: $destination" >&2
      exit 1
    fi
  fi
  mkdir -p "$(dirname "$destination")"
  cp "$source" "$destination"
  echo "copy  $relative_path"
}

copy_template "mise.toml"
copy_template "hk.pkl"

if [[ $WITH_FNOX == "true" ]]; then
  copy_template "fnox.toml"
  mise -C "$TARGET_DIR" use --pin fnox@latest
fi
if [[ $WITH_JACTIONLINT == "true" ]]; then
  copy_template ".github/jactionlint.yaml"
  mise -C "$TARGET_DIR" use --pin jactionlint@latest shellcheck@latest
  echo "Follow the jactionlint setup in references/customization.md to wire linting into the project's checks."
fi
if [[ $WITH_RENOVATE == "true" ]]; then
  copy_template "renovate.json"
fi

cat <<'EOF'

Run in the target repository:
  mise trust
  mise install
  hk install --mise
  mise run check
EOF
