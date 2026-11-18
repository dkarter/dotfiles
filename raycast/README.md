# Raycast Commands

Scripts are grouped by which machines should expose them in Raycast:

| Directory          | Machines           | Contents                                                                  |
| ------------------ | ------------------ | ------------------------------------------------------------------------- |
| `scripts/shared`   | All Macs           | General development tools and macOS utilities, including Toggle kindaVim. |
| `scripts/personal` | Personal Macs only | Personal-only commands; currently empty.                                  |

## Register directories

In Raycast Settings, use **Add Script Directory** to register each applicable
leaf directory:

- **PDQ Mac:** `~/dotfiles/raycast/scripts/shared`.
- **Personal Mac:** `~/dotfiles/raycast/scripts/shared` and `~/dotfiles/raycast/scripts/personal`.

Remove the old `~/dotfiles/raycast/scripts` and `~/dotfiles/raycast/scripts/pdq`
registrations if present. Register
only the leaf directories, not the parent, so machine-specific commands stay
separate. If discovery does not refresh, quit and reopen Raycast.

PDQ-specific bookmarks and PR navigation are maintained separately in a private
extension, not in this repository.

## Sync behavior

Git keeps both script groups in this repository. Selective Raycast registration
controls which commands appear on each machine.

Raycast Cloud Sync does not sync the script files themselves, though their
settings sync. Configure the applicable directories on each machine after
syncing the dotfiles repository.

## Adding commands

The localhost and tnnl commands open links in the default browser.

Put reusable scripts in `scripts/shared` and personal-only scripts in
`scripts/personal`. Keep work-specific commands in the private extension.
Include Raycast metadata and keep scripts executable.
Keep support files next to the commands that use them, and check relative paths
when moving scripts between directories.
