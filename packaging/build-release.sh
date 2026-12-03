#!/bin/sh
# Build release artifacts into dist/: archives and Debian packages (raw binaries stay in dist/stage).
# The Windows installer and SHA256SUMS are made by release.yml (Inno Setup needs Windows).
# Needs the UI built first (make ui). Usage: packaging/build-release.sh
set -eu
cd "$(dirname "$0")/.."
V=$(tr -d '[:space:]' < VERSION)
NFPM="go run github.com/goreleaser/nfpm/v2/cmd/nfpm@v2.41.0"
rm -rf dist && mkdir -p dist/stage

build() { # os arch ext
    GOOS=$1 GOARCH=$2 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "dist/stage/burnbox-$1-$2$3" .
}
build linux arm64 ""; build linux amd64 ""
build darwin arm64 ""; build darwin amd64 ""
build windows amd64 .exe

archive() { # os arch ext kind
    name="burnbox-$V-$1-$2"
    d=dist/tmp/$name
    mkdir -p "$d"
    cp "dist/stage/burnbox-$1-$2$3" "$d/burnbox$3"
    cp burnbox.example.json README.md "$d/"
    if [ "$4" = zip ]; then
        if command -v zip >/dev/null; then (cd dist/tmp && zip -qr "../$name.zip" "$name")
        else (cd dist/tmp && python3 -m zipfile -c "../$name.zip" "$name"); fi
    else tar -C dist/tmp -czf "dist/$name.tar.gz" "$name"; fi
}
archive linux arm64 "" tar; archive linux amd64 "" tar
archive darwin arm64 "" tar; archive darwin amd64 "" tar
archive windows amd64 .exe zip
rm -rf dist/tmp

for arch in arm64 amd64; do
    cp "dist/stage/burnbox-linux-$arch" dist/stage/burnbox-deb  # nfpm does not expand env in src paths
    ARCH=$arch VERSION=$V $NFPM package -f packaging/nfpm.yaml -p deb -t "dist/burnbox_${V}_${arch}.deb"
done

rm -f dist/stage/burnbox-deb
ls -l dist
