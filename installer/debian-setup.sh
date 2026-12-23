#!/bin/bash

set -e
if flock --help | grep -q -- --fcntl; then
  sudo flock --fcntl -w 240 /var/lib/apt/lists/lock true
fi
sudo apt-get update
# Install bootstrap dependencies before running the Debian tasks.
sudo apt-get -o DPkg::Lock::Timeout=240 install -y \
  ca-certificates \
  curl \
  unzip \
  gpg
