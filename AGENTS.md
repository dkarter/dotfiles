# Claude Code Integration Guide

This document provides context and guidance for Claude Code when working with this dotfiles repository.

## Repository Overview

This is Dorian's personal dotfiles repository, a comprehensive development
environment configuration for macOS, Linux and Windows WSL. The repository
uses mise for task automation and dependency management.

### Architecture & Organization

**Core Philosophy:**

- Automated installation and synchronization
- XDG Base Directory compliance (most configs in `config/`)
- Cross-platform support (primarily macOS, some Linux/Debian)
- Modern tooling with performance focus
- Conventional commits and semantic versioning

**Directory Structure:**

```
├── config/                # XDG-compliant configuration files
│   ├── nvim/              # Neovim configuration (Lua-based)
│   ├── herdr/             # Terminal workspace manager config
│   ├── zsh/               # Z shell configurations
│   ├── wezterm/           # Terminal emulator config
│   └── [various tools]/   # Tool-specific configurations
├── taskfiles/             # Grouped mise tasks and workflows
├── mise-tasks/            # Executable mise tasks, grouped by directory
├── installer/             # Platform-specific setup scripts
├── scripts/               # Utility scripts
└── [dotfiles]             # Home directory dotfiles (no dot prefix)
```

## Key Technologies & Tools

### Core Development Stack

- **Editor:** Neovim (modern Lua configuration)
- **Terminal:** Ghostty, WezTerm as fallback
- **Shell:** Zsh with custom configuration
- **Workspace Manager:** Herdr with HWT worktree orchestration
- **TUI screenshots:** [`tui-shot`](config/herdr/tui-shot.md) exports Herdr panes
  as PNG, SVG, or themeable HTML.
- **Version Control:** Git with conventional commits

### Package Management

- **Homebrew:** GUI applications (casks) and system libraries
- **Mise:** Runtime management (Node, Ruby, Python, etc.) and CLI tools
- **pnpm:** Node.js package management
- **Mason:** Neovim LSP/formatter/linter management

### Automation & Build

- **mise tasks:** Project automation
- **hk:** Git hooks and file-aware check orchestration
- **Conventional Commits:** Standardized commit messages checked with `committed` CLI
- **Release Please:** Automated semantic versioning through GitHub Actions

## Installation & Setup

### Initial Installation

```bash
git clone git@github.com:dkarter/dotfiles.git
cd dotfiles
./setup.sh
```

### Synchronization (Updates)

```bash
git pull
mise run sync  # Updates tools and configurations
mise run nvim:commit # synchronizes neovim plugin manager lockfile (lazy-lock.json)
```

### Platform Detection

The setup script automatically detects:

- macOS (primary target)
- Linux/Debian (partial support - aim for full compatibility)

## Common Operations

### Task Commands

```bash
mise tasks           # List available tasks
mise run install     # Full installation after bootstrap
mise run sync        # Synchronize/update everything
mise run ci:run      # Run lint and test checks
```

Use `taskfiles/*.toml` for short commands and ordered `run` arrays. These
files omit the `tasks.` prefix. For scripts, prefer executable TypeScript
under `mise-tasks/` with `#!/usr/bin/env bun`, `//MISE` metadata and `//USAGE`
flags and completions. Paths supply namespaces. Pass flags directly.

Validate installations with `mise run vmpal:fresh-install --target all`.
See [VMPal notes](docs/vmpal.md) before testing. Use disposable clones only.

### Development Workflow

```bash
# Conventional commits are enforced via hk and committed
git commit -m "feat: add new feature"

# CI checks run on pre-push
git push
```

## Configuration Areas

### Neovim Configuration

- **Location:** `config/nvim/`
- **Plugin Manager:** Lazy.nvim
- **Language:** Lua with TypeScript-style organization
- **Key Features:**
  - LSP integration via Mason
  - Modern completion with cmp, has Blink.cmp but it is disabled for now
  - Git integration (Fugitive, Gitsigns)
  - AI assistance (Copilot, Code Companion)
  - File management with Oil.nvim
  - Debugging with nvim-dap

### Terminal & Shell

- **Inline agent commands:** `config/inline-command/` shares prompt preprocessing
  across OpenCode, Claude Code, Codex, and Pi. Explicit inline shell commands run
  before model processing without tool approval; see its README for syntax,
  limits, adapters, and installation. Test with `mise run ci:inline-command:test`.

