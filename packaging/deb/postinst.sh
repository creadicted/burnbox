#!/bin/sh
set -e
# The config is written by the app (Machine sheet), so it is not a package file:
# it is created on first start and survives upgrades and removal.
install -d -o burnbox -g burnbox -m 0755 /var/lib/burnbox
if [ -d /run/systemd/system ]; then
    systemctl daemon-reload
    systemctl enable burnbox.service >/dev/null 2>&1 || true
    systemctl restart burnbox.service || true
    port=$(sed -n 's/.*"listen": *"[^:]*:\([0-9]*\)".*/\1/p' /var/lib/burnbox/burnbox.json 2>/dev/null || true)
    echo "Burnbox is running at http://$(hostname -I 2>/dev/null | cut -d' ' -f1):${port:-8080}"
fi
