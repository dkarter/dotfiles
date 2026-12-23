# Post-Install Instructions

Now that you have everything installed, it might be a good idea to restart your shell, Herdr, and Ghostty.

After pulling updates, run `mise run sync` to refresh tools and configuration.

On macOS, Unicornleap requires full Xcode. If setup found only the Command
Line Tools, install Xcode, open it to finish setup, select it as the active
developer directory, then run `bash installer/mac-setup.sh` from the checkout.