- **Herdr native project icons:** When asked to customize a Glass sidebar badge,
  edit `config/herdr/native/mods/dotfiles-glass/project-icons.json`. Put PNG or
  SVG logos in its sibling `project-icons/` folder. Use the main checkout's
  folder name as the key. See `config/herdr/native/README.md` for examples.

- **Pi MCP servers:** Synced servers live in `config/pi/agent/mcp.shared.json`;
  native `mcp.json`, OAuth credentials, and logs are machine-local and ignored.
  See `config/pi/README.md` for precedence and CLI limitations.

- **Zsh Config:** Modular files in `config/zsh/`
- **Zinit:** Zsh plugin manager
- **Starship:** Cross-shell prompt
- **FZF:** Fuzzy finding integration
- **Zoxide:** Smart directory jumping

### Git Configuration

- **Conventional Commits:** Enforced via commitlint
- **Semantic Versioning:** Automated via Release Please
- **Hooks:** Managed by hk
- **Templates:** Custom commit message templates

### macOS Integration

- **Raycast:** Spotlight alternative
- **HyperKey:** Modifier key setup
- **System Preferences:** Automated via mise tasks

## Development Guidelines

### Code Style & Standards

- **Lua:** Formatted with stylua
- **Shell Scripts:** Linted with shellcheck
- **YAML:** Linted with yamllint
- **Spelling:** Checked with typos
- **Commits:** Must follow conventional commit format

### Testing & CI

The CI pipeline (`mise run ci:run`) includes:

- Lua linting and formatting checks
- Shell script linting
- YAML validation
- Spell checking
- All checks must pass before pushing

### File Organization

- Configuration files use XDG Base Directory standard
- Dotfiles in root don't have dot prefix (symlinked with dots)
- Modular approach - break large configs into smaller files
- Platform-specific code isolated in taskfiles

## Key Dependencies

### Runtime Requirements

- **Node.js 22:** Managed via Mise
- **Ruby 3:** For various tools and scripts
- **Lua:** For Neovim configs
- **pnpm:** Package manager for Node.js dependencies

### Essential Tools (Auto-installed)

- fd, ripgrep - use these to search for files instead of find and grep
- bat (cat replacement)
- git, lazygit (version control)
- herdr, hwt (terminal workspaces and worktree orchestration)
- neovim (editor)

### macOS Specific

- Homebrew (package management)
- Cask applications (GUI apps)
- System preference automation

## Troubleshooting

### Common Issues

1. **Neovim LSP Issues:** Run `:Mason` to check tool installation
2. **Missing Dependencies:** Run `mise run sync` to update all tools
3. **Git Hook Failures:** Ensure conventional commit format
4. **Permission Issues:** Some setup steps require sudo access

### Debugging

- Inspect individual tasks with `mise tasks info <name>`
- Neovim: `:checkhealth` for diagnostic information
- Shell: Use `mise run ci:shell:lint` for script validation

## Maintenance

### Regular Updates

- Daily: `git pull && mise run sync`
- Monthly: Review and update tool versions in `mise.toml`
- As needed: Update Brewfile for new applications

### Version Management

- Repository uses semantic versioning
- Never read CHANGELOG.md it's auto generated and very large, just a waste of
  tokens to read
- Use git tags for specific version checkouts

## Notes for agents

### Best Practices

1. **Respect existing patterns:** Follow the modular configuration approach
2. **Test changes:** Use `mise run ci:run` before committing
3. **Document changes:** Update this file when adding new major components
4. **Platform awareness:** Consider macOS/Linux compatibility
5. **Performance focus:** This setup prioritizes speed and efficiency
6. **Manage symlinks through Mise:** This repository maps dotfiles in `mise.toml`; apply them with `mise bootstrap dotfiles apply --yes` instead of creating symlinks manually. Check `./config` first because it is usually the source for `~/.config`.

### Common Modifications

- Adding new tools: Update appropriate taskfile and run `mise use` commands - NEVER modify lock files manually
- Neovim plugins: Add to `config/nvim/lua/plugins/`
- Shell functions: Add to `config/zsh/functions.zsh`
- Git configuration: Modify `gitconfig` or related files
- Automation: Create/modify taskfiles for new workflows

This repository represents years of refinement for a productive development environment. Changes should enhance without disrupting the existing workflow patterns.
