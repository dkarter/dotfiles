# Customization

- Pin project versions with `mise use --pin`. Update through Mise, not lockfile
  edits.
- Use hk, not Lefthook. Share native language checks between Mise tasks and
  hook gates. Keep pre-commit fast; put fuller tests in pre-push.
- For Go, use the `--go` profile. Pin Go to the project's go.mod requirement.
- Add `gh` when the application calls it. Existing `gh` authentication is not
  a reason to introduce fnox.
- Add committed only when commit-message enforcement is required, using
  `"github:crate-ci/committed"` and the optional committed.toml template.
- Add dprint only for relevant file types. Initialize and manage plugins with
  its CLI; do not add it just to duplicate a language's native formatter.
- Add pitchfork only for persistent-process orchestration.
- Add fnox only when actual secret-backed commands need it. Use
  `--with-fnox`, choose the appropriate provider, and commit mappings, never
  resolved values. Do not introduce a secrets config for a project with no
  secrets to manage.
- Include Renovate only when the project will use it.

## jactionlint

Use `--with-jactionlint` only when the project has GitHub Actions workflows. It
copies `.github/jactionlint.yaml` and pins jactionlint and shellcheck. The
config uses the `default` profile, `online: true`, and the `'*': immutable-release`
pin policy: a tag passes only when it is an immutable GitHub release; other
actions must be pinned to a full commit SHA.

Add this step to the `check` hook (and a `fix` hook, if present) in hk.pkl:

```pkl
// Settings live in .github/jactionlint.yaml.
["jactionlint"] {
  glob = List(
    ".github/workflows/*.yaml",
    ".github/workflows/*.yml",
    ".github/dependabot.y*ml",
    "**/action.yml",
    "**/action.yaml"
  )
  batch = true
  diagnostic_format = "sarif"
  check = "jactionlint --format sarif {{files}}"
  check_diff = "hk util sarif-diff -- jactionlint --format sarif {{files}}"
  fix = "jactionlint --fix {{files}}"
}
```

Trace the repository's pre-push command. If it runs `hk check --all`, the hk
step already covers pre-push. If it runs a standalone `mise run check` task
that does not invoke the hk check hook, add this task to `mise.toml` and append
`actions-lint` to the existing `[tasks.check]` dependency list:

```toml
[tasks.actions-lint]
description = "Lint GitHub Actions workflows"
run = "jactionlint"
```

Verify that the full check command runs jactionlint once.

- Online checks call the GitHub API. jactionlint reads a token from
  `GITHUB_TOKEN`, `GH_TOKEN`, or `gh auth token`; without one it is rate
  limited. In CI, pass `GITHUB_TOKEN: ${{ github.token }}` to the check step.
- `jactionlint --online --fix` pins unpinned actions to a commit SHA.
- Record existing findings once with `jactionlint --baseline-write`.
- Relax pinning per owner only for trusted repositories, for example
  `my-org/*: ref-pin` under `rules.unpinned-uses.policies`.
- List internal actions GitHub cannot resolve under `online-options.deny`.
