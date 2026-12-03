#!/bin/sh
# Install Burnbox on a Raspberry Pi (64-bit Raspberry Pi OS) or any Debian/Ubuntu machine.
#   curl -fsSL https://raw.githubusercontent.com/creadicted/burnbox/main/install.sh | sudo sh
# Pin a version:   ... | sudo BURNBOX_VERSION=0.2.0 sh
set -eu

REPO=creadicted/burnbox
say() { printf '%s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run as root, e.g. | sudo sh"
command -v apt-get >/dev/null || die "this installer needs apt (Raspberry Pi OS, Debian, Ubuntu). See the docs for other systems."

case "$(uname -m)" in
    aarch64|arm64) arch=arm64 ;;
    x86_64|amd64)  arch=amd64 ;;
    armv7l|armv6l) die "32-bit system detected. Burnbox needs a 64-bit OS: flash 'Raspberry Pi OS (64-bit)'." ;;
    *) die "unsupported CPU: $(uname -m)" ;;
esac

command -v curl >/dev/null || apt-get install -y curl >/dev/null

version=${BURNBOX_VERSION:-}
if [ -z "$version" ]; then
    version=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | sed -n 's/.*"tag_name": *"v\{0,1\}\([^"]*\)".*/\1/p' | head -n1)
    [ -n "$version" ] || die "could not find the latest release"
fi
version=${version#v}

deb="burnbox_${version}_${arch}.deb"
base="https://github.com/$REPO/releases/download/v$version"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

say "Downloading Burnbox $version ($arch)..."
curl -fSL --progress-bar -o "$tmp/$deb" "$base/$deb"
curl -fsSL -o "$tmp/SHA256SUMS" "$base/SHA256SUMS"
(cd "$tmp" && grep " $deb\$" SHA256SUMS | sha256sum -c -) || die "checksum mismatch, download aborted"

say "Installing..."
apt-get install -y "$tmp/$deb"
