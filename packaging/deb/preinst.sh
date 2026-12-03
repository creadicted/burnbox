#!/bin/sh
set -e
# Service account that owns the config; dialout/video give it the laser and camera.
if ! getent passwd burnbox >/dev/null; then
    useradd --system --user-group --home-dir /var/lib/burnbox --no-create-home \
        --shell /usr/sbin/nologin --comment "Burnbox laser control" burnbox
fi
for g in dialout video; do
    getent group "$g" >/dev/null && usermod -aG "$g" burnbox || true
done
