---
name: project-tooling-bootstrap
description: Bootstrap only the developer tooling a project needs, using Mise, hk Git hooks, and Betterleaks. Use when adding local tooling, formatting checks, Git hooks, or secret scanning to a repository. Add fnox only when the project has a concrete need for secret-backed commands.
---

# Project Tooling Bootstrap

## Select the minimum

Inspect the project and existing tooling before changing files.

- Use **Mise** for tool versions and tasks, **hk** for Git hooks (not Lefthook),
  and **Betterleaks** for secret scanning.
- Use native language formatters and checks where sufficient. A Go CLI needs
  `gofmt`, `go vet`, and `go test`, not another formatter.
- Add runtime tools the project actually uses, such as `gh` for a GitHub CLI.
- Add `committed` only when conventional-commit enforcement is required. Use
  `"github:crate-ci/committed"` for native arm64 releases.
- Add dprint only for file types that need it. Add plugins with the dprint CLI,
  not by editing plugin URLs directly.
- Add pitchfork only when persistent processes or multi-process orchestration
  need it.
- **Do not add fnox or fnox.toml by default.** Add them only for a concrete
  secret-management need. Reusing `gh` authentication does not require fnox.
- Do not replace working tooling or remove unrelated configuration.

## Apply

Run the installer from this skill directory:

```bash
bash scripts/install_toolkit.sh /path/to/project --go
```

Omit `--go` for the minimal language-neutral baseline, then add appropriate
native checks. Optional flags:

- `--with-fnox`: explicitly opt into secret-backed command configuration.
- `--with-jactionlint`: lint GitHub Actions workflows with jactionlint and
  shellcheck. Use only when the project has `.github/workflows`. After install,
  wire linting into the existing checks using [the jactionlint setup](references/customization.md#jactionlint).
- `--with-renovate`: include Renovate only when the project will use it.
- `--force`: overwrite differing template files only with authorization.

The installer copies only missing files by default. Matching files are left
alone; differing files are reported and preserved. It does not inject optional
tools into existing configuration unless explicitly requested.

Keep `#:schema https://mise.jdx.dev/schema/mise.json` at the top of mise.toml.
Use `mise use --pin` to select project tool versions; never edit lockfiles by
hand. Keep hk's Pkl schema and Builtins imports on the same version.

## Verify

```bash
mise trust
mise install
hk install --mise
mise run check
```

Install repository hooks only. Do not modify global Git hook configuration or
overwrite existing hooks without permission. Check the pre-commit and pre-push
plans. Use staged Betterleaks scanning at commit time, with redaction and live
validation disabled. Include a full-file scan task so untracked files can be
checked before an initial commit.
In a repository with no commits, hk's pre-push planner may require HEAD. Run the
configured check task directly; do not create a commit merely to test the plan.

Test the installer in temporary projects, including a repeated run and an
existing differing configuration. Do not stage, commit, or push just to test
hooks in the user's repository.

## When fnox is needed

Use the optional template only after identifying which commands need secrets.
Prefer the existing project/team provider; use 1Password with keychain fallback
where appropriate. Wrap only secret-dependent commands with
`fnox run -- <command>`. Never inspect or commit resolved credentials.

Read `references/customization.md` for additional configuration choices.
